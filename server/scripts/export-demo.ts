/**
 * Gera a vitrine estática do site para o GitHub Pages (sem servidor): congela as respostas públicas da API
 * num único JSON que o frontend lê quando compilado com --mode pages. Ações (agendar, comprar, painel) ficam desativadas.
 *   npm run build:pages   (com o banco local rodando: `npm run dev`)
 * shortcut: horários disponíveis ficam congelados na data da exportação; reexporte para atualizar.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { all, openDb, closeDb } from '../db/index.ts';
import { createApp } from '../index.ts';
import { addDays, nowLocal } from '../lib/time.ts';

const out = process.argv[2] || 'dist-pages';
const base = process.argv[3] || '/barbeariaescocio/';

openDb();
const server = createApp().listen(0);
await new Promise((r) => server.once('listening', r));
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const urls = ['/api/public/site', '/api/public/cart'];
for (const store of ['barber', 'shop']) {
  urls.push(`/api/public/store/${store}/categories`, `/api/public/store/${store}/products`);
  for (const p of all<{ slug: string }>('SELECT slug FROM products WHERE store = ? AND active = 1', store)) {
    urls.push(`/api/public/store/${store}/products/${encodeURIComponent(p.slug)}`);
  }
}
const today = nowLocal().date;
const pros: (number | 'any')[] = ['any', ...all<{ id: number }>('SELECT id FROM professionals WHERE active = 1').map((p) => p.id)];
for (const s of all<{ id: number }>('SELECT id FROM services WHERE active = 1')) {
  for (const pro of pros) {
    urls.push(`/api/public/availability/days?service=${s.id}&professional=${pro}`);
    for (let i = 0; i < 31; i++) urls.push(`/api/public/availability?service=${s.id}&date=${addDays(today, i)}&professional=${pro}`);
  }
}

const data: Record<string, unknown> = {};
for (const u of urls) {
  const r = await fetch(origin + u);
  if (r.ok) data[u] = await r.json();
  else console.warn(`ignorado (${r.status}): ${u}`);
}
server.close();
closeDb();

// URLs de arquivos enviados passam a apontar para a cópia dentro do site estático
const json = JSON.stringify(data).replaceAll('"/uploads/', `"${base}uploads/`);
fs.writeFileSync(path.join(out, 'demo-api.json'), json);
if (fs.existsSync('uploads')) fs.cpSync('uploads', path.join(out, 'uploads'), { recursive: true });
fs.copyFileSync(path.join(out, 'index.html'), path.join(out, '404.html')); // rotas do SPA no GitHub Pages
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`Vitrine pronta em ${out}/ (${Object.keys(data).length} respostas congeladas).`);
process.exit(0);
