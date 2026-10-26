import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { config } from '../config.ts';
import { importBrandLogo, seed } from './seed.ts';

const here = path.dirname(fileURLToPath(import.meta.url));

export type Row = Record<string, any>;
type Params = SQLInputValue[] | [Record<string, SQLInputValue>];

let db: DatabaseSync;

export function openDb(file = config.databasePath) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'));
  seed();
  importBrandLogo();
  return db;
}

export function getDb() {
  if (!db) openDb();
  return db;
}

export const all = <T = Row>(sql: string, ...params: Params): T[] =>
  getDb().prepare(sql).all(...(params as SQLInputValue[])) as T[];

export const get = <T = Row>(sql: string, ...params: Params): T | undefined =>
  getDb().prepare(sql).get(...(params as SQLInputValue[])) as T | undefined;

export const run = (sql: string, ...params: Params) => {
  const r = getDb().prepare(sql).run(...(params as SQLInputValue[]));
  return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
};

let depth = 0;
/** Executa `fn` numa transação. BEGIN IMMEDIATE serializa escritores concorrentes. Aninhável via SAVEPOINT. */
export function tx<T>(fn: () => T): T {
  const d = getDb();
  const sp = `sp${depth}`;
  d.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`);
  depth++;
  try {
    const result = fn();
    depth--;
    d.exec(depth === 0 ? 'COMMIT' : `RELEASE ${sp}`);
    return result;
  } catch (e) {
    depth--;
    d.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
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
