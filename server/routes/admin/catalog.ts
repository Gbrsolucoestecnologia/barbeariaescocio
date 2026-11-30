import { Router } from 'express';
import { z } from 'zod';
import { all, get, nowIso, run, tx } from '../../db/index.ts';
import { audit } from '../../lib/audit.ts';
import { requirePerm } from '../../lib/auth.ts';
import { badRequest, bool, cents, conflict, notFound, optCents, parse, slugify, urlOrEmpty } from '../../lib/http.ts';
import { publicServices } from '../public.ts';

export const catalogRouter = Router();

// ───────── Serviços e planos ─────────
const serviceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  kind: z.enum(['servico', 'plano']),
  finance_category: z.string().trim().min(2).max(60),
  description: z.string().max(2000).default(''),
  includes: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  price_cents: cents,
  promo_price_cents: optCents,
  duration_min: z.number().int().min(5).max(480),
  cover_url: urlOrEmpty.nullable().optional(),
  images: z.array(urlOrEmpty).max(20).default([]),
  professional_ids: z.array(z.number().int()).default([]),
  availability_note: z.string().max(200).default(''),
  featured: bool.default(0),
  active: bool.default(1),
});

catalogRouter.get('/services', requirePerm('services.manage', 'appointments.manage', 'appointments.view_all', 'appointments.view_own'), (_req, res) => {
  res.json(publicServices(true).map((s) => ({
    ...s,
    finance_category: get('SELECT finance_category FROM services WHERE id = ?', s.id)!.finance_category,
    appointments: get<{ n: number }>('SELECT COUNT(*) n FROM appointments WHERE service_id = ?', s.id)!.n,
  })));
});

function saveService(id: number | null, b: z.infer<typeof serviceSchema>) {
  if (b.promo_price_cents != null && b.promo_price_cents >= b.price_cents) throw badRequest('O preço promocional deve ser menor que o preço normal.');
  return tx(() => {
    let slug = slugify(b.name);
    if (get('SELECT 1 FROM services WHERE slug = ? AND id IS NOT ?', slug, id)) slug = `${slug}-${Date.now().toString(36)}`;
    const vals = [b.name, slug, b.kind, b.finance_category, b.description, JSON.stringify(b.includes), b.price_cents, b.promo_price_cents ?? null,
      b.duration_min, b.cover_url || null, b.availability_note, b.featured, b.active] as const;
    if (id) {
      run(`UPDATE services SET name=?, slug=?, kind=?, finance_category=?, description=?, includes=?, price_cents=?, promo_price_cents=?, duration_min=?,
           cover_url=?, availability_note=?, featured=?, active=?, updated_at=? WHERE id = ?`, ...vals, nowIso(), id);
    } else {
      const max = get<{ m: number }>('SELECT COALESCE(MAX(sort_order),0)+1 m FROM services')!.m;
      id = run(`INSERT INTO services (name, slug, kind, finance_category, description, includes, price_cents, promo_price_cents, duration_min, cover_url,
           availability_note, featured, active, sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, ...vals, max).id;
    }
    run('DELETE FROM service_images WHERE service_id = ?', id);
    b.images.filter(Boolean).forEach((url, i) => run('INSERT INTO service_images (service_id, url, sort_order) VALUES (?, ?, ?)', id, url, i));
    run('DELETE FROM service_professionals WHERE service_id = ?', id);
    for (const pid of b.professional_ids) run('INSERT INTO service_professionals (service_id, professional_id) VALUES (?, ?)', id, pid);
    return id!;
  });
}

catalogRouter.post('/services', requirePerm('services.manage'), (req, res) => {
  const b = parse(serviceSchema, req.body);
  const id = saveService(null, b);
  audit(req, 'servico_criado', 'service', id, { nome: b.name, preco: b.price_cents });
  res.status(201).json({ id });
});

catalogRouter.put('/services/:id', requirePerm('services.manage'), (req, res) => {
  const id = Number(req.params.id);
  const before = get('SELECT * FROM services WHERE id = ?', id);
  if (!before) throw notFound();
  const b = parse(serviceSchema, req.body);
  saveService(id, b);
  const priceChanged = before.price_cents !== b.price_cents || (before.promo_price_cents ?? null) !== (b.promo_price_cents ?? null);
  audit(req, priceChanged ? 'preco_servico_alterado' : 'servico_editado', 'service', id,
    priceChanged ? { nome: b.name, de: before.price_cents, para: b.price_cents, promo_de: before.promo_price_cents, promo_para: b.promo_price_cents ?? null } : { nome: b.name });
  res.json({ ok: true });
});

catalogRouter.delete('/services/:id', requirePerm('services.manage'), (req, res) => {
  const id = Number(req.params.id);
  const s = get('SELECT name FROM services WHERE id = ?', id);
  if (!s) throw notFound();
  if (get('SELECT 1 FROM appointments WHERE service_id = ?', id)) throw conflict('Este serviço possui agendamentos no histórico. Desative-o em vez de excluir.');
  run('DELETE FROM services WHERE id = ?', id);
  audit(req, 'servico_excluido', 'service', id, s);
  res.json({ ok: true });
});

catalogRouter.post('/services/reorder', requirePerm('services.manage'), (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.number().int()) }), req.body);
  tx(() => ids.forEach((id, i) => run('UPDATE services SET sort_order = ? WHERE id = ?', i, id)));
  res.json({ ok: true });
});

// ───────── Profissionais ─────────
const proSchema = z.object({
  name: z.string().trim().min(2).max(80),
  title: z.string().max(60).default(''),
  bio: z.string().max(1000).default(''),
  photo_url: urlOrEmpty.nullable().optional(),
  instagram: z.string().max(120).nullable().optional(),
  commission_pct: z.number().min(0).max(100).default(0),
  active: bool.default(1),
  show_on_site: bool.default(1),
  service_ids: z.array(z.number().int()).optional(),
});

catalogRouter.get('/professionals', requirePerm('professionals.manage', 'appointments.view_all', 'appointments.view_own', 'appointments.manage', 'schedule.manage', 'reports.view'), (_req, res) => {
  const pros = all('SELECT * FROM professionals ORDER BY sort_order, id');
  res.json(pros.map((p) => ({
    ...p,
    service_ids: all('SELECT service_id FROM service_professionals WHERE professional_id = ?', p.id).map((r) => r.service_id),
    hours: all('SELECT weekday, start_min, end_min FROM professional_hours WHERE professional_id = ? ORDER BY weekday, start_min', p.id),
    user: get('SELECT id, name, email FROM users WHERE professional_id = ?', p.id) ?? null,
  })));
});

function savePro(id: number | null, b: z.infer<typeof proSchema>) {
  return tx(() => {
    const vals = [b.name, b.title, b.bio, b.photo_url || null, b.instagram || null, b.commission_pct, b.active, b.show_on_site] as const;
    if (id) run('UPDATE professionals SET name=?, title=?, bio=?, photo_url=?, instagram=?, commission_pct=?, active=?, show_on_site=? WHERE id = ?', ...vals, id);
    else id = run('INSERT INTO professionals (name, title, bio, photo_url, instagram, commission_pct, active, show_on_site, sort_order) VALUES (?,?,?,?,?,?,?,?, (SELECT COALESCE(MAX(sort_order),0)+1 FROM professionals))', ...vals).id;
    if (b.service_ids) {
      run('DELETE FROM service_professionals WHERE professional_id = ?', id);
      for (const sid of b.service_ids) run('INSERT INTO service_professionals (service_id, professional_id) VALUES (?, ?)', sid, id);
    }
    return id!;
  });
}

catalogRouter.post('/professionals', requirePerm('professionals.manage'), (req, res) => {
  const b = parse(proSchema, req.body);
  const id = savePro(null, b);
  audit(req, 'profissional_criado', 'professional', id, { nome: b.name });
  res.status(201).json({ id });
});

catalogRouter.put('/professionals/:id', requirePerm('professionals.manage'), (req, res) => {
  const id = Number(req.params.id);
  const before = get('SELECT * FROM professionals WHERE id = ?', id);
  if (!before) throw notFound();
  const b = parse(proSchema, req.body);
  if (!b.active && before.active) {
    const future = get<{ n: number }>("SELECT COUNT(*) n FROM appointments WHERE professional_id = ? AND date >= to_char(CURRENT_DATE, 'YYYY-MM-DD') AND status IN ('aguardando','confirmado')", id)!.n;
    if (future > 0 && !req.query.force) throw conflict(`Este profissional tem ${future} atendimento(s) futuro(s). Reagende-os antes de desativar.`);
  }
  savePro(id, b);
  audit(req, before.commission_pct !== b.commission_pct ? 'profissional_comissao_alterada' : 'profissional_editado', 'professional', id, { nome: b.name, ativo: b.active });
  res.json({ ok: true });
});

catalogRouter.delete('/professionals/:id', requirePerm('professionals.manage'), (req, res) => {
  const id = Number(req.params.id);
  const p = get('SELECT name FROM professionals WHERE id = ?', id);
  if (!p) throw notFound();
  if (get('SELECT 1 FROM appointments WHERE professional_id = ?', id)) throw conflict('Profissional com histórico de atendimentos. Desative-o em vez de excluir.');
  run('DELETE FROM professionals WHERE id = ?', id);
  audit(req, 'profissional_excluido', 'professional', id, p);
  res.json({ ok: true });
});

catalogRouter.put('/professionals/:id/hours', requirePerm('professionals.manage', 'schedule.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!get('SELECT 1 FROM professionals WHERE id = ?', id)) throw notFound();
  const { custom, hours } = parse(z.object({
    custom: z.boolean(),
    hours: z.array(z.object({ weekday: z.number().int().min(0).max(6), start_min: z.number().int().min(0).max(1440), end_min: z.number().int().min(0).max(1440) })).default([]),
  }), req.body);
  tx(() => {
    run('DELETE FROM professional_hours WHERE professional_id = ?', id);
    if (custom) for (const h of hours) {
      if (h.end_min <= h.start_min) throw badRequest('Intervalo de horário inválido.');
      run('INSERT INTO professional_hours (professional_id, weekday, start_min, end_min) VALUES (?, ?, ?, ?)', id, h.weekday, h.start_min, h.end_min);
    }
  });
  audit(req, 'profissional_horarios_alterados', 'professional', id, { personalizado: custom, horarios: hours.length });
  res.json({ ok: true });
});

// ───────── Clientes (dados pessoais: exige clients.view) ─────────
const clientStats = `
  (SELECT COUNT(*) FROM appointments a WHERE a.client_id = c.id) appointments_count,
  (SELECT MIN(a.date) FROM appointments a WHERE a.client_id = c.id AND a.status = 'concluido') first_visit,
  (SELECT MAX(a.date) FROM appointments a WHERE a.client_id = c.id AND a.status = 'concluido') last_visit,
  (SELECT COUNT(*) FROM orders o WHERE o.client_id = c.id) orders_count,
  COALESCE((SELECT SUM(a.price_cents) FROM appointments a WHERE a.client_id = c.id AND a.payment_status = 'pago'), 0)
  + COALESCE((SELECT SUM(o.total_cents) FROM orders o WHERE o.client_id = c.id AND o.payment_status = 'aprovado'), 0) total_spent_cents`;

catalogRouter.get('/clients', requirePerm('clients.view'), (req, res) => {
  const where: string[] = [];
  const params: any[] = [];
  if (req.query.q) {
    const q = String(req.query.q).trim();
    const d = q.replace(/\D/g, '');
    where.push(`(c.name LIKE ? OR c.email LIKE ?${d.length >= 4 ? ' OR c.phone LIKE ?' : ''})`);
    params.push(`%${q}%`, `%${q}%`);
    if (d.length >= 4) params.push(`%${d}%`);
  }
  const filter = String(req.query.filter || '');
  const having = filter === 'com_compras' ? 'WHERE orders_count > 0' : filter === 'com_atendimentos' ? 'WHERE appointments_count > 0' : filter === 'sem_retorno' ? "WHERE last_visit < to_char(CURRENT_DATE - 60, 'YYYY-MM-DD')" : '';
  const sortMap: Record<string, string> = { gasto: 'total_spent_cents DESC', recente: 'last_visit DESC', nome: 'name COLLATE NOCASE' };
  const sort = sortMap[String(req.query.sort)] ?? 'id DESC';
  const inner = `SELECT c.*, ${clientStats} FROM clients c ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  const per = 30;
  const page = Math.max(1, Number(req.query.page) || 1);
  const total = get<{ n: number }>(`SELECT COUNT(*) n FROM (${inner}) t ${having}`, ...params)!.n;
  const items = all(`SELECT * FROM (${inner}) t ${having} ORDER BY ${sort} LIMIT ? OFFSET ?`, ...params, per, (page - 1) * per);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / per)) });
});

catalogRouter.get('/clients/:id', requirePerm('clients.view'), (req, res) => {
  const c = get(`SELECT c.*, ${clientStats} FROM clients c WHERE c.id = ?`, Number(req.params.id));
  if (!c) throw notFound();
  res.json({
    ...c,
    appointments: all(
      `SELECT a.id, a.code, a.date, a.start_min, a.service_name, a.price_cents, a.status, a.payment_status, p.name professional_name
       FROM appointments a JOIN professionals p ON p.id = a.professional_id WHERE a.client_id = ? ORDER BY a.date DESC, a.start_min DESC`, c.id,
    ),
    orders: all('SELECT id, code, created_at, total_cents, status, payment_status FROM orders WHERE client_id = ? ORDER BY id DESC', c.id),
  });
});

catalogRouter.put('/clients/:id', requirePerm('clients.manage'), (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email().max(120).nullable().or(z.literal('')), notes: z.string().max(1000) }), req.body);
  const id = Number(req.params.id);
  if (!run('UPDATE clients SET name = ?, email = ?, notes = ? WHERE id = ?', b.name, b.email || null, b.notes, id).changes) throw notFound();
  audit(req, 'cliente_editado', 'client', id);
  res.json({ ok: true });
});

/** LGPD: remove dados pessoais preservando registros financeiros e operacionais. */
catalogRouter.post('/clients/:id/anonymize', requirePerm('clients.manage'), (req, res) => {
  const id = Number(req.params.id);
  const c = get('SELECT id FROM clients WHERE id = ?', id);
  if (!c) throw notFound();
  tx(() => {
    run("UPDATE clients SET name = 'Cliente anonimizado', phone = ?, email = NULL, notes = '', anonymized_at = ? WHERE id = ?", `anon-${id}-${Date.now()}`, nowIso(), id);
    run("UPDATE orders SET customer_name = 'Cliente anonimizado', customer_phone = '', customer_email = NULL, address = NULL WHERE client_id = ?", id);
  });
  audit(req, 'cliente_anonimizado', 'client', id);
  res.json({ ok: true });
});
