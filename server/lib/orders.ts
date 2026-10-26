import { all, get, getSetting, nowIso, run, tx } from '../db/index.ts';
import { DEFAULT_SETTINGS } from './content-defaults.ts';
import { addPayment, cancelOriginIncome, originIncome, paidTotal, upsertOriginIncome } from './finance.ts';
import { badRequest, conflict, notFound, randomCode } from './http.ts';
import { todayLocal } from './time.ts';

export const storeSettings = () => ({ ...DEFAULT_SETTINGS.store, ...getSetting('store', DEFAULT_SETTINGS.store) });

export function effectivePrice(p: { price_cents: number; promo_price_cents: number | null }, variantPrice?: number | null) {
  const list = variantPrice ?? p.price_cents;
  const promo = variantPrice == null && p.promo_price_cents != null && p.promo_price_cents < p.price_cents ? p.promo_price_cents : null;
  return { list, price: promo ?? list };
}

/** Altera estoque registrando a movimentação. CHECK(stock >= 0) no banco impede saldo negativo. */
export function moveStock(
  productId: number, variantId: number | null, delta: number,
  reason: 'venda' | 'cancelamento' | 'compra' | 'ajuste' | 'devolucao' | 'inicial',
  ref: { type?: string; id?: number; cost?: number | null; notes?: string; userId?: number | null } = {},
) {
  if (delta === 0) return;
  if (variantId) {
    const r = run('UPDATE product_variants SET stock = stock + ? WHERE id = ? AND product_id = ? AND stock + ? >= 0', delta, variantId, productId, delta);
    if (!r.changes) throw conflict('Estoque insuficiente para a variação selecionada.');
    // Estoque do produto = soma das variações
    run('UPDATE products SET stock = (SELECT COALESCE(SUM(stock),0) FROM product_variants WHERE product_id = ?), updated_at = ? WHERE id = ?', productId, nowIso(), productId);
  } else {
    const r = run('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ? AND stock + ? >= 0', delta, nowIso(), productId, delta);
    if (!r.changes) throw conflict('Estoque insuficiente.');
  }
  run(
    'INSERT INTO stock_movements (product_id, variant_id, delta, reason, ref_type, ref_id, unit_cost_cents, notes, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    productId, variantId, delta, reason, ref.type ?? null, ref.id ?? null, ref.cost ?? null, ref.notes ?? '', ref.userId ?? null,
  );
}

export interface CartLine {
  id: number; product_id: number; variant_id: number | null; qty: number;
  name: string; slug: string; store: string; variant_name: string | null; image: string | null;
  unit_list_cents: number; unit_price_cents: number; stock: number; available: boolean; category_name: string | null; cost_cents: number;
}

export function cartLines(cartId: string): CartLine[] {
  const rows = all(
    `SELECT ci.id, ci.product_id, ci.variant_id, ci.qty, p.name, p.slug, p.store, p.price_cents, p.promo_price_cents, p.cost_cents,
            p.stock p_stock, p.active, v.name variant_name, v.price_cents v_price, v.stock v_stock, v.active v_active, c.name category_name,
            (SELECT url FROM product_images WHERE product_id = p.id ORDER BY is_main DESC, sort_order, id LIMIT 1) image
     FROM cart_items ci JOIN products p ON p.id = ci.product_id
     LEFT JOIN product_variants v ON v.id = ci.variant_id
     LEFT JOIN product_categories c ON c.id = p.category_id
     WHERE ci.cart_id = ? ORDER BY ci.id`,
    cartId,
  );
  return rows.map((r) => {
    const { list, price } = effectivePrice(r as any, r.variant_id ? r.v_price : null);
    const stock = r.variant_id ? r.v_stock : r.p_stock;
    return {
      id: r.id, product_id: r.product_id, variant_id: r.variant_id, qty: r.qty, name: r.name, slug: r.slug, store: r.store,
      variant_name: r.variant_name, image: r.image, unit_list_cents: list, unit_price_cents: price, stock,
      available: Boolean(r.active && (!r.variant_id || r.v_active) && stock >= r.qty), category_name: r.category_name, cost_cents: r.cost_cents,
    };
  });
}

export function cartTotals(lines: CartLine[], delivery: 'retirada' | 'entrega' = 'retirada') {
  const s = storeSettings();
  const subtotal = lines.reduce((a, l) => a + l.unit_list_cents * l.qty, 0);
  const total = lines.reduce((a, l) => a + l.unit_price_cents * l.qty, 0);
  const discount = subtotal - total;
  const shipping = delivery === 'entrega' && !(s.freeShippingAboveCents > 0 && total >= s.freeShippingAboveCents) ? s.deliveryFeeCents : 0;
  return { subtotal_cents: subtotal, discount_cents: discount, shipping_cents: shipping, total_cents: total + shipping, count: lines.reduce((a, l) => a + l.qty, 0) };
}

export function upsertClient(name: string, phone: string, email: string | null, consent: boolean) {
  const existing = get<{ id: number; anonymized_at: string | null }>('SELECT id, anonymized_at FROM clients WHERE phone = ?', phone);
  if (existing) {
    run('UPDATE clients SET name = ?, email = COALESCE(?, email), consent_at = COALESCE(consent_at, ?), anonymized_at = NULL WHERE id = ?', name, email, consent ? nowIso() : null, existing.id);
    return existing.id;
  }
  return run('INSERT INTO clients (name, phone, email, consent_at) VALUES (?, ?, ?, ?)', name, phone, email, consent ? nowIso() : null).id;
}

export function logOrder(orderId: number, action: string, userId: number | null, details?: unknown) {
  run('INSERT INTO order_events (order_id, user_id, action, details) VALUES (?, ?, ?, ?)', orderId, userId, action, details == null ? null : JSON.stringify(details));
}

export function createOrderFromCart(
  cartId: string,
  input: {
    name: string; phone: string; email: string | null; delivery_method: 'retirada' | 'entrega';
    address: Record<string, string> | null; payment_mode: 'online' | 'whatsapp' | 'loja'; notes: string; consent: boolean;
  },
) {
  return tx(() => {
    const lines = cartLines(cartId);
    if (!lines.length) throw badRequest('Seu carrinho está vazio.');
    const unavailable = lines.find((l) => !l.available);
    if (unavailable) throw conflict(`"${unavailable.name}" não tem estoque suficiente. Ajuste o carrinho.`);
    const totals = cartTotals(lines, input.delivery_method);
    const clientId = upsertClient(input.name, input.phone, input.email, input.consent);
    const code = randomCode(10);
    const orderId = run(
      `INSERT INTO orders (code, client_id, customer_name, customer_phone, customer_email, delivery_method, address, subtotal_cents, discount_cents,
         shipping_cents, total_cents, payment_mode, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      code, clientId, input.name, input.phone, input.email, input.delivery_method, input.address ? JSON.stringify(input.address) : null,
      totals.subtotal_cents, totals.discount_cents, totals.shipping_cents, totals.total_cents, input.payment_mode, input.notes,
    ).id;
    for (const l of lines) {
      run(
        `INSERT INTO order_items (order_id, product_id, variant_id, store, category_name, name, variant_name, unit_list_cents, unit_price_cents, unit_cost_cents, qty)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        orderId, l.product_id, l.variant_id, l.store, l.category_name, l.name, l.variant_name, l.unit_list_cents, l.unit_price_cents, l.cost_cents, l.qty,
      );
      // Reserva o estoque no momento do pedido; devolvido se o pedido for cancelado
      moveStock(l.product_id, l.variant_id, -l.qty, 'venda', { type: 'pedido', id: orderId });
    }
    // Receita prevista (a receber) — só vira "recebida" com pagamento confirmado
    upsertOriginIncome('pedido', orderId, {
      description: `Pedido ${code}`,
      categoryName: lines.every((l) => l.store === 'barber') ? 'Barber Shop' : 'Venda de produtos',
      amount_cents: totals.total_cents, competence_date: todayLocal(),
    }, null);
    run('DELETE FROM cart_items WHERE cart_id = ?', cartId);
    logOrder(orderId, 'criado', null, { modo_pagamento: input.payment_mode });
    return { orderId, code, totals, lines };
  });
}

/** Confirma pagamento do pedido: atualiza pedido, pagamento e financeiro numa única transação. */
export function markOrderPaid(
  orderId: number,
  p: { provider: 'manual' | 'mercadopago'; provider_ref?: string | null; method?: string | null; payment_method_id?: number | null; amount_cents?: number; raw?: unknown },
  userId: number | null,
) {
  return tx(() => {
    const o = get<{ id: number; code: string; status: string; payment_status: string; total_cents: number }>('SELECT * FROM orders WHERE id = ?', orderId);
    if (!o) throw notFound('Pedido não encontrado.');
    if (o.status === 'cancelado') throw conflict('Pedido cancelado não pode ser marcado como pago.');
    if (o.payment_status === 'aprovado') return { already: true };
    const amount = p.amount_cents ?? o.total_cents;
    run(
      'INSERT INTO payments (order_id, provider, provider_ref, status, amount_cents, method, raw) VALUES (?, ?, ?, ?, ?, ?, ?)',
      orderId, p.provider, p.provider_ref ?? null, 'aprovado', amount, p.method ?? null, p.raw ? JSON.stringify(p.raw) : null,
    );
    run("UPDATE orders SET payment_status = 'aprovado', status = CASE WHEN status = 'pendente' THEN 'pago' ELSE status END, updated_at = ? WHERE id = ?", nowIso(), orderId);
    const entry = originIncome('pedido', orderId)
      ?? { id: upsertOriginIncome('pedido', orderId, { description: `Pedido ${o.code}`, categoryName: 'Venda de produtos', amount_cents: o.total_cents, competence_date: todayLocal() }, userId) };
    const remaining = o.total_cents - paidTotal(entry.id);
    if (remaining > 0) addPayment(entry.id, { amount_cents: Math.min(amount, remaining), payment_method_id: p.payment_method_id ?? null }, userId);
    logOrder(orderId, 'pagamento_aprovado', userId, { provedor: p.provider, valor: amount });
    return { already: false };
  });
}

export function cancelOrder(orderId: number, reason: string, userId: number | null, refundMethodId?: number | null) {
  return tx(() => {
    const o = get<{ id: number; status: string; payment_status: string }>('SELECT id, status, payment_status FROM orders WHERE id = ?', orderId);
    if (!o) throw notFound('Pedido não encontrado.');
    if (o.status === 'cancelado') return { refunded: 0 };
    if (o.status === 'entregue') throw conflict('Pedido já entregue: registre uma devolução em vez de cancelar.');
    for (const it of all<{ product_id: number | null; variant_id: number | null; qty: number }>('SELECT product_id, variant_id, qty FROM order_items WHERE order_id = ?', orderId)) {
      if (it.product_id && get('SELECT 1 FROM products WHERE id = ?', it.product_id)) {
        const variantOk = it.variant_id && get('SELECT 1 FROM product_variants WHERE id = ?', it.variant_id);
        moveStock(it.product_id, variantOk ? it.variant_id : null, it.qty, 'cancelamento', { type: 'pedido', id: orderId, userId });
      }
    }
    const fin = cancelOriginIncome('pedido', orderId, reason, userId, refundMethodId);
    if (o.payment_status === 'aprovado') {
      run("UPDATE payments SET status = 'estornado', updated_at = ? WHERE order_id = ? AND status = 'aprovado'", nowIso(), orderId);
    }
    run(
      "UPDATE orders SET status = 'cancelado', payment_status = CASE WHEN payment_status = 'aprovado' THEN 'estornado' ELSE payment_status END, updated_at = ? WHERE id = ?",
      nowIso(), orderId,
    );
    logOrder(orderId, 'cancelado', userId, { motivo: reason, reembolso: fin.refunded });
    return fin;
  });
}
