import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { all, get, getSetting, nowIso, run, setSetting, tx } from '../../db/index.ts';
import { audit } from '../../lib/audit.ts';
import { requirePerm } from '../../lib/auth.ts';
import { DEFAULT_SETTINGS } from '../../lib/content-defaults.ts';
import { addPayment, categoryId, logEntry, paidTotal, refreshStatus } from '../../lib/finance.ts';
import { badRequest, cents, conflict, csv, centsToBRL, dateStr, notFound, parse, urlOrEmpty } from '../../lib/http.ts';
import { addDays, diffDays, monthRange, todayLocal } from '../../lib/time.ts';

export const financeRouter = Router();
const view = requirePerm('finance.view');
const manage = requirePerm('finance.manage');

function period(req: Request) {
  const today = todayLocal();
  const m = monthRange(today);
  const from = typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from) ? req.query.from : m.from;
  const to = typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to) ? req.query.to : m.to;
  if (to < from) throw badRequest('Período inválido.');
  return { from, to, today };
}

// ───────── Cadastros auxiliares ─────────
financeRouter.get('/finance/meta', requirePerm('finance.view', 'orders.manage', 'appointments.manage', 'stock.manage'), (_req, res) => {
  res.json({
    categories: all('SELECT * FROM finance_categories ORDER BY type, name'),
    methods: all('SELECT * FROM payment_methods ORDER BY sort_order, name'),
    openingBalanceCents: getSetting('finance', DEFAULT_SETTINGS.finance).openingBalanceCents,
  });
});

financeRouter.post('/finance/categories', manage, (req, res) => {
  const b = parse(z.object({ type: z.enum(['receita', 'despesa']), name: z.string().trim().min(2).max(60) }), req.body);
  const id = run('INSERT INTO finance_categories (type, name) VALUES (?, ?)', b.type, b.name).id;
  audit(req, 'financeiro_categoria_criada', 'finance_category', id, b);
  res.status(201).json({ id });
});

financeRouter.put('/finance/categories/:id', manage, (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(2).max(60), active: z.boolean() }), req.body);
  if (!run('UPDATE finance_categories SET name = ?, active = ? WHERE id = ?', b.name, b.active ? 1 : 0, Number(req.params.id)).changes) throw notFound();
  audit(req, 'financeiro_categoria_editada', 'finance_category', String(req.params.id), b);
  res.json({ ok: true });
});

const methodSchema = z.object({
  name: z.string().trim().min(2).max(40),
  fee_pct: z.number().min(0).max(30),
  fee_fixed_cents: z.number().int().min(0).max(10000),
  active: z.boolean(),
});

financeRouter.post('/finance/payment-methods', manage, (req, res) => {
  const b = parse(methodSchema, req.body);
  const id = run('INSERT INTO payment_methods (name, fee_pct, fee_fixed_cents, active, sort_order) VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order),0)+1 FROM payment_methods))',
    b.name, b.fee_pct, b.fee_fixed_cents, b.active ? 1 : 0).id;
  audit(req, 'forma_pagamento_criada', 'payment_method', id, b);
  res.status(201).json({ id });
});

financeRouter.put('/finance/payment-methods/:id', manage, (req, res) => {
  const b = parse(methodSchema, req.body);
  if (!run('UPDATE payment_methods SET name = ?, fee_pct = ?, fee_fixed_cents = ?, active = ? WHERE id = ?', b.name, b.fee_pct, b.fee_fixed_cents, b.active ? 1 : 0, Number(req.params.id)).changes) throw notFound();
  audit(req, 'forma_pagamento_editada', 'payment_method', String(req.params.id), b);
  res.json({ ok: true });
});

financeRouter.put('/finance/opening-balance', manage, (req, res) => {
  const { openingBalanceCents } = parse(z.object({ openingBalanceCents: z.number().int() }), req.body);
  setSetting('finance', { ...getSetting('finance', DEFAULT_SETTINGS.finance), openingBalanceCents });
  audit(req, 'financeiro_saldo_inicial', 'settings', 'finance', { openingBalanceCents });
  res.json({ ok: true });
});

// ───────── Lançamentos (receitas, despesas, contas a pagar/receber) ─────────
const entrySelect = `
  SELECT e.*, c.name category_name, m.name method_name,
    COALESCE((SELECT SUM(amount_cents) FROM finance_payments WHERE entry_id = e.id), 0) paid_cents,
    COALESCE((SELECT SUM(fee_cents) FROM finance_payments WHERE entry_id = e.id), 0) fee_cents,
    (SELECT MAX(paid_at) FROM finance_payments WHERE entry_id = e.id) last_paid_at
  FROM finance_entries e LEFT JOIN finance_categories c ON c.id = e.category_id LEFT JOIN payment_methods m ON m.id = e.payment_method_id`;

financeRouter.get('/finance/entries', view, (req, res) => {
  const where: string[] = [];
  const params: any[] = [];
  const today = todayLocal();
  if (req.query.type) { where.push('e.type = ?'); params.push(String(req.query.type)); }
  if (req.query.status === 'aberto') where.push("e.status IN ('pendente','parcial')");
  else if (req.query.status === 'atrasado') { where.push("e.status IN ('pendente','parcial') AND e.due_date < ?"); params.push(today); }
  else if (req.query.status === 'vence7') { where.push("e.status IN ('pendente','parcial') AND e.due_date BETWEEN ? AND ?"); params.push(today, addDays(today, 7)); }
  else if (req.query.status) { where.push('e.status = ?'); params.push(String(req.query.status)); }
  if (req.query.category_id) { where.push('e.category_id = ?'); params.push(Number(req.query.category_id)); }
  if (req.query.origin_type) { where.push('e.origin_type = ?'); params.push(String(req.query.origin_type)); }
  const field = req.query.date_field === 'due' ? 'e.due_date' : 'e.competence_date';
  if (req.query.from) { where.push(`${field} >= ?`); params.push(String(req.query.from)); }
  if (req.query.to) { where.push(`${field} <= ?`); params.push(String(req.query.to)); }
  if (req.query.q) { where.push('(e.description LIKE ? OR e.supplier LIKE ? OR e.notes LIKE ?)'); params.push(...Array(3).fill(`%${req.query.q}%`)); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const per = 30;
  const page = Math.max(1, Number(req.query.page) || 1);
  const total = get<{ n: number }>(`SELECT COUNT(*) n FROM finance_entries e ${w}`, ...params)!.n;
  const sums = get(`SELECT COALESCE(SUM(CASE WHEN e.status NOT IN ('cancelado','estornado') THEN e.amount_cents END),0) amount,
      COALESCE(SUM((SELECT SUM(amount_cents) FROM finance_payments WHERE entry_id = e.id)),0) paid FROM finance_entries e ${w}`, ...params);
  const order = req.query.date_field === 'due' ? 'e.due_date, e.id' : 'e.competence_date DESC, e.id DESC';
  const items = all(`${entrySelect} ${w} ORDER BY ${order} LIMIT ? OFFSET ?`, ...params, per, (page - 1) * per)
    .map((e) => ({ ...e, overdue: ['pendente', 'parcial'].includes(e.status) && e.due_date < today }));
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / per)), sums });
});

financeRouter.get('/finance/entries/:id', view, (req, res) => {
  const e = get(`${entrySelect} WHERE e.id = ?`, Number(req.params.id));
  if (!e) throw notFound();
  res.json({
    ...e,
    payments: all('SELECT p.*, m.name method_name, u.name user_name FROM finance_payments p LEFT JOIN payment_methods m ON m.id = p.payment_method_id LEFT JOIN users u ON u.id = p.created_by WHERE p.entry_id = ? ORDER BY p.paid_at, p.id', e.id),
    events: all('SELECT ev.*, u.name user_name FROM finance_entry_events ev LEFT JOIN users u ON u.id = ev.user_id WHERE ev.entry_id = ? ORDER BY ev.id', e.id),
    group: e.group_id ? all('SELECT id, due_date, amount_cents, status, installment_no, installment_total FROM finance_entries WHERE group_id = ? ORDER BY due_date', e.group_id) : [],
    reversal: e.reversal_of_id ? get('SELECT id, description FROM finance_entries WHERE id = ?', e.reversal_of_id) : get('SELECT id, description FROM finance_entries WHERE reversal_of_id = ?', e.id) ?? null,
  });
});

const entrySchema = z.object({
  type: z.enum(['receita', 'despesa']),
  description: z.string().trim().min(2).max(200),
  category_id: z.number().int(),
  amount_cents: cents.refine((v) => v > 0, 'valor deve ser maior que zero'),
  competence_date: dateStr,
  due_date: dateStr,
  payment_method_id: z.number().int().nullable().optional(),
  supplier: z.string().max(100).default(''),
  notes: z.string().max(1000).default(''),
  attachment_url: urlOrEmpty.nullable().optional(),
  recurrence: z.enum(['nenhuma', 'mensal']).default('nenhuma'),
  repeat: z.number().int().min(1).max(36).default(1),       // nº de meses para recorrência
  installments: z.number().int().min(1).max(48).default(1), // parcelamento
  paid_now: z.boolean().default(false),
  paid_at: dateStr.optional(),
});

const addMonths = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return t.toISOString().slice(0, 10);
};

financeRouter.post('/finance/entries', manage, (req, res) => {
  const b = parse(entrySchema, req.body);
  const cat = get('SELECT type FROM finance_categories WHERE id = ?', b.category_id);
  if (!cat || cat.type !== b.type) throw badRequest('Categoria incompatível com o tipo do lançamento.');
  if (b.installments > 1 && b.recurrence === 'mensal') throw badRequest('Escolha parcelamento OU recorrência, não ambos.');
  const ids = tx(() => {
    const n = b.installments > 1 ? b.installments : b.recurrence === 'mensal' ? b.repeat : 1;
    const group = n > 1 ? crypto.randomUUID() : null;
    const base = Math.floor(b.amount_cents / (b.installments > 1 ? n : 1));
    const created: number[] = [];
    for (let i = 0; i < n; i++) {
      const amount = b.installments > 1 ? (i === n - 1 ? b.amount_cents - base * (n - 1) : base) : b.amount_cents;
      const desc = b.installments > 1 ? `${b.description} (${i + 1}/${n})` : b.description;
      const id = run(
        `INSERT INTO finance_entries (type, description, category_id, amount_cents, competence_date, due_date, payment_method_id, supplier, notes,
           attachment_url, recurrence, group_id, installment_no, installment_total, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        b.type, desc, b.category_id, amount, b.recurrence === 'mensal' ? addMonths(b.competence_date, i) : b.competence_date, addMonths(b.due_date, i),
        b.payment_method_id ?? null, b.supplier, b.notes, b.attachment_url || null, b.recurrence, group, n > 1 ? i + 1 : null, n > 1 ? n : null, req.user!.id,
      ).id;
      logEntry(id, 'criado', req.user!.id, { valor: amount });
      created.push(id);
    }
    if (b.paid_now) addPayment(created[0], { amount_cents: get('SELECT amount_cents FROM finance_entries WHERE id = ?', created[0])!.amount_cents, paid_at: b.paid_at, payment_method_id: b.payment_method_id ?? null }, req.user!.id);
    return created;
  });
  audit(req, 'financeiro_lancamento_criado', 'finance_entry', ids.join(','), { tipo: b.type, valor: b.amount_cents, descricao: b.description });
  res.status(201).json({ ids });
});

financeRouter.put('/finance/entries/:id', manage, (req, res) => {
  const id = Number(req.params.id);
  const e = get('SELECT * FROM finance_entries WHERE id = ?', id);
  if (!e) throw notFound();
  if (['cancelado', 'estornado'].includes(e.status)) throw conflict('Lançamento cancelado/estornado não pode ser editado.');
  const b = parse(entrySchema.pick({ description: true, category_id: true, amount_cents: true, competence_date: true, due_date: true, payment_method_id: true, supplier: true, notes: true, attachment_url: true }), req.body);
  if (e.origin_type !== 'manual' && b.amount_cents !== e.amount_cents) throw conflict('O valor de lançamentos automáticos é definido pelo atendimento/pedido de origem.');
  const paid = paidTotal(id);
  if (b.amount_cents < paid) throw badRequest('O valor não pode ser menor que o total já pago.');
  tx(() => {
    run(`UPDATE finance_entries SET description=?, category_id=?, amount_cents=?, competence_date=?, due_date=?, payment_method_id=?, supplier=?, notes=?,
         attachment_url=?, updated_at=? WHERE id = ?`,
      b.description, b.category_id, b.amount_cents, b.competence_date, b.due_date, b.payment_method_id ?? null, b.supplier, b.notes, b.attachment_url || null, nowIso(), id);
    refreshStatus(id);
    const changes: Record<string, unknown> = {};
    for (const k of ['description', 'amount_cents', 'due_date', 'competence_date', 'category_id'] as const) if (e[k] !== (b as any)[k]) changes[k] = { de: e[k], para: (b as any)[k] };
    logEntry(id, 'editado', req.user!.id, changes);
  });
  audit(req, 'financeiro_lancamento_editado', 'finance_entry', id);
  res.json({ ok: true });
});

financeRouter.post('/finance/entries/:id/payments', manage, (req, res) => {
  const b = parse(z.object({
    amount_cents: cents.refine((v) => v > 0), paid_at: dateStr, payment_method_id: z.number().int().nullable().optional(),
    fee_cents: z.number().int().min(0).nullable().optional(), notes: z.string().max(300).default(''),
  }), req.body);
  const id = Number(req.params.id);
  const pid = addPayment(id, b, req.user!.id);
  audit(req, 'financeiro_pagamento_registrado', 'finance_entry', id, { valor: b.amount_cents, data: b.paid_at });
  res.status(201).json({ id: pid });
});

financeRouter.delete('/finance/payments/:id', manage, (req, res) => {
  const p = get('SELECT * FROM finance_payments WHERE id = ?', Number(req.params.id));
  if (!p) throw notFound();
  const e = get('SELECT status, origin_type FROM finance_entries WHERE id = ?', p.entry_id)!;
  if (e.status === 'estornado') throw conflict('Lançamento estornado: o histórico de pagamentos é preservado.');
  tx(() => {
    run('DELETE FROM finance_payments WHERE id = ?', p.id);
    refreshStatus(p.entry_id);
    logEntry(p.entry_id, 'pagamento_removido', req.user!.id, { valor: p.amount_cents, data: p.paid_at, motivo: String(req.query.reason || '') });
  });
  audit(req, 'financeiro_pagamento_removido', 'finance_entry', p.entry_id, { valor: p.amount_cents, data: p.paid_at });
  res.json({ ok: true });
});

/** Cancela um lançamento manual. Se já houver pagamento, gera estorno vinculado (sem apagar o original). */
financeRouter.post('/finance/entries/:id/cancel', manage, (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().trim().min(3, 'informe o motivo').max(300) }), req.body);
  const id = Number(req.params.id);
  const e = get('SELECT * FROM finance_entries WHERE id = ?', id);
  if (!e) throw notFound();
  if (e.origin_type === 'agendamento' || e.origin_type === 'pedido') throw conflict('Cancele pelo atendimento/pedido de origem para manter tudo consistente.');
  if (['cancelado', 'estornado'].includes(e.status)) throw conflict('Lançamento já cancelado/estornado.');
  tx(() => {
    const paid = paidTotal(id);
    if (paid > 0) {
      run("UPDATE finance_entries SET status = 'estornado', updated_at = ? WHERE id = ?", nowIso(), id);
      const revType = e.type === 'receita' ? 'despesa' : 'receita';
      const today = todayLocal();
      const rid = run(
        `INSERT INTO finance_entries (type, description, category_id, amount_cents, competence_date, due_date, origin_type, origin_id, reversal_of_id, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 'estorno', ?, ?, ?, ?)`,
        revType, `Estorno — ${e.description}`, categoryId(revType, revType === 'despesa' ? 'Estornos e reembolsos' : 'Outras receitas'), paid, today, today, id, id, reason, req.user!.id,
      ).id;
      run('INSERT INTO finance_payments (entry_id, amount_cents, paid_at, notes, created_by) VALUES (?, ?, ?, ?, ?)', rid, paid, today, 'Estorno', req.user!.id);
      refreshStatus(rid);
      logEntry(id, 'estornado', req.user!.id, { motivo: reason, estorno_id: rid });
    } else {
      run("UPDATE finance_entries SET status = 'cancelado', updated_at = ? WHERE id = ?", nowIso(), id);
      logEntry(id, 'cancelado', req.user!.id, { motivo: reason });
    }
  });
  audit(req, 'financeiro_lancamento_cancelado', 'finance_entry', id, { motivo: reason });
  res.json({ ok: true });
});

// ───────── Visão geral, fluxo de caixa ─────────
/** Entradas e saídas REALIZADAS (com base nos pagamentos efetivos) num intervalo de datas. */
export function realized(from: string, to: string): { income_gross: number; income_fees: number; expense: number; income_net: number; result: number } {
  const r = get<{ income_gross: number; income_fees: number; expense: number }>(
    `SELECT
       COALESCE(SUM(CASE WHEN e.type = 'receita' THEN p.amount_cents END), 0) income_gross,
       COALESCE(SUM(CASE WHEN e.type = 'receita' THEN p.fee_cents END), 0) income_fees,
       COALESCE(SUM(CASE WHEN e.type = 'despesa' THEN p.amount_cents END), 0) expense
     FROM finance_payments p JOIN finance_entries e ON e.id = p.entry_id WHERE p.paid_at BETWEEN ? AND ?`, from, to,
  )!;
  return { ...r, income_net: r.income_gross - r.income_fees, result: r.income_gross - r.income_fees - r.expense };
}

export function balanceUntil(date: string) {
  const opening = getSetting('finance', DEFAULT_SETTINGS.finance).openingBalanceCents;
  const r = realized('0000-01-01', date);
  return opening + r.result;
}

financeRouter.get('/finance/overview', view, (req, res) => {
  const { from, to, today } = period(req);
  const real = realized(from, to);
  const billed = get(
    `SELECT COALESCE(SUM(CASE WHEN origin_type = 'agendamento' THEN amount_cents END),0) services,
            COALESCE(SUM(CASE WHEN origin_type = 'pedido' THEN amount_cents END),0) sales,
            COALESCE(SUM(amount_cents),0) total
     FROM finance_entries WHERE type = 'receita' AND origin_type <> 'estorno' AND status NOT IN ('cancelado','estornado') AND competence_date BETWEEN ? AND ?`, from, to,
  )!;
  const open = (type: string, extra = '', ...p: any[]) => get(
    `SELECT COALESCE(SUM(e.amount_cents - COALESCE((SELECT SUM(amount_cents) FROM finance_payments WHERE entry_id = e.id),0)),0) v, COUNT(*) n
     FROM finance_entries e WHERE e.type = ? AND e.status IN ('pendente','parcial') ${extra}`, type, ...p,
  )!;
  const months: any[] = [];
  for (let i = 11; i >= 0; i--) {
    const [y, m] = today.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 10);
    const mr = monthRange(d);
    const r = realized(mr.from, mr.to);
    const b = get("SELECT COALESCE(SUM(amount_cents),0) v FROM finance_entries WHERE type='receita' AND origin_type <> 'estorno' AND status NOT IN ('cancelado','estornado') AND competence_date BETWEEN ? AND ?", mr.from, mr.to)!.v;
    months.push({ month: d.slice(0, 7), income: r.income_net, expense: r.expense, result: r.result, billed: b });
  }
  const forecastAppointments = get(
    "SELECT COALESCE(SUM(price_cents),0) v, COUNT(*) n FROM appointments WHERE status IN ('aguardando','confirmado') AND date BETWEEN ? AND ?", from > today ? from : today, to,
  )!;
  res.json({
    from, to,
    balance_cents: balanceUntil(today),
    realized: real,
    billed,
    receivable: open('receita'),
    payable: open('despesa'),
    overdue_receivable: open('receita', 'AND e.due_date < ?', today),
    overdue_payable: open('despesa', 'AND e.due_date < ?', today),
    pending_in_period: {
      receivable: open('receita', 'AND e.due_date BETWEEN ? AND ?', from, to),
      payable: open('despesa', 'AND e.due_date BETWEEN ? AND ?', from, to),
    },
    forecast_appointments: forecastAppointments,
    months,
    alerts: all(`${entrySelect} WHERE e.status IN ('pendente','parcial') AND e.due_date <= ? ORDER BY e.due_date LIMIT 15`, addDays(today, 7))
      .map((e) => ({ ...e, overdue: e.due_date < today })),
  });
});

function cashflow(from: string, to: string, group: 'day' | 'month') {
  const opening = balanceUntil(addDays(from, -1));
  const key = group === 'month' ? 'substr(p.paid_at,1,7)' : 'p.paid_at';
  const rows = all(
    `SELECT ${key} bucket,
       COALESCE(SUM(CASE WHEN e.type='receita' THEN p.amount_cents - p.fee_cents END),0) inflow,
       COALESCE(SUM(CASE WHEN e.type='despesa' THEN p.amount_cents END),0) outflow
     FROM finance_payments p JOIN finance_entries e ON e.id = p.entry_id WHERE p.paid_at BETWEEN ? AND ? GROUP BY bucket ORDER BY bucket`, from, to,
  );
  let bal = opening;
  const series = rows.map((r) => ({ ...r, net: r.inflow - r.outflow, balance: (bal += r.inflow - r.outflow) }));
  const inflow = rows.reduce((a, r) => a + r.inflow, 0);
  const outflow = rows.reduce((a, r) => a + r.outflow, 0);
  return { opening, inflow, outflow, closing: opening + inflow - outflow, series };
}

financeRouter.get('/finance/cashflow', view, (req, res) => {
  const { from, to, today } = period(req);
  const group = req.query.group === 'month' ? 'month' : 'day';
  const current = cashflow(from, to, group);
  const len = diffDays(from, to);
  const prevTo = addDays(from, -1);
  const prev = cashflow(addDays(prevTo, -len), prevTo, group);
  // Projeções: somente valores em aberto com vencimento futuro — nunca misturadas ao realizado
  const projStart = from > today ? from : today;
  const projection = all(
    `SELECT e.due_date date, e.type, e.description,
       e.amount_cents - COALESCE((SELECT SUM(amount_cents) FROM finance_payments WHERE entry_id = e.id),0) open_cents
     FROM finance_entries e WHERE e.status IN ('pendente','parcial') AND e.due_date BETWEEN ? AND ? ORDER BY e.due_date`, projStart, addDays(to, 0),
  );
  const projIn = projection.filter((p) => p.type === 'receita').reduce((a, p) => a + p.open_cents, 0);
  const projOut = projection.filter((p) => p.type === 'despesa').reduce((a, p) => a + p.open_cents, 0);
  const appts = get("SELECT COALESCE(SUM(price_cents),0) v, COUNT(*) n FROM appointments WHERE status IN ('aguardando','confirmado') AND date BETWEEN ? AND ?", projStart, to)!;
  res.json({
    from, to, group, ...current,
    previous: { from: addDays(prevTo, -len), to: prevTo, inflow: prev.inflow, outflow: prev.outflow, closing: prev.closing, opening: prev.opening },
    projection: { inflow: projIn, outflow: projOut, appointments_cents: appts.v, appointments_count: appts.n, projected_closing: current.closing + projIn - projOut, items: projection.slice(0, 100) },
  });
});

// ───────── Relatórios ─────────
type Col = { key: string; label: string; money?: boolean };
const reports: Record<string, { title: string; perm: 'finance.view' | 'reports.view'; build: (from: string, to: string) => { columns: Col[]; rows: any[] } }> = {
  receitas: {
    title: 'Receita por período', perm: 'reports.view',
    build: (from, to) => {
      const rows = all(
        `WITH d AS (
           SELECT p.paid_at AS day, SUM(p.amount_cents) received, SUM(p.fee_cents) fees, 0 billed FROM finance_payments p JOIN finance_entries e ON e.id = p.entry_id
           WHERE e.type='receita' AND p.paid_at BETWEEN ? AND ? GROUP BY p.paid_at
           UNION ALL
           SELECT competence_date, 0, 0, SUM(amount_cents) FROM finance_entries WHERE type='receita' AND origin_type <> 'estorno' AND status NOT IN ('cancelado','estornado')
           AND competence_date BETWEEN ? AND ? GROUP BY competence_date)
         SELECT day, SUM(billed) billed, SUM(received) received, SUM(fees) fees, SUM(received) - SUM(fees) net FROM d GROUP BY day ORDER BY day`, from, to, from, to,
      );
      return { columns: [{ key: 'day', label: 'Data' }, { key: 'billed', label: 'Faturado', money: true }, { key: 'received', label: 'Recebido (bruto)', money: true }, { key: 'fees', label: 'Taxas', money: true }, { key: 'net', label: 'Recebido (líquido)', money: true }], rows };
    },
  },
  despesas: {
    title: 'Despesas por categoria', perm: 'reports.view',
    build: (from, to) => ({
      columns: [{ key: 'category', label: 'Categoria' }, { key: 'competencia', label: 'Competência', money: true }, { key: 'pago', label: 'Pago no período', money: true }, { key: 'em_aberto', label: 'Em aberto', money: true }],
      rows: all(
        `SELECT * FROM (SELECT COALESCE(c.name,'Sem categoria') category,
           COALESCE(SUM(CASE WHEN e.competence_date BETWEEN ? AND ? AND e.status NOT IN ('cancelado','estornado') THEN e.amount_cents END),0) competencia,
           COALESCE(SUM((SELECT SUM(amount_cents) FROM finance_payments p WHERE p.entry_id = e.id AND p.paid_at BETWEEN ? AND ?)),0) pago,
           COALESCE(SUM(CASE WHEN e.status IN ('pendente','parcial') AND e.due_date BETWEEN ? AND ? THEN e.amount_cents - COALESCE((SELECT SUM(amount_cents) FROM finance_payments p WHERE p.entry_id = e.id),0) END),0) em_aberto
         FROM finance_entries e LEFT JOIN finance_categories c ON c.id = e.category_id WHERE e.type = 'despesa'
         GROUP BY category) t WHERE competencia + pago + em_aberto > 0 ORDER BY pago DESC`, from, to, from, to, from, to,
      ),
    }),
  },
  resultado: {
    title: 'Resultado operacional estimado', perm: 'finance.view',
    build: (from, to) => {
      const r = realized(from, to);
      const comp = get(`SELECT COALESCE(SUM(CASE WHEN type='receita' AND origin_type <> 'estorno' THEN amount_cents END),0) inc, COALESCE(SUM(CASE WHEN type='despesa' THEN amount_cents END),0) exp
                        FROM finance_entries WHERE status NOT IN ('cancelado','estornado') AND competence_date BETWEEN ? AND ?`, from, to)!;
      const cogs = get(`SELECT COALESCE(SUM(oi.unit_cost_cents * oi.qty),0) v FROM order_items oi JOIN orders o ON o.id = oi.order_id
                        WHERE o.payment_status = 'aprovado' AND substr(o.created_at,1,10) BETWEEN ? AND ?`, from, to)!.v;
      return {
        columns: [{ key: 'item', label: 'Indicador' }, { key: 'value', label: 'Valor', money: true }],
        rows: [
          { item: 'Receitas faturadas (competência)', value: comp.inc },
          { item: 'Despesas (competência)', value: comp.exp },
          { item: 'Custo das mercadorias vendidas', value: cogs },
          { item: 'Resultado por competência (estimado)', value: comp.inc - comp.exp },
          { item: 'Recebido líquido no período (caixa)', value: r.income_net },
          { item: 'Pago no período (caixa)', value: r.expense },
          { item: 'Resultado de caixa', value: r.result },
        ],
      };
    },
  },
  vendas_produto: {
    title: 'Vendas por produto', perm: 'reports.view',
    build: (from, to) => ({
      columns: [{ key: 'store', label: 'Loja' }, { key: 'name', label: 'Produto' }, { key: 'qty', label: 'Quantidade' }, { key: 'revenue', label: 'Receita', money: true }, { key: 'cost', label: 'Custo', money: true }, { key: 'margin', label: 'Margem', money: true }],
      rows: all(
        `SELECT CASE oi.store WHEN 'barber' THEN 'Barber Shop' ELSE 'Shop' END store, oi.name || COALESCE(' — ' || oi.variant_name, '') name, SUM(oi.qty) qty,
           SUM(oi.unit_price_cents * oi.qty) revenue, SUM(oi.unit_cost_cents * oi.qty) cost, SUM((oi.unit_price_cents - oi.unit_cost_cents) * oi.qty) margin
         FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.payment_status = 'aprovado' AND substr(o.created_at,1,10) BETWEEN ? AND ?
         GROUP BY oi.store, oi.name, oi.variant_name ORDER BY revenue DESC`, from, to,
      ),
    }),
  },
  vendas_categoria: {
    title: 'Vendas por categoria', perm: 'reports.view',
    build: (from, to) => ({
      columns: [{ key: 'store', label: 'Loja' }, { key: 'category', label: 'Categoria' }, { key: 'qty', label: 'Itens' }, { key: 'revenue', label: 'Receita', money: true }],
      rows: all(
        `SELECT CASE oi.store WHEN 'barber' THEN 'Barber Shop' ELSE 'Shop' END store, COALESCE(oi.category_name,'Sem categoria') category, SUM(oi.qty) qty, SUM(oi.unit_price_cents * oi.qty) revenue
         FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.payment_status = 'aprovado' AND substr(o.created_at,1,10) BETWEEN ? AND ?
         GROUP BY oi.store, category ORDER BY revenue DESC`, from, to,
      ),
    }),
  },
  servicos: {
    title: 'Serviços mais vendidos', perm: 'reports.view',
    build: (from, to) => ({
      columns: [{ key: 'service', label: 'Serviço' }, { key: 'done', label: 'Concluídos' }, { key: 'scheduled', label: 'Agendados' }, { key: 'cancelled', label: 'Cancelados/ausentes' }, { key: 'revenue', label: 'Receita (concluídos)', money: true }],
      rows: all(
        `SELECT service_name service, COUNT(*) FILTER (WHERE status='concluido') done, COUNT(*) FILTER (WHERE status IN ('aguardando','confirmado')) scheduled, COUNT(*) FILTER (WHERE status IN ('cancelado','nao_compareceu')) cancelled,
           SUM(CASE WHEN status='concluido' THEN price_cents ELSE 0 END) revenue
         FROM appointments WHERE date BETWEEN ? AND ? GROUP BY service_name ORDER BY done DESC, scheduled DESC`, from, to,
      ),
    }),
  },
  comissoes: {
    title: 'Comissões por profissional', perm: 'finance.view',
    build: (from, to) => ({
      columns: [{ key: 'professional', label: 'Profissional' }, { key: 'done', label: 'Atendimentos' }, { key: 'revenue', label: 'Receita', money: true }, { key: 'pct', label: 'Comissão %' }, { key: 'commission', label: 'Comissão', money: true }],
      rows: all(
        `SELECT p.name professional, COUNT(a.id) done, COALESCE(SUM(a.price_cents),0) revenue, p.commission_pct pct,
           CAST(ROUND(COALESCE(SUM(a.price_cents),0) * p.commission_pct / 100.0) AS INTEGER) commission
         FROM professionals p LEFT JOIN appointments a ON a.professional_id = p.id AND a.status = 'concluido' AND a.date BETWEEN ? AND ?
         GROUP BY p.id ORDER BY revenue DESC`, from, to,
      ),
    }),
  },
  atrasadas: {
    title: 'Contas atrasadas', perm: 'finance.view',
    build: () => {
      const today = todayLocal();
      return {
        columns: [{ key: 'type', label: 'Tipo' }, { key: 'description', label: 'Descrição' }, { key: 'supplier', label: 'Fornecedor' }, { key: 'due_date', label: 'Vencimento' }, { key: 'days', label: 'Dias de atraso' }, { key: 'open', label: 'Em aberto', money: true }],
        rows: all(
          `SELECT CASE e.type WHEN 'receita' THEN 'A receber' ELSE 'A pagar' END type, e.description, e.supplier, e.due_date,
             (?::date - e.due_date::date) days,
             e.amount_cents - COALESCE((SELECT SUM(amount_cents) FROM finance_payments WHERE entry_id = e.id),0) open
           FROM finance_entries e WHERE e.status IN ('pendente','parcial') AND e.due_date < ? ORDER BY e.due_date`, today, today,
        ),
      };
    },
  },
  estoque: {
    title: 'Estoque e custo de mercadorias', perm: 'reports.view',
    build: () => ({
      columns: [{ key: 'store', label: 'Loja' }, { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Produto' }, { key: 'stock', label: 'Estoque' }, { key: 'cost', label: 'Custo unit.', money: true }, { key: 'stock_cost', label: 'Custo em estoque', money: true }, { key: 'price', label: 'Preço', money: true }, { key: 'stock_value', label: 'Valor de venda', money: true }],
      rows: all(
        `SELECT CASE store WHEN 'barber' THEN 'Barber Shop' ELSE 'Shop' END store, sku, name, stock, cost_cents cost, stock * cost_cents stock_cost,
           COALESCE(promo_price_cents, price_cents) price, stock * COALESCE(promo_price_cents, price_cents) stock_value
         FROM products ORDER BY store, name`,
      ),
    }),
  },
};

financeRouter.get('/reports', requirePerm('reports.view', 'finance.view'), (req, res) => {
  res.json(Object.entries(reports).filter(([, r]) => req.user!.permissions.has(r.perm)).map(([key, r]) => ({ key, title: r.title })));
});

financeRouter.get('/reports/:key', requirePerm('reports.view', 'finance.view'), (req, res) => {
  const r = reports[String(req.params.key)];
  if (!r) throw notFound('Relatório não encontrado.');
  if (!req.user!.permissions.has(r.perm)) throw badRequest('Sem permissão para este relatório.');
  const { from, to } = period(req);
  const data = r.build(from, to);
  const totals: Record<string, number> = {};
  for (const c of data.columns) if (c.money || ['qty', 'done', 'scheduled', 'cancelled'].includes(c.key)) totals[c.key] = data.rows.reduce((a, x) => a + (Number(x[c.key]) || 0), 0);
  if (req.query.format === 'csv') {
    const rows = data.rows.map((x) => Object.fromEntries(data.columns.map((c) => [c.key, c.money ? centsToBRL(Number(x[c.key]) || 0) : x[c.key]])));
    audit(req, 'relatorio_exportado', 'report', String(req.params.key), { from, to });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${String(req.params.key)}_${from}_${to}.csv"`);
    return res.send(csv(rows, data.columns));
  }
  res.json({ key: String(req.params.key), title: r.title, from, to, ...data, totals });
});
