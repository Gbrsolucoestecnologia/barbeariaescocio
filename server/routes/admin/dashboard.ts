import { Router } from 'express';
import { all, get } from '../../db/index.ts';
import { can, requirePerm } from '../../lib/auth.ts';
import { badRequest } from '../../lib/http.ts';
import { minToHHMM, monthRange, nowLocal, timezone } from '../../lib/time.ts';
import { realized } from './finance.ts';

export const dashboardRouter = Router();

/** Indicadores calculados exclusivamente a partir dos registros do banco; cada bloco respeita as permissões. */
dashboardRouter.get('/dashboard', requirePerm('dashboard.view'), (req, res) => {
  const now = nowLocal(timezone());
  const m = monthRange(now.date);
  const from = typeof req.query.from === 'string' ? req.query.from : m.from;
  const to = typeof req.query.to === 'string' ? req.query.to : m.to;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) throw badRequest('Período inválido.');
  const out: Record<string, unknown> = { from, to, today: now.date };

  const allAppts = can(req, 'appointments.view_all');
  const ownPro = req.user!.professional_id;
  if (allAppts || (can(req, 'appointments.view_own') && ownPro)) {
    const scope = allAppts ? '' : 'AND a.professional_id = ' + Number(ownPro);
    const count = (where: string, ...p: any[]) => get<{ n: number }>(`SELECT COUNT(*) n FROM appointments a WHERE ${where} ${scope}`, ...p)!.n;
    out.appointments = {
      scope: allAppts ? 'all' : 'own',
      today: count("a.date = ? AND a.status IN ('aguardando','confirmado','concluido')", now.date),
      todayPending: count("a.date = ? AND a.status IN ('aguardando','confirmado')", now.date),
      completed: count("a.status = 'concluido' AND a.date BETWEEN ? AND ?", from, to),
      cancelled: count("a.status IN ('cancelado','nao_compareceu') AND a.date BETWEEN ? AND ?", from, to),
      awaiting: count("a.status = 'aguardando' AND a.date >= ?", now.date),
      upcoming: all(
        `SELECT a.id, a.code, a.date, a.start_min, a.service_name, a.status, c.name client_name, p.name professional_name
         FROM appointments a JOIN clients c ON c.id = a.client_id JOIN professionals p ON p.id = a.professional_id
         WHERE a.status IN ('aguardando','confirmado') AND (a.date > ? OR (a.date = ? AND a.end_min > ?)) ${scope}
         ORDER BY a.date, a.start_min LIMIT 8`, now.date, now.date, now.minutes,
      ).map((a) => ({ ...a, start: minToHHMM(a.start_min) })),
      topServices: all(
        `SELECT a.service_name name, COUNT(*) n FROM appointments a WHERE a.date BETWEEN ? AND ? AND a.status <> 'cancelado' ${scope}
         GROUP BY a.service_name ORDER BY n DESC LIMIT 5`, from, to,
      ),
      series: all(
        `SELECT a.date AS day, COUNT(*) FILTER (WHERE a.status = 'concluido') completed, COUNT(*) FILTER (WHERE a.status IN ('aguardando','confirmado')) scheduled, COUNT(*) FILTER (WHERE a.status IN ('cancelado','nao_compareceu')) cancelled
         FROM appointments a WHERE a.date BETWEEN ? AND ? ${scope} GROUP BY a.date ORDER BY a.date`, from, to,
      ),
    };
  }

  if (can(req, 'finance.view')) {
    const r = realized(from, to);
    const billed = get(
      "SELECT COALESCE(SUM(amount_cents),0) v FROM finance_entries WHERE type='receita' AND origin_type <> 'estorno' AND status NOT IN ('cancelado','estornado') AND competence_date BETWEEN ? AND ?", from, to,
    )!.v;
    const expensesBilled = get(
      "SELECT COALESCE(SUM(amount_cents),0) v FROM finance_entries WHERE type='despesa' AND status NOT IN ('cancelado','estornado') AND competence_date BETWEEN ? AND ?", from, to,
    )!.v;
    out.finance = {
      billed_cents: billed,
      received_cents: r.income_net,
      received_gross_cents: r.income_gross,
      expenses_paid_cents: r.expense,
      expenses_cents: expensesBilled,
      result_cents: r.result,
      series: all(
        `SELECT p.paid_at AS day,
           SUM(CASE WHEN e.type='receita' THEN p.amount_cents - p.fee_cents ELSE 0 END) income,
           SUM(CASE WHEN e.type='despesa' THEN p.amount_cents ELSE 0 END) expense
         FROM finance_payments p JOIN finance_entries e ON e.id = p.entry_id WHERE p.paid_at BETWEEN ? AND ? GROUP BY p.paid_at ORDER BY p.paid_at`, from, to,
      ),
    };
  }

  if (can(req, 'products.manage', 'orders.manage', 'stock.manage')) {
    out.store = {
      pendingOrders: get<{ n: number }>("SELECT COUNT(*) n FROM orders WHERE status IN ('pendente','pago','em_separacao','pronto')")!.n,
      awaitingPayment: get<{ n: number }>("SELECT COUNT(*) n FROM orders WHERE payment_status = 'pendente' AND status <> 'cancelado'")!.n,
      lowStock: all(
        `SELECT id, name, store, stock, low_stock_threshold FROM products WHERE active = 1 AND stock <= low_stock_threshold ORDER BY stock, name LIMIT 10`,
      ),
      topProducts: all(
        `SELECT oi.name, SUM(oi.qty) qty, SUM(oi.qty * oi.unit_price_cents) revenue FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE o.payment_status = 'aprovado' AND substr(o.created_at,1,10) BETWEEN ? AND ? GROUP BY oi.name ORDER BY qty DESC LIMIT 5`, from, to,
      ),
      series: all(
        `SELECT substr(created_at,1,10) AS day, COUNT(*) orders, SUM(CASE WHEN payment_status='aprovado' THEN total_cents ELSE 0 END) paid_cents
         FROM orders WHERE substr(created_at,1,10) BETWEEN ? AND ? AND status <> 'cancelado' GROUP BY day ORDER BY day`, from, to,
      ),
    };
  }
  res.json(out);
});
