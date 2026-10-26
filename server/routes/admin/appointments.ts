import { Router, type Request } from 'express';
import { z } from 'zod';
import { all, get, getSetting, nowIso, run, setSetting, tx } from '../../db/index.ts';
import { audit } from '../../lib/audit.ts';
import { can, requirePerm } from '../../lib/auth.ts';
import { availability, bookingRules, slotsForProfessional, workingRanges } from '../../lib/availability.ts';
import { DEFAULT_SETTINGS } from '../../lib/content-defaults.ts';
import { addPayment, cancelOriginIncome, originIncome, paidTotal, upsertOriginIncome } from '../../lib/finance.ts';
import { HttpError, badRequest, conflict, dateStr, isValidPhone, normalizePhone, notFound, parse, randomCode } from '../../lib/http.ts';
import { upsertClient } from '../../lib/orders.ts';
import { minToHHMM, todayLocal } from '../../lib/time.ts';

export const appointmentsRouter = Router();

/** Restringe a consulta à própria agenda quando o usuário não pode ver todas. */
function scopeProfessional(req: Request): number | null | 'none' {
  if (can(req, 'appointments.view_all')) return null;
  if (can(req, 'appointments.view_own') && req.user!.professional_id) return req.user!.professional_id;
  return 'none';
}

function loadAppointment(req: Request, id: number) {
  const a = get(
    `SELECT a.*, c.name client_name, c.phone client_phone, c.email client_email, p.name professional_name
     FROM appointments a JOIN clients c ON c.id = a.client_id JOIN professionals p ON p.id = a.professional_id WHERE a.id = ?`, id,
  );
  if (!a) throw notFound('Agendamento não encontrado.');
  const scope = scopeProfessional(req);
  if (scope === 'none' || (scope !== null && a.professional_id !== scope)) throw new HttpError(403, 'Você só pode acessar a sua própria agenda.');
  return a;
}

const logAppt = (id: number, req: Request, action: string, details?: unknown) =>
  run('INSERT INTO appointment_events (appointment_id, user_id, action, details) VALUES (?, ?, ?, ?)', id, req.user!.id, action, details ? JSON.stringify(details) : null);

appointmentsRouter.get('/appointments', requirePerm('appointments.view_all', 'appointments.view_own'), (req, res) => {
  const scope = scopeProfessional(req);
  if (scope === 'none') return res.json({ items: [], total: 0, page: 1, pages: 1 });
  const where: string[] = [];
  const params: any[] = [];
  if (scope !== null) { where.push('a.professional_id = ?'); params.push(scope); }
  else if (req.query.professional_id) { where.push('a.professional_id = ?'); params.push(Number(req.query.professional_id)); }
  if (req.query.from) { where.push('a.date >= ?'); params.push(String(req.query.from)); }
  if (req.query.to) { where.push('a.date <= ?'); params.push(String(req.query.to)); }
  if (req.query.status) { where.push('a.status = ?'); params.push(String(req.query.status)); }
  if (req.query.q) {
    const q = String(req.query.q).trim();
    const digits = q.replace(/\D/g, '');
    where.push(`(c.name LIKE ? OR a.code LIKE ?${digits.length >= 4 ? ' OR c.phone LIKE ?' : ''})`);
    params.push(`%${q}%`, `%${q.toUpperCase()}%`);
    if (digits.length >= 4) params.push(`%${digits}%`);
  }
  const base = `FROM appointments a JOIN clients c ON c.id = a.client_id JOIN professionals p ON p.id = a.professional_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  const per = Math.min(500, Number(req.query.per) || 50);
  const page = Math.max(1, Number(req.query.page) || 1);
  const total = get<{ n: number }>(`SELECT COUNT(*) n ${base}`, ...params)!.n;
  const order = req.query.order === 'desc' ? 'a.date DESC, a.start_min DESC' : 'a.date, a.start_min';
  const items = all(
    `SELECT a.id, a.code, a.date, a.start_min, a.end_min, a.status, a.payment_status, a.price_cents, a.service_name, a.source, a.notes,
            a.professional_id, p.name professional_name, c.id client_id, c.name client_name, c.phone client_phone
     ${base} ORDER BY ${order} LIMIT ? OFFSET ?`, ...params, per, (page - 1) * per,
  ).map((a) => ({ ...a, start: minToHHMM(a.start_min), end: minToHHMM(a.end_min) }));
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / per)) });
});

appointmentsRouter.get('/appointments/:id', requirePerm('appointments.view_all', 'appointments.view_own'), (req, res) => {
  const a = loadAppointment(req, Number(req.params.id));
  const events = all(
    `SELECT e.at, e.action, e.details, u.name user_name FROM appointment_events e LEFT JOIN users u ON u.id = e.user_id
     WHERE e.appointment_id = ? ORDER BY e.at`, a.id,
  );
  const income = originIncome('agendamento', a.id);
  res.json({ ...a, start: minToHHMM(a.start_min), end: minToHHMM(a.end_min), events, income: income ? { ...income, paid_cents: paidTotal(income.id) } : null });
});

appointmentsRouter.get('/availability', requirePerm('appointments.manage'), (req, res) => {
  const serviceId = Number(req.query.service);
  const date = String(req.query.date || '');
  const pro = req.query.professional ? Number(req.query.professional) : null;
  const exclude = req.query.exclude ? Number(req.query.exclude) : undefined;
  if (!serviceId || !date) throw badRequest('Informe serviço e data.');
  res.json(availability(serviceId, date, pro, { admin: true, excludeAppointmentId: exclude }));
});

const createSchema = z.object({
  client_id: z.number().int().optional(),
  client: z.object({ name: z.string().trim().min(2).max(80), phone: z.string().trim().min(8).max(25), email: z.string().trim().email().max(120).optional().or(z.literal('')) }).optional(),
  service_id: z.number().int(),
  professional_id: z.number().int(),
  date: dateStr,
  start_min: z.number().int().min(0).max(1439),
  source: z.enum(['presencial', 'telefone', 'online']).default('presencial'),
  status: z.enum(['aguardando', 'confirmado']).default('confirmado'),
  notes: z.string().max(500).optional().default(''),
  force: z.boolean().optional().default(false), // permite encaixe fora da grade de horários (nunca sobre outro atendimento)
});

appointmentsRouter.post('/appointments', requirePerm('appointments.manage'), (req, res) => {
  const body = parse(createSchema, req.body);
  const scope = scopeProfessional(req);
  if (scope !== null && scope !== body.professional_id) throw new HttpError(403, 'Você só pode agendar na sua própria agenda.');
  const id = tx(() => {
    const service = get('SELECT * FROM services WHERE id = ?', body.service_id);
    if (!service) throw notFound('Serviço não encontrado.');
    if (!get('SELECT 1 FROM professionals WHERE id = ? AND active = 1', body.professional_id)) throw badRequest('Profissional inválido ou inativo.');
    let clientId = body.client_id;
    if (!clientId) {
      if (!body.client) throw badRequest('Informe o cliente.');
      const phone = normalizePhone(body.client.phone);
      if (!isValidPhone(phone)) throw badRequest('Telefone inválido.');
      clientId = upsertClient(body.client.name, phone, body.client.email || null, false);
    }
    const end = body.start_min + service.duration_min;
    if (!body.force) {
      const { slots, reason } = slotsForProfessional(body.professional_id, body.date, service.duration_min, { admin: true });
      if (!slots.includes(body.start_min)) {
        const { ranges } = workingRanges(body.professional_id, body.date);
        const inside = ranges.some(([s, e]) => body.start_min >= s && end <= e);
        if (!inside) throw conflict(`Fora do expediente/bloqueado: ${reason ?? 'horário indisponível'}. Marque "encaixe" para forçar.`);
      }
    }
    const price = service.promo_price_cents != null && service.promo_price_cents < service.price_cents ? service.promo_price_cents : service.price_cents;
    const newId = run(
      `INSERT INTO appointments (code, client_id, service_id, professional_id, service_name, date, start_min, end_min, price_cents, status, source, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      randomCode(8), clientId, service.id, body.professional_id, service.name, body.date, body.start_min, end, price, body.status, body.source, body.notes,
    ).id;
    logAppt(newId, req, 'criado', { origem: body.source, encaixe: body.force });
    return newId;
  });
  audit(req, 'agendamento_criado', 'appointment', id);
  res.status(201).json({ id });
});

const statusSchema = z.object({
  status: z.enum(['aguardando', 'confirmado', 'cancelado', 'nao_compareceu']),
  reason: z.string().max(300).optional().default(''),
  refund_method_id: z.number().int().nullable().optional(),
});

appointmentsRouter.patch('/appointments/:id/status', requirePerm('appointments.manage'), (req, res) => {
  const body = parse(statusSchema, req.body);
  const a = loadAppointment(req, Number(req.params.id));
  if (a.status === body.status) return res.json({ ok: true });
  tx(() => {
    run('UPDATE appointments SET status = ?, cancel_reason = ?, updated_at = ? WHERE id = ?', body.status,
      body.status === 'cancelado' ? body.reason : a.cancel_reason, nowIso(), a.id);
    if (body.status === 'cancelado' || body.status === 'nao_compareceu') {
      const fin = cancelOriginIncome('agendamento', a.id, body.reason || body.status, req.user!.id, body.refund_method_id);
      if (fin.refunded > 0) run("UPDATE appointments SET payment_status = 'estornado' WHERE id = ?", a.id);
    }
    logAppt(a.id, req, `status:${body.status}`, { de: a.status, motivo: body.reason || undefined });
  });
  audit(req, body.status === 'cancelado' ? 'agendamento_cancelado' : 'agendamento_status', 'appointment', a.id, { de: a.status, para: body.status });
  res.json({ ok: true });
});

appointmentsRouter.post('/appointments/:id/reschedule', requirePerm('appointments.manage'), (req, res) => {
  const body = parse(z.object({ date: dateStr, start_min: z.number().int().min(0).max(1439), professional_id: z.number().int().optional(), force: z.boolean().optional() }), req.body);
  const a = loadAppointment(req, Number(req.params.id));
  if (['concluido', 'cancelado'].includes(a.status)) throw conflict('Atendimento concluído ou cancelado não pode ser reagendado.');
  const proId = body.professional_id ?? a.professional_id;
  const scope = scopeProfessional(req);
  if (scope !== null && scope !== proId) throw new HttpError(403, 'Você só pode reagendar na sua própria agenda.');
  const duration = a.end_min - a.start_min;
  tx(() => {
    if (!body.force) {
      const { slots } = slotsForProfessional(proId, body.date, duration, { admin: true, excludeAppointmentId: a.id });
      if (!slots.includes(body.start_min)) throw conflict('Horário indisponível para este profissional.');
    }
    run('UPDATE appointments SET date = ?, start_min = ?, end_min = ?, professional_id = ?, updated_at = ? WHERE id = ?',
      body.date, body.start_min, body.start_min + duration, proId, nowIso(), a.id);
    logAppt(a.id, req, 'reagendado', { de: `${a.date} ${minToHHMM(a.start_min)}`, para: `${body.date} ${minToHHMM(body.start_min)}` });
  });
  audit(req, 'agendamento_reagendado', 'appointment', a.id, { de: `${a.date} ${minToHHMM(a.start_min)}`, para: `${body.date} ${minToHHMM(body.start_min)}` });
  res.json({ ok: true });
});

const completeSchema = z.object({
  paid: z.boolean(),
  amount_cents: z.number().int().positive().optional(),
  payment_method_id: z.number().int().nullable().optional(),
  paid_at: dateStr.optional(),
});

/** Conclui o atendimento e gera a receita vinculada (recebida ou a receber), sem duplicar. */
appointmentsRouter.post('/appointments/:id/complete', requirePerm('appointments.manage'), (req, res) => {
  const body = parse(completeSchema, req.body);
  const a = loadAppointment(req, Number(req.params.id));
  if (a.status === 'cancelado') throw conflict('Atendimento cancelado.');
  const amount = body.amount_cents ?? a.price_cents;
  tx(() => {
    const svc = get('SELECT finance_category FROM services WHERE id = ?', a.service_id);
    if (amount !== a.price_cents) run('UPDATE appointments SET price_cents = ? WHERE id = ?', amount, a.id);
    run("UPDATE appointments SET status = 'concluido', updated_at = ? WHERE id = ?", nowIso(), a.id);
    const entryId = upsertOriginIncome('agendamento', a.id, {
      description: `${a.service_name} — ${a.client_name} (${a.code})`, categoryName: svc?.finance_category || 'Cortes',
      amount_cents: amount, competence_date: a.date,
    }, req.user!.id);
    if (body.paid) {
      const remaining = amount - paidTotal(entryId);
      if (remaining > 0) {
        addPayment(entryId, { amount_cents: remaining, payment_method_id: body.payment_method_id ?? null, paid_at: body.paid_at }, req.user!.id);
        run("INSERT INTO payments (appointment_id, provider, status, amount_cents, method) VALUES (?, 'manual', 'aprovado', ?, ?)", a.id, remaining,
          body.payment_method_id ? get('SELECT name FROM payment_methods WHERE id = ?', body.payment_method_id)?.name ?? null : null);
      }
      run("UPDATE appointments SET payment_status = 'pago' WHERE id = ?", a.id);
    }
    logAppt(a.id, req, 'concluido', { pago: body.paid, valor: amount });
  });
  audit(req, 'agendamento_concluido', 'appointment', a.id, { pago: body.paid, valor: amount });
  res.json({ ok: true });
});

// ───────── Horários e Funcionamento ─────────
appointmentsRouter.get('/schedule', requirePerm('schedule.manage', 'appointments.view_all', 'appointments.view_own'), (_req, res) => {
  const days = all('SELECT * FROM weekday_settings ORDER BY weekday');
  const ranges = all('SELECT weekday, start_min, end_min FROM business_hours ORDER BY weekday, start_min');
  res.json({
    days: days.map((d) => ({ ...d, ranges: ranges.filter((r) => r.weekday === d.weekday).map((r) => [r.start_min, r.end_min]) })),
    rules: bookingRules(),
    timezone: getSetting<any>('business', DEFAULT_SETTINGS.business).timezone,
    today: todayLocal(),
    blocks: all(
      `SELECT b.*, p.name professional_name FROM schedule_blocks b LEFT JOIN professionals p ON p.id = b.professional_id
       WHERE b.end_date >= ? ORDER BY b.start_date, b.start_min`, todayLocal(),
    ),
    pastBlocks: all(
      `SELECT b.*, p.name professional_name FROM schedule_blocks b LEFT JOIN professionals p ON p.id = b.professional_id
       WHERE b.end_date < ? ORDER BY b.start_date DESC LIMIT 30`, todayLocal(),
    ),
  });
});

const rangeSchema = z.tuple([z.number().int().min(0).max(1440), z.number().int().min(0).max(1440)]).refine(([s, e]) => e > s, 'intervalo inválido');
const daysSchema = z.object({
  days: z.array(z.object({
    weekday: z.number().int().min(0).max(6),
    is_open: z.boolean(),
    slot_step_min: z.number().int().min(5).max(240),
    buffer_min: z.number().int().min(0).max(120),
    default_duration_min: z.number().int().min(5).max(480),
    ranges: z.array(rangeSchema).max(6),
  })).length(7),
});

function assertNoOverlap(ranges: [number, number][]) {
  const s = [...ranges].sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < s.length; i++) if (s[i][0] < s[i - 1][1]) throw badRequest('Intervalos de atendimento sobrepostos no mesmo dia.');
}

appointmentsRouter.put('/schedule/days', requirePerm('schedule.manage'), (req, res) => {
  const { days } = parse(daysSchema, req.body);
  tx(() => {
    for (const d of days) {
      if (d.is_open && !d.ranges.length) throw badRequest('Dia aberto precisa de ao menos um intervalo de atendimento.');
      assertNoOverlap(d.ranges);
      run('UPDATE weekday_settings SET is_open = ?, slot_step_min = ?, buffer_min = ?, default_duration_min = ? WHERE weekday = ?',
        d.is_open ? 1 : 0, d.slot_step_min, d.buffer_min, d.default_duration_min, d.weekday);
      run('DELETE FROM business_hours WHERE weekday = ?', d.weekday);
      for (const [s, e] of d.ranges) run('INSERT INTO business_hours (weekday, start_min, end_min) VALUES (?, ?, ?)', d.weekday, s, e);
    }
  });
  audit(req, 'agenda_horarios_alterados', 'schedule', null, days.map((d) => ({ dia: d.weekday, aberto: d.is_open, intervalos: d.ranges.map(([s, e]) => `${minToHHMM(s)}-${minToHHMM(e)}`) })));
  res.json({ ok: true });
});

appointmentsRouter.put('/schedule/rules', requirePerm('schedule.manage'), (req, res) => {
  const body = parse(z.object({
    windowDays: z.number().int().min(1).max(30),
    minNoticeMin: z.number().int().min(0).max(7 * 24 * 60),
    suspended: z.boolean(),
    suspendedMessage: z.string().max(300),
    autoConfirm: z.boolean(),
  }), req.body);
  setSetting('booking', { ...bookingRules(), ...body });
  audit(req, body.suspended ? 'agenda_suspensa' : 'agenda_regras_alteradas', 'schedule', null, body);
  res.json({ ok: true });
});

const blockSchema = z.object({
  professional_id: z.number().int().nullable(),
  type: z.enum(['fechamento', 'feriado', 'ferias', 'folga', 'bloqueio']),
  start_date: dateStr,
  end_date: dateStr,
  start_min: z.number().int().min(0).max(1440).nullable(),
  end_min: z.number().int().min(0).max(1440).nullable(),
  reason: z.string().max(200).default(''),
});

appointmentsRouter.post('/schedule/blocks', requirePerm('schedule.manage'), (req, res) => {
  const b = parse(blockSchema, req.body);
  if (b.end_date < b.start_date) throw badRequest('A data final deve ser igual ou posterior à inicial.');
  if ((b.start_min == null) !== (b.end_min == null) || (b.start_min != null && b.end_min! <= b.start_min)) throw badRequest('Horário do bloqueio inválido.');
  const id = run(
    'INSERT INTO schedule_blocks (professional_id, type, start_date, end_date, start_min, end_min, reason, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    b.professional_id, b.type, b.start_date, b.end_date, b.start_min, b.end_min, b.reason, req.user!.id,
  ).id;
  // Atendimentos já marcados no período não são cancelados automaticamente: o painel os lista para decisão
  const affected = all(
    `SELECT a.id, a.code, a.date, a.start_min, c.name client_name FROM appointments a JOIN clients c ON c.id = a.client_id
     WHERE a.date BETWEEN ? AND ? AND a.status IN ('aguardando','confirmado') ${b.professional_id ? 'AND a.professional_id = ?' : ''}
       ${b.start_min != null ? 'AND a.start_min < ? AND a.end_min > ?' : ''}`,
    ...([b.start_date, b.end_date, ...(b.professional_id ? [b.professional_id] : []), ...(b.start_min != null ? [b.end_min!, b.start_min] : [])] as any[]),
  );
  audit(req, 'agenda_bloqueio_criado', 'schedule_block', id, b);
  res.status(201).json({ id, affected });
});

appointmentsRouter.delete('/schedule/blocks/:id', requirePerm('schedule.manage'), (req, res) => {
  const b = get('SELECT * FROM schedule_blocks WHERE id = ?', Number(req.params.id));
  if (!b) throw notFound();
  run('DELETE FROM schedule_blocks WHERE id = ?', b.id);
  audit(req, 'agenda_reaberta', 'schedule_block', b.id, b);
  res.json({ ok: true });
});
