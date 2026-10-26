import { get, nowIso, run, tx } from '../db/index.ts';
import { badRequest, notFound } from './http.ts';
import { todayLocal } from './time.ts';

export type OriginType = 'agendamento' | 'pedido';

export function categoryId(type: 'receita' | 'despesa', name: string): number {
  const row = get<{ id: number }>('SELECT id FROM finance_categories WHERE type = ? AND name = ?', type, name);
  if (row) return row.id;
  return run('INSERT INTO finance_categories (type, name) VALUES (?, ?)', type, name).id;
}

export function logEntry(entryId: number, action: string, userId: number | null, details?: unknown) {
  run('INSERT INTO finance_entry_events (entry_id, user_id, action, details) VALUES (?, ?, ?, ?)', entryId, userId, action, details == null ? null : JSON.stringify(details));
}

export function paidTotal(entryId: number) {
  return get<{ s: number }>('SELECT COALESCE(SUM(amount_cents),0) s FROM finance_payments WHERE entry_id = ?', entryId)!.s;
}

/** Recalcula o status a partir dos pagamentos efetivamente registrados (nunca pelo simples cadastro). */
export function refreshStatus(entryId: number) {
  const e = get<{ amount_cents: number; status: string }>('SELECT amount_cents, status FROM finance_entries WHERE id = ?', entryId);
  if (!e || e.status === 'cancelado' || e.status === 'estornado') return;
  const paid = paidTotal(entryId);
  const status = paid <= 0 ? 'pendente' : paid >= e.amount_cents ? 'pago' : 'parcial';
  run('UPDATE finance_entries SET status = ?, updated_at = ? WHERE id = ?', status, nowIso(), entryId);
}

export function feeFor(methodId: number | null | undefined, amount: number) {
  if (!methodId) return 0;
  const m = get<{ fee_pct: number; fee_fixed_cents: number }>('SELECT fee_pct, fee_fixed_cents FROM payment_methods WHERE id = ?', methodId);
  if (!m) return 0;
  return Math.min(amount, Math.round((amount * m.fee_pct) / 100) + m.fee_fixed_cents);
}

export function addPayment(
  entryId: number,
  p: { amount_cents: number; paid_at?: string; payment_method_id?: number | null; fee_cents?: number | null; notes?: string },
  userId: number | null,
) {
  return tx(() => {
    const e = get<{ type: string; amount_cents: number; status: string }>('SELECT type, amount_cents, status FROM finance_entries WHERE id = ?', entryId);
    if (!e) throw notFound('Lançamento não encontrado.');
    if (e.status === 'cancelado' || e.status === 'estornado') throw badRequest('Lançamento cancelado/estornado não aceita pagamentos.');
    const remaining = e.amount_cents - paidTotal(entryId);
    if (p.amount_cents > remaining) throw badRequest(`Valor excede o saldo em aberto (${(remaining / 100).toFixed(2)}).`);
    const fee = e.type === 'receita' ? (p.fee_cents ?? feeFor(p.payment_method_id, p.amount_cents)) : 0;
    const paidAt = p.paid_at || todayLocal();
    const id = run(
      'INSERT INTO finance_payments (entry_id, amount_cents, fee_cents, paid_at, payment_method_id, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      entryId, p.amount_cents, fee, paidAt, p.payment_method_id ?? null, p.notes ?? '', userId,
    ).id;
    if (p.payment_method_id) run('UPDATE finance_entries SET payment_method_id = COALESCE(payment_method_id, ?) WHERE id = ?', p.payment_method_id, entryId);
    refreshStatus(entryId);
    logEntry(entryId, p.amount_cents < remaining ? 'pagamento_parcial' : 'pagamento', userId, { valor: p.amount_cents, taxa: fee, data: paidAt });
    return id;
  });
}

/** Cria ou atualiza a receita vinculada a um atendimento/pedido. Índice único impede duplicidade. */
export function upsertOriginIncome(
  origin: OriginType,
  originId: number,
  data: { description: string; categoryName: string; amount_cents: number; competence_date: string; due_date?: string },
  userId: number | null,
): number {
  return tx(() => {
    const existing = get<{ id: number; status: string; amount_cents: number }>(
      "SELECT id, status, amount_cents FROM finance_entries WHERE origin_type = ? AND origin_id = ? AND type = 'receita'", origin, originId,
    );
    const cat = categoryId('receita', data.categoryName);
    if (existing) {
      if (existing.status === 'pendente' || existing.status === 'cancelado') {
        run(
          `UPDATE finance_entries SET description = ?, category_id = ?, amount_cents = ?, competence_date = ?, due_date = ?,
             status = 'pendente', updated_at = ? WHERE id = ?`,
          data.description, cat, data.amount_cents, data.competence_date, data.due_date ?? data.competence_date, nowIso(), existing.id,
        );
        if (existing.amount_cents !== data.amount_cents || existing.status === 'cancelado') logEntry(existing.id, 'atualizado', userId, { valor: data.amount_cents });
      }
      return existing.id;
    }
    const id = run(
      `INSERT INTO finance_entries (type, description, category_id, amount_cents, competence_date, due_date, origin_type, origin_id, created_by)
       VALUES ('receita', ?, ?, ?, ?, ?, ?, ?, ?)`,
      data.description, cat, data.amount_cents, data.competence_date, data.due_date ?? data.competence_date, origin, originId, userId,
    ).id;
    logEntry(id, 'criado', userId, { origem: origin, origem_id: originId });
    return id;
  });
}

export function originIncome(origin: OriginType, originId: number) {
  return get<{ id: number; status: string; amount_cents: number }>(
    "SELECT id, status, amount_cents FROM finance_entries WHERE origin_type = ? AND origin_id = ? AND type = 'receita'", origin, originId,
  );
}

/**
 * Cancelamento financeiro de um atendimento/pedido:
 * - sem pagamento: a receita prevista é marcada como cancelada;
 * - com pagamento: a receita original é preservada e marcada como "estornado" e um lançamento de
 *   reembolso (despesa) é criado, vinculado ao original — o histórico nunca é apagado.
 */
export function cancelOriginIncome(origin: OriginType, originId: number, reason: string, userId: number | null, refundMethodId?: number | null) {
  return tx(() => {
    const e = originIncome(origin, originId);
    if (!e || e.status === 'cancelado' || e.status === 'estornado') return { refunded: 0 };
    const paid = paidTotal(e.id);
    if (paid <= 0) {
      run("UPDATE finance_entries SET status = 'cancelado', updated_at = ? WHERE id = ?", nowIso(), e.id);
      logEntry(e.id, 'cancelado', userId, { motivo: reason });
      return { refunded: 0 };
    }
    run("UPDATE finance_entries SET status = 'estornado', updated_at = ? WHERE id = ?", nowIso(), e.id);
    const today = todayLocal();
    const refundId = run(
      `INSERT INTO finance_entries (type, description, category_id, amount_cents, competence_date, due_date, origin_type, origin_id, reversal_of_id, notes, created_by)
       VALUES ('despesa', ?, ?, ?, ?, ?, 'estorno', ?, ?, ?, ?)`,
      `Reembolso — ${origin} #${originId}`, categoryId('despesa', 'Estornos e reembolsos'), paid, today, today, originId, e.id, reason, userId,
    ).id;
    run('INSERT INTO finance_payments (entry_id, amount_cents, paid_at, payment_method_id, notes, created_by) VALUES (?, ?, ?, ?, ?, ?)', refundId, paid, today, refundMethodId ?? null, 'Reembolso ao cliente', userId);
    refreshStatus(refundId);
    logEntry(e.id, 'estornado', userId, { motivo: reason, reembolso_id: refundId, valor: paid });
    logEntry(refundId, 'criado', userId, { estorno_de: e.id });
    return { refunded: paid, refundId };
  });
}
