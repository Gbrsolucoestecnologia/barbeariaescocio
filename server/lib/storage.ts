import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.ts';

/** Arquivos enviados: Supabase Storage quando configurado, senão a pasta local `uploads/`. URLs públicas são sempre `/uploads/<rel>`. */
const sb = config.supabase;
export const remoteStorage = () => Boolean(sb.url && sb.serviceKey);
export const publicUrl = (rel: string) => `${sb.url}/storage/v1/object/public/${sb.bucket}/${rel}`;

const sbFetch = (rel: string, init: RequestInit) =>
  fetch(`${sb.url}/storage/v1/object/${sb.bucket}/${rel}`, { ...init, headers: { Authorization: `Bearer ${sb.serviceKey}`, apikey: sb.serviceKey, ...init.headers } });

export async function saveUpload(rel: string, data: Buffer, mime: string) {
  if (!remoteStorage()) {
    const file = path.join(config.uploadsDir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    return;
  }
  const r = await sbFetch(rel, { method: 'POST', body: new Uint8Array(data), headers: { 'Content-Type': mime, 'x-upsert': 'true', 'Cache-Control': 'max-age=2592000' } });
  if (!r.ok) throw new Error(`Falha ao enviar arquivo ao Supabase Storage (${r.status}): ${await r.text()}`);
}

export async function removeUpload(rel: string) {
  if (!remoteStorage()) {
    const file = path.join(config.uploadsDir, rel);
    if (file.startsWith(config.uploadsDir)) fs.rmSync(file, { force: true });
    return;
  }
  await sbFetch(rel, { method: 'DELETE' }).catch(() => undefined); // registro some mesmo se o arquivo já não existir
}
