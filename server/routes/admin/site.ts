import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../../config.ts';
import { all, get, nowIso, run, tx } from '../../db/index.ts';
import { audit } from '../../lib/audit.ts';
import { requirePerm } from '../../lib/auth.ts';
import { CONTENT_KEYS, DEFAULT_CONTENT, type ContentKey } from '../../lib/content-defaults.ts';
import { badRequest, conflict, notFound, parse } from '../../lib/http.ts';

export const siteRouter = Router();

// ───────── Sanitização do conteúdo editável ─────────
const URL_FIELD = /(Url|Image|Video|Href|Link|Banner)$/;
const COLOR_FIELD = /^(accent|accentSoft|glowColor)$/;

function safeUrl(v: string, field: string): string {
  const s = v.trim();
  if (!s) return '';
  if (/^(javascript|data|vbscript):/i.test(s)) throw badRequest(`Link inválido em ${field}.`);
  if (s.startsWith('/') || s.startsWith('#') || /^https?:\/\//i.test(s) || /^(mailto|tel):/i.test(s)) return s.slice(0, 2000);
  throw badRequest(`Link inválido em ${field}: use http(s)://, / ou #.`);
}

/** Aceita a URL de incorporação do Google Maps ou o código <iframe> completo copiado do Maps. */
function mapsEmbed(v: string): string {
  const s = v.trim();
  if (!s) return '';
  const src = s.match(/src="([^"]+)"/)?.[1] ?? s;
  let u: URL;
  try { u = new URL(src); } catch { throw badRequest('URL do mapa inválida.'); }
  const okHost = /(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname.startsWith('/maps');
  if (u.protocol !== 'https:' || !okHost) throw badRequest('Use o link "Incorporar um mapa" do Google Maps (https://www.google.com/maps/embed?...).');
  return u.toString();
}

function sanitize(def: any, input: any, pathName: string): any {
  if (Array.isArray(def)) {
    if (!Array.isArray(input)) throw badRequest(`Formato inválido em ${pathName}.`);
    const sample = def[0];
    return input.slice(0, 30).map((item, i) =>
      sample && typeof sample === 'object' ? sanitize(sample, item, `${pathName}[${i}]`) : safeUrl(String(item ?? ''), pathName),
    );
  }
  if (def && typeof def === 'object') {
    const out: Record<string, any> = {};
    for (const k of Object.keys(def)) out[k] = sanitize(def[k], input?.[k] ?? def[k], k);
    return out;
  }
  if (typeof def === 'boolean') return Boolean(input);
  if (typeof def === 'number') {
    const n = Number(input);
    if (!Number.isFinite(n)) throw badRequest(`Número inválido em ${pathName}.`);
    return n;
  }
  const s = String(input ?? '').slice(0, 5000);
  if (pathName === 'mapsEmbedUrl') return mapsEmbed(s);
  if (URL_FIELD.test(pathName)) return safeUrl(s, pathName);
  if (COLOR_FIELD.test(pathName)) {
    if (!/^#[0-9a-f]{6}$/i.test(s)) throw badRequest(`Cor inválida em ${pathName} (use #RRGGBB).`);
    return s.toLowerCase();
  }
  return s;
}

function sanitizeSection(key: ContentKey, value: unknown) {
  const out = sanitize(DEFAULT_CONTENT[key], value, key);
  if (key === 'animations') {
    out.introDurationMs = Math.min(4000, Math.max(1500, Math.round(out.introDurationMs)));
    if (!['suave', 'moderada', 'cinematografica'].includes(out.intensity)) out.intensity = 'moderada';
    if (!['session', 'always'].includes(out.introFrequency)) out.introFrequency = 'session';
  }
  if (key === 'brand' && !out.name.trim()) throw badRequest('O nome da barbearia é obrigatório.');
  return out;
}

siteRouter.get('/site/content', requirePerm('site.edit', 'settings.manage'), (_req, res) => {
  const rows = all('SELECT key, draft, published, updated_at, published_at FROM site_content');
  const out: Record<string, any> = {};
  let pending = false;
  for (const r of rows) {
    out[r.key] = { draft: JSON.parse(r.draft), published: JSON.parse(r.published), updated_at: r.updated_at, published_at: r.published_at, changed: r.draft !== r.published };
    if (r.draft !== r.published) pending = true;
  }
  res.json({ sections: out, pending });
});

siteRouter.put('/site/content/:key', requirePerm('site.edit', 'settings.manage'), (req, res) => {
  const key = String(req.params.key) as ContentKey;
  if (!CONTENT_KEYS.includes(key)) throw notFound('Seção desconhecida.');
  const value = sanitizeSection(key, req.body?.value);
  const json = JSON.stringify(value);
  const now = nowIso();
  if (req.body?.publish) run('UPDATE site_content SET draft = ?, published = ?, updated_at = ?, published_at = ? WHERE key = ?', json, json, now, now, key);
  else run('UPDATE site_content SET draft = ?, updated_at = ? WHERE key = ?', json, now, key);
  audit(req, req.body?.publish ? 'site_publicado' : 'site_rascunho_salvo', 'site_content', key);
  res.json({ ok: true, value });
});

siteRouter.post('/site/publish', requirePerm('site.edit'), (req, res) => {
  const changed = all('SELECT key FROM site_content WHERE draft <> published').map((r) => r.key);
  run('UPDATE site_content SET published = draft, published_at = ? WHERE draft <> published', nowIso());
  audit(req, 'site_publicado', 'site_content', null, { secoes: changed });
  res.json({ ok: true, published: changed });
});

siteRouter.post('/site/discard', requirePerm('site.edit'), (req, res) => {
  run('UPDATE site_content SET draft = published, updated_at = ? WHERE draft <> published', nowIso());
  audit(req, 'site_rascunho_descartado', 'site_content');
  res.json({ ok: true });
});

// ───────── Upload de mídia ─────────
const MIME: Record<string, { ext: string; kind: 'image' | 'video'; max: number }> = {
  'image/jpeg': { ext: 'jpg', kind: 'image', max: 8 << 20 },
  'image/png': { ext: 'png', kind: 'image', max: 8 << 20 },
  'image/webp': { ext: 'webp', kind: 'image', max: 8 << 20 },
  'image/gif': { ext: 'gif', kind: 'image', max: 8 << 20 },
  'image/avif': { ext: 'avif', kind: 'image', max: 8 << 20 },
  'video/mp4': { ext: 'mp4', kind: 'video', max: 80 << 20 },
  'video/webm': { ext: 'webm', kind: 'video', max: 80 << 20 },
};

/** Confere a assinatura binária do arquivo (o tipo informado pelo navegador não é confiável). */
function sniff(buf: Buffer): string | null {
  const hex = buf.subarray(0, 12).toString('hex');
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex.startsWith('89504e47')) return 'image/png';
  if (hex.startsWith('47494638')) return 'image/gif';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.subarray(4, 8).toString() === 'ftyp') return /avif|avis/.test(buf.subarray(8, 12).toString()) ? 'image/avif' : 'video/mp4';
  if (hex.startsWith('1a45dfa3')) return 'video/webm';
  return null;
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = path.join(config.uploadsDir, new Date().toISOString().slice(0, 7));
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => cb(null, `${crypto.randomBytes(12).toString('hex')}.${MIME[file.mimetype]?.ext ?? 'bin'}`),
  }),
  limits: { fileSize: 80 << 20, files: 10 },
  fileFilter: (_req, file, cb) => (MIME[file.mimetype] ? cb(null, true) : cb(badRequest('Formato não suportado. Use JPG, PNG, WEBP, GIF, AVIF, MP4 ou WEBM.'))),
});

const mediaPerms = requirePerm('site.edit', 'gallery.manage', 'products.manage', 'services.manage', 'professionals.manage', 'finance.manage', 'settings.manage');

siteRouter.post('/media', mediaPerms, upload.array('files', 10), (req, res) => {
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (!files.length) throw badRequest('Nenhum arquivo enviado.');
  const out: any[] = [];
  try {
    for (const f of files) {
      const fd = fs.openSync(f.path, 'r');
      const head = Buffer.alloc(16);
      fs.readSync(fd, head, 0, 16, 0);
      fs.closeSync(fd);
      const real = sniff(head);
      const info = real ? MIME[real] : undefined;
      if (!real || !info || info.kind !== MIME[f.mimetype].kind) throw badRequest(`Arquivo "${f.originalname}" não é uma imagem/vídeo válido.`);
      if (f.size > info.max) throw badRequest(`"${f.originalname}" excede ${info.max >> 20} MB.`);
      const rel = path.relative(config.uploadsDir, f.path).split(path.sep).join('/');
      const url = `/uploads/${rel}`;
      const width = Number(req.body?.width) || null;
      const height = Number(req.body?.height) || null;
      const id = run('INSERT INTO media (kind, url, original_name, mime, size, width, height, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        info.kind, url, f.originalname.slice(0, 200), real, f.size, files.length === 1 ? width : null, files.length === 1 ? height : null, req.user!.id).id;
      out.push({ id, url, kind: info.kind, mime: real, size: f.size });
    }
  } catch (e) {
    for (const f of files) if (!out.some((o) => o.url.endsWith(path.basename(f.path)))) fs.rmSync(f.path, { force: true });
    throw e;
  }
  audit(req, 'midia_enviada', 'media', out.map((o) => o.id).join(','));
  res.status(201).json(out);
});

siteRouter.get('/media', mediaPerms, (req, res) => {
  const kind = req.query.kind === 'video' ? 'video' : req.query.kind === 'image' ? 'image' : null;
  res.json(all(`SELECT m.*, u.name uploaded_by_name FROM media m LEFT JOIN users u ON u.id = m.uploaded_by ${kind ? 'WHERE m.kind = ?' : ''} ORDER BY m.id DESC LIMIT 300`, ...(kind ? [kind] : [])));
});

function mediaUsage(url: string): string[] {
  const used: string[] = [];
  const like = `%${url}%`;
  for (const r of all('SELECT key FROM site_content WHERE draft LIKE ? OR published LIKE ?', like, like)) used.push(`Site: ${r.key}`);
  if (get('SELECT 1 FROM gallery_items WHERE url = ? OR thumb_url = ?', url, url)) used.push('Galeria');
  if (get('SELECT 1 FROM product_images WHERE url = ?', url)) used.push('Produtos');
  if (get('SELECT 1 FROM service_images WHERE url = ? UNION SELECT 1 FROM services WHERE cover_url = ?', url, url)) used.push('Serviços');
  if (get('SELECT 1 FROM professionals WHERE photo_url = ?', url)) used.push('Profissionais');
  if (get('SELECT 1 FROM finance_entries WHERE attachment_url = ?', url)) used.push('Financeiro');
  return used;
}

siteRouter.delete('/media/:id', mediaPerms, (req, res) => {
  const m = get('SELECT * FROM media WHERE id = ?', Number(req.params.id));
  if (!m) throw notFound();
  const used = mediaUsage(m.url);
  if (used.length && req.query.force !== '1') throw conflict(`Arquivo em uso: ${used.join(', ')}. Remova as referências antes de excluir.`);
  const file = path.join(config.uploadsDir, m.url.replace(/^\/uploads\//, ''));
  if (file.startsWith(config.uploadsDir)) fs.rmSync(file, { force: true });
  run('DELETE FROM media WHERE id = ?', m.id);
  audit(req, 'midia_excluida', 'media', m.id, { url: m.url });
  res.json({ ok: true });
});

// ───────── Galeria ─────────
export function toEmbedUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw badRequest('Link de vídeo inválido.'); }
  const h = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
    const id = u.searchParams.get('v') ?? u.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{6,})/)?.[1];
    if (id) return `https://www.youtube-nocookie.com/embed/${id}`;
  }
  if (h === 'youtu.be') return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}`;
  if (h === 'vimeo.com' || h === 'player.vimeo.com') {
    const id = u.pathname.match(/(\d{5,})/)?.[1];
    if (id) return `https://player.vimeo.com/video/${id}`;
  }
  if (h === 'instagram.com') {
    const m = u.pathname.match(/\/(p|reel|tv)\/([\w-]+)/);
    if (m) return `https://www.instagram.com/${m[1]}/${m[2]}/embed`;
  }
  throw badRequest('Link não suportado. Use YouTube, Vimeo ou Instagram.');
}

const galleryCategories = ['ambiente', 'estacoes', 'trabalhos', 'cortes', 'barbas', 'equipe', 'bastidores', 'videos'] as const;
const gallerySchema = z.object({
  type: z.enum(['image', 'video', 'embed']),
  url: z.string().trim().min(1).max(2000),
  thumb_url: z.string().max(2000).nullable().optional(),
  caption: z.string().max(200).default(''),
  category: z.enum(galleryCategories),
  active: z.boolean().default(true),
});

const galleryPayload = (b: z.infer<typeof gallerySchema>) => {
  const url = b.type === 'embed' ? toEmbedUrl(b.url) : b.url.startsWith('/uploads/') ? b.url : (() => { throw badRequest('Envie o arquivo pela galeria ou use um link de vídeo.'); })();
  return { ...b, url, thumb_url: b.thumb_url && b.thumb_url.startsWith('/uploads/') ? b.thumb_url : null };
};

siteRouter.get('/gallery', requirePerm('gallery.manage', 'site.edit'), (_req, res) => {
  res.json(all('SELECT * FROM gallery_items ORDER BY sort_order, id'));
});

siteRouter.post('/gallery', requirePerm('gallery.manage'), (req, res) => {
  const items = z.array(gallerySchema).min(1).max(30).safeParse(Array.isArray(req.body) ? req.body : [req.body]);
  if (!items.success) throw badRequest('Dados da mídia inválidos.');
  const ids = tx(() => items.data.map((raw) => {
    const b = galleryPayload(raw);
    return run('INSERT INTO gallery_items (type, url, thumb_url, caption, category, active, sort_order) VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order),0)+1 FROM gallery_items))',
      b.type, b.url, b.thumb_url, b.caption, b.category, b.active ? 1 : 0).id;
  }));
  audit(req, 'galeria_adicionada', 'gallery', ids.join(','));
  res.status(201).json({ ids });
});

siteRouter.put('/gallery/:id', requirePerm('gallery.manage'), (req, res) => {
  const b = galleryPayload(parse(gallerySchema, req.body));
  const r = run('UPDATE gallery_items SET type = ?, url = ?, thumb_url = ?, caption = ?, category = ?, active = ? WHERE id = ?',
    b.type, b.url, b.thumb_url, b.caption, b.category, b.active ? 1 : 0, Number(req.params.id));
  if (!r.changes) throw notFound();
  audit(req, 'galeria_editada', 'gallery', String(req.params.id));
  res.json({ ok: true });
});

siteRouter.delete('/gallery/:id', requirePerm('gallery.manage'), (req, res) => {
  if (!run('DELETE FROM gallery_items WHERE id = ?', Number(req.params.id)).changes) throw notFound();
  audit(req, 'galeria_excluida', 'gallery', String(req.params.id));
  res.json({ ok: true });
});

siteRouter.post('/gallery/reorder', requirePerm('gallery.manage'), (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.number().int()) }), req.body);
  tx(() => ids.forEach((id, i) => run('UPDATE gallery_items SET sort_order = ? WHERE id = ?', i, id)));
  res.json({ ok: true });
});
