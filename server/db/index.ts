import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MessageChannel, receiveMessageOnPort, Worker } from 'node:worker_threads';
import 'pg'; // garante que o empacotador/Vercel inclua o driver usado pelo worker
import { config } from '../config.ts';
import { importBrandLogo, seed } from './seed.ts';

export type Row = Record<string, any>;
type Param = string | number | bigint | boolean | null | undefined;
type Params = Param[];

/**
 * Ponte síncrona para o PostgreSQL (Supabase).
 * O código do servidor foi escrito para um banco síncrono; em vez de reescrever centenas de chamadas,
 * cada consulta é enviada a um worker que fala com o Postgres, e a thread principal espera a resposta
 * (Atomics.wait). Assim uma requisição nunca intercala consultas com outra dentro da mesma instância,
 * e as transações mantêm a semântica serializada que o SQLite oferecia.
 * shortcut: bloqueia a thread durante cada consulta; se o tráfego crescer muito, migrar para chamadas async.
 */
const WORKER_SRC = `
const { workerData } = await import('node:worker_threads');
const { default: pg } = await import(workerData.pgUrl);
pg.types.setTypeParser(20, (v) => Number(v));   // bigint (COUNT/SUM) → number
pg.types.setTypeParser(1700, (v) => Number(v)); // numeric (AVG/ROUND) → number
const { port, flag, url, schema } = workerData;
let client;
async function connect() {
  client = new pg.Client({ connectionString: url, ssl: /localhost|127\\.0\\.0\\.1/.test(url) ? false : { rejectUnauthorized: false } });
  client.on('error', () => { client = undefined; });
  await client.connect();
  if (schema) {
    // Esquema próprio dentro de um projeto Supabase compartilhado (exige o Session pooler, porta 5432)
    const s = '"' + schema.replace(/"/g, '') + '"';
    await client.query('CREATE SCHEMA IF NOT EXISTS ' + s + '; SET search_path TO ' + s + ', public, extensions');
  }
}
port.on('message', async ({ sql, params }) => {
  let reply;
  try {
    if (!client) await connect(); // conexão caída é refeita na próxima consulta
    const r = await client.query(sql, params);
    const last = Array.isArray(r) ? r[r.length - 1] : r;
    reply = { rows: last.rows ?? [], rowCount: last.rowCount ?? 0 };
  } catch (e) {
    if (!/^[0-9A-Z]{5}$/.test(e.code || '')) client = undefined; // não é erro SQL: conexão perdida
    reply = { error: { message: String(e.message), code: e.code, constraint: e.constraint } };
  }
  port.postMessage(reply);
  Atomics.store(flag, 0, 1);
  Atomics.notify(flag, 0);
});
`;

let worker: Worker | undefined;
let port: MessagePort | any;
let flag: Int32Array;

function start() {
  if (!config.databaseUrl) throw new Error('DATABASE_URL não configurada (string de conexão do Postgres/Supabase).');
  flag = new Int32Array(new SharedArrayBuffer(4));
  const ch = new MessageChannel();
  port = ch.port1;
  const pgUrl = pathToFileURL(createRequire(import.meta.url).resolve('pg')).href;
  worker = new Worker(WORKER_SRC, {
    eval: true,
    workerData: { port: ch.port2, flag, url: config.databaseUrl, schema: config.databaseSchema, pgUrl },
    transferList: [ch.port2],
  });
  worker.unref();
}

class DbError extends Error {
  constructor(message: string, public code?: string, public constraint?: string) {
    super(message);
  }
}

/** Traduz o dialeto SQLite usado nas consultas para PostgreSQL. */
export function toPg(sql: string): string {
  let i = 0;
  let out = sql
    .replace(/\bINSERT OR IGNORE INTO\b([\s\S]*)$/i, (_m, rest) => `INSERT INTO${rest} ON CONFLICT DO NOTHING`)
    .replace(/\bIS NOT \?/g, 'IS DISTINCT FROM ?')
    .replace(/\bIS \?/g, 'IS NOT DISTINCT FROM ?')
    .replace(/\bNOT LIKE\b/g, 'NOT ILIKE')
    .replace(/(?<!NOT )\bLIKE\b/g, 'ILIKE')
    .replace(/([\w.]+) COLLATE NOCASE/gi, 'lower($1)');
  out = out.replace(/'(?:[^']|'')*'|\?/g, (m) => (m === '?' ? `$${++i}` : m));
  return out;
}

function exec(sql: string, params: Params = []): { rows: Row[]; rowCount: number } {
  if (!worker) start();
  Atomics.store(flag, 0, 0);
  port.postMessage({ sql, params: params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? Number(p) : typeof p === 'bigint' ? String(p) : p)) });
  if (Atomics.wait(flag, 0, 0, 30_000) === 'timed-out') {
    closeDb(); // worker travado: recomeça do zero na próxima consulta
    throw new DbError('Tempo esgotado ao consultar o banco de dados.');
  }
  const msg = receiveMessageOnPort(port)!.message;
  if (msg.error) throw new DbError(msg.error.message, msg.error.code, msg.error.constraint);
  return msg;
}

const here = path.dirname(fileURLToPath(import.meta.url));

/** Abre a conexão, garante o esquema (idempotente) e os dados iniciais. */
export function openDb() {
  applySchema();
  seed();
  importBrandLogo();
}

export function applySchema() {
  exec(typeof SCHEMA_SQL === 'string' ? SCHEMA_SQL : fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'));
}

export function closeDb() {
  worker?.terminate();
  worker = undefined;
}

export const all = <T = Row>(sql: string, ...params: Params): T[] => exec(toPg(sql), params).rows as T[];

export const get = <T = Row>(sql: string, ...params: Params): T | undefined => exec(toPg(sql), params).rows[0] as T | undefined;

export const run = (sql: string, ...params: Params) => {
  let q = toPg(sql);
  const insert = /^\s*INSERT\b/i.test(q) && !/\bRETURNING\b/i.test(q);
  if (insert) q += ' RETURNING *';
  const r = exec(q, params);
  return { changes: r.rowCount, id: Number(r.rows[0]?.id ?? 0) };
};

let depth = 0;
/** Executa `fn` numa transação. Um lock consultivo serializa escritores entre instâncias. Aninhável via SAVEPOINT. */
export function tx<T>(fn: () => T): T {
  const sp = `sp${depth}`;
  if (depth === 0) {
    exec('BEGIN');
    exec('SELECT pg_advisory_xact_lock(4201)');
  } else exec(`SAVEPOINT ${sp}`);
  depth++;
  try {
    const result = fn();
    depth--;
    exec(depth === 0 ? 'COMMIT' : `RELEASE SAVEPOINT ${sp}`);
    return result;
  } catch (e) {
    depth--;
    exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO SAVEPOINT ${sp}; RELEASE SAVEPOINT ${sp}`);
    throw e;
  }
}

export const nowIso = () => new Date().toISOString();

export function getSetting<T>(key: string, fallback: T): T {
  const r = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  if (!r) return fallback;
  try {
    return JSON.parse(r.value) as T;
  } catch {
    return fallback;
  }
}

export function setSetting(key: string, value: unknown) {
  run(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    key, JSON.stringify(value), nowIso(),
  );
}

// Preenchido pelo empacotamento da Vercel (o arquivo schema.sql não acompanha o bundle).
declare const SCHEMA_SQL: string | undefined;
