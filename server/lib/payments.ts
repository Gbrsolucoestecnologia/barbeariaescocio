import crypto from 'node:crypto';
import { config, paymentsConfigured } from '../config.ts';
import { all, get } from '../db/index.ts';
import { markOrderPaid } from './orders.ts';

/**
 * Integração com Mercado Pago (Checkout Pro: Pix, cartão e boleto em página segura do provedor).
 * O sistema nunca recebe nem armazena dados de cartão. Um pedido só é marcado como pago depois que
 * o servidor consulta o pagamento diretamente na API do Mercado Pago e confirma status "approved".
 */
const API = 'https://api.mercadopago.com';

export async function createCheckout(orderId: number): Promise<{ url: string } | { error: string }> {
  if (!paymentsConfigured()) return { error: 'Pagamento online não configurado.' };
  const o = get('SELECT * FROM orders WHERE id = ?', orderId)!;
  const items = all('SELECT name, variant_name, unit_price_cents, qty FROM order_items WHERE order_id = ?', orderId);
  const body = {
    external_reference: o.code,
    items: [
      ...items.map((i) => ({
        title: i.variant_name ? `${i.name} (${i.variant_name})` : i.name,
        quantity: i.qty,
        unit_price: i.unit_price_cents / 100,
        currency_id: 'BRL',
      })),
      ...(o.shipping_cents > 0 ? [{ title: 'Entrega', quantity: 1, unit_price: o.shipping_cents / 100, currency_id: 'BRL' }] : []),
    ],
    payer: { name: o.customer_name, email: o.customer_email || undefined },
    back_urls: {
      success: `${config.appUrl}/pedido/${o.code}`,
      pending: `${config.appUrl}/pedido/${o.code}`,
      failure: `${config.appUrl}/pedido/${o.code}`,
    },
    auto_return: 'approved',
    notification_url: `${config.appUrl}/api/public/webhooks/mercadopago`,
    statement_descriptor: 'BARBEARIA',
  };
  try {
    const r = await fetch(`${API}/checkout/preferences`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.mercadoPago.accessToken}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': `order-${o.code}` },
      body: JSON.stringify(body),
    });
    const data = (await r.json()) as any;
    if (!r.ok) {
      console.error('[mercadopago] preferência recusada', r.status, data?.message);
      return { error: 'Não foi possível iniciar o pagamento online. Tente novamente ou escolha outra forma.' };
    }
    return { url: data.init_point };
  } catch (e) {
    console.error('[mercadopago] erro de rede', (e as Error).message);
    return { error: 'Serviço de pagamento indisponível no momento.' };
  }
}

/** Valida a assinatura x-signature enviada pelo Mercado Pago (quando a chave secreta está configurada). */
export function validSignature(headers: Record<string, any>, dataId: string): boolean {
  const secret = config.mercadoPago.webhookSecret;
  if (!secret) return true; // sem segredo configurado, a segurança vem da consulta direta à API abaixo
  const sig = String(headers['x-signature'] || '');
  const requestId = String(headers['x-request-id'] || '');
  const parts = Object.fromEntries(sig.split(',').map((p) => p.trim().split('=') as [string, string]));
  if (!parts.ts || !parts.v1) return false;
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${parts.ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  return expected.length === parts.v1.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1));
}

export async function handleMercadoPagoNotification(paymentId: string) {
  if (!paymentsConfigured() || !/^\d+$/.test(paymentId)) return;
  const r = await fetch(`${API}/v1/payments/${paymentId}`, { headers: { Authorization: `Bearer ${config.mercadoPago.accessToken}` } });
  if (!r.ok) return;
  const p = (await r.json()) as any;
  const order = get<{ id: number; total_cents: number }>('SELECT id, total_cents FROM orders WHERE code = ?', String(p.external_reference || ''));
  if (!order) return;
  const amount = Math.round(Number(p.transaction_amount) * 100);
  if (p.status === 'approved' && amount >= order.total_cents) {
    markOrderPaid(order.id, { provider: 'mercadopago', provider_ref: String(p.id), method: p.payment_type_id, amount_cents: amount, raw: { id: p.id, status: p.status, type: p.payment_type_id } }, null);
  }
}
