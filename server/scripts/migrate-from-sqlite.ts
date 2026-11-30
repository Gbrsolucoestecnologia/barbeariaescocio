/**
 * Copia os dados do banco SQLite antigo (data/escbarber.db) e da pasta uploads/ para o Postgres/Supabase.
 *
 *   DATABASE_URL=...  SUPABASE_URL=...  SUPABASE_SERVICE_ROLE_KEY=...  npm run migrate-sqlite [-- --force]
 *
 * - Recusa rodar se o destino já tiver usuários (evita sobrescrever produção), a menos que use --force.
 * - Mantém os mesmos IDs e ajusta as sequências; depois roda o seed (idempotente).
 * - Envia cada arquivo de uploads/ (e a logo de brand/) ao bucket público do Supabase Storage.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.ts';
import { all, applySchema, closeDb, get, run, tx } from '../db/index.ts';
import { seed } from '../db/seed.ts';
import { remoteStorage, saveUpload } from '../lib/storage.ts';

const sqlitePath = path.resolve(process.env.SQLITE_PATH || './data/escbarber.db');
const force = process.argv.includes('--force');
if (!fs.existsSync(sqlitePath)) throw new Error(`Banco SQLite não encontrado: ${sqlitePath}`);
const src = new DatabaseSync(sqlitePath, { readOnly: true });

applySchema();
const hasUsers = get<{ n: number }>('SELECT COUNT(*) n FROM users')!.n;
if (hasUsers && !force) {
  console.error('O banco de destino já tem usuários. Use --force para APAGAR os dados de destino e copiar de novo.');
  process.exit(1);
}

// Ordem das tabelas = ordem de criação no schema (respeita as chaves estrangeiras)
const schemaSql = fs.readFileSync(path.resolve('server/db/schema.sql'), 'utf8');
const tables = [...schemaSql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map((m) => m[1]);

tx(() => {
  run(`TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
  for (const t of tables) {
    const pgCols = new Set(all<{ column_name: string }>('SELECT column_name FROM information_schema.columns WHERE table_name = ? AND table_schema = current_schema()', t).map((c) => c.column_name));
    const hasRowid = (() => { try { src.prepare(`SELECT rowid FROM ${t} LIMIT 1`).all(); return true; } catch { return false; } })();
    const rows = src.prepare(`SELECT * FROM ${t}${hasRowid ? ' ORDER BY rowid' : ''}`).all() as Record<string, any>[];
    for (const r of rows) {
      const cols = Object.keys(r).filter((c) => pgCols.has(c));
      run(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map((c) => r[c]));
    }
    if (pgCols.has('id') && t !== 'sessions' && t !== 'carts') {
      run(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM ${t}`);
    }
    console.log(`${t}: ${rows.length}`);
  }
});
seed();

if (remoteStorage()) {
  const sb = config.supabase;
  const r = await fetch(`${sb.url}/storage/v1/bucket`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sb.serviceKey}`, apikey: sb.serviceKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: sb.bucket, name: sb.bucket, public: true }),
  });
  if (!r.ok && !/already exists|Duplicate/i.test(await r.text())) throw new Error(`Não foi possível criar o bucket ${sb.bucket} (${r.status}).`);
  const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', mp4: 'video/mp4', webm: 'video/webm' };
  const dir = path.resolve(process.env.UPLOADS_DIR || './uploads');
  const files = fs.existsSync(dir) ? (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(dir, f)).isFile()) : [];
  for (const f of files) {
    const rel = f.split(path.sep).join('/');
    await saveUpload(rel, fs.readFileSync(path.join(dir, f)), MIME[path.extname(f).slice(1).toLowerCase()] ?? 'application/octet-stream');
    console.log(`upload: ${rel}`);
  }
} else {
  console.log('SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY não definidos: arquivos de uploads/ não foram enviados.');
}

closeDb();
console.log('Migração concluída.');
