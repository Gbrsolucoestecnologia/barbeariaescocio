import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { all, get, getSetting, nowIso, run, tx, type Row } from '../db/index.ts';
import { paymentsConfigured } from '../config.ts';
import { can, clientIp, readCookie } from '../lib/auth.ts';
import { availability, availableDays, bookingRules, dateWindowError } from '../lib/availability.ts';
import { CONTENT_KEYS, DEFAULT_SETTINGS } from '../lib/content-defaults.ts';
import { HttpError, badRequest, conflict, dateStr, isValidPhone, normalizePhone, notFound, parse, randomCode } from '../lib/http.ts';
import { sendMail } from '../lib/mailer.ts';
import { cartLines, cartTotals, createOrderFromCart, effectivePrice, storeSettings, upsertClient } from '../lib/orders.ts';
import { createCheckout, handleMercadoPagoNotification, validSignature } from '../lib/payments.ts';
import { localToUtc, minToHHMM } from '../lib/time.ts';

export const publicRouter = Router();

// ───── limite simples de requisições por IP para formulários públicos ─────
const hits = new Map<string, number[]>();
// RATE_LIMIT_FACTOR multiplica os limites (ex.: testes automatizados vindos de um único IP)
const factor = Math.max(1, Number(process.env.RATE_LIMIT_FACTOR) || 1);
function rateLimit(key: string, max: number, windowMs: number) {
  return (req: Request, _res: Response, next: (e?: unknown) => void) => {
    const k = `${key}:${clientIp(req)}`;
    const now = Date.now();
    const arr = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
    if (arr.length >= max * factor) return next(new HttpError(429, 'Muitas tentativas. Aguarde um instante e tente novamente.'));
    arr.push(now);
    hits.set(k, arr);
    next();
  };
}

export function loadContent(draft = false) {
  const rows = all<{ key: string; draft: string; published: string }>('SELECT key, draft, published FROM site_content');
  const out: Record<string, any> = {};
  for (const r of rows) if ((CONTENT_KEYS as string[]).includes(r.key)) out[r.key] = JSON.parse(draft ? r.draft : r.published);
  return out;
}

export function publicServices(includeInactive = false): Row[] {
  const services = all(
    `SELECT id, name, slug, kind, description, includes, price_cents, promo_price_cents, duration_min, cover_url, availability_note, featured, active
     FROM services ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY sort_order, id`,
  );
  return services.map((s) => ({
    ...s,
    includes: JSON.parse(s.includes || '[]'),
    images: all('SELECT url FROM service_images WHERE service_id = ? ORDER BY sort_order, id', s.id).map((i) => i.url),
    professionals: all(
      `SELECT p.id, p.name FROM service_professionals sp JOIN professionals p ON p.id = sp.professional_id
       WHERE sp.service_id = ? AND p.active = 1 ORDER BY p.sort_order`, s.id,
    ),
  }));
}

export function openingHours() {
  const days = all('SELECT weekday, is_open FROM weekday_settings ORDER BY weekday');
  const ranges = all('SELECT weekday, start_min, end_min FROM business_hours ORDER BY weekday, start_min');
  return days.map((d) => ({
    weekday: d.weekday,
    open: !!d.is_open,
    ranges: d.is_open ? ranges.filter((r) => r.weekday === d.weekday).map((r) => [minToHHMM(r.start_min), minToHHMM(r.end_min)]) : [],
  }));
}

function productCard(p: any) {
  const { list, price } = effectivePrice(p);
  return {
    id: p.id, store: p.store, name: p.name, slug: p.slug, category_id: p.category_id, category_name: p.category_name, brand: p.brand,
    price_cents: list, final_price_cents: price, on_sale: price < list, in_stock: p.stock > 0, featured: !!p.featured,
    images: all('SELECT url FROM product_images WHERE product_id = ? ORDER BY is_main DESC, sort_order, id LIMIT 2', p.id).map((i) => i.url),
  };
}

publicRouter.get('/site', (req, res) => {
  const preview = req.query.preview === '1' && can(req, 'site.edit');
  const store = storeSettings();
  const booking = bookingRules();
  const business = { ...DEFAULT_SETTINGS.business, ...getSetting('business', DEFAULT_SETTINGS.business) };
  const featured = (s: string) =>
    all(
      `SELECT p.*, c.name category_name FROM products p LEFT JOIN product_categories c ON c.id = p.category_id
       WHERE p.store = ? AND p.active = 1 ORDER BY p.featured DESC, p.sort_order, p.id DESC LIMIT 8`, s,
    ).map(productCard);
  res.set('Cache-Control', 'no-store');
  res.json({
    preview,
    content: loadContent(preview),
    services: publicServices(),
    professionals: all('SELECT id, name, title, bio, photo_url, instagram FROM professionals WHERE active = 1 AND show_on_site = 1 ORDER BY sort_order, id'),
    hours: openingHours(),
    gallery: all('SELECT id, type, url, thumb_url, caption, category FROM gallery_items WHERE active = 1 ORDER BY sort_order, id'),
    products: { barber: featured('barber'), shop: featured('shop') },
    booking: { windowDays: booking.windowDays, suspended: !!booking.suspended, suspendedMessage: booking.suspended ? booking.suspendedMessage : '' },
    store: {
      pickupEnabled: store.pickupEnabled, deliveryEnabled: store.deliveryEnabled, deliveryFeeCents: store.deliveryFeeCents,
      freeShippingAboveCents: store.freeShippingAboveCents, deliveryNote: store.deliveryNote, whatsappSalesEnabled: store.whatsappSalesEnabled,
      payInStoreEnabled: store.payInStoreEnabled, onlinePaymentAvailable: paymentsConfigured() && store.onlinePaymentEnabled,
    },
    policies: { cancellation: business.cancellationPolicy, service: business.servicePolicy },
  });
});

// ───────── Agendamento ─────────
const idParam = (v: unknown) => (v == null || v === '' || v === 'any' ? null : Number(v));

publicRouter.get('/availability/days', (req, res) => {
  const serviceId = Number(req.query.service);
  if (!serviceId) throw badRequest('Informe o serviço.');
  res.json(availableDays(serviceId, idParam(req.query.professional)));
});

publicRouter.get('/availability', (req, res) => {
  const serviceId = Number(req.query.service);
  const date = String(req.query.date || '');
  if (!serviceId) throw badRequest('Informe o serviço.');
  res.set('Cache-Control', 'no-store');
  res.json(availability(serviceId, date, idParam(req.query.professional)));
});

const bookingSchema = z.object({
  service_id: z.number().int().positive(),
  professional_id: z.number().int().positive().nullable().optional(),
  date: dateStr,
  start_min: z.number().int().min(0).max(1439),
  name: z.string().trim().min(2, 'informe seu nome').max(80),
  phone: z.string().trim().min(8).max(25),
  email: z.string().trim().email('e-mail inválido').max(120).optional().or(z.literal('')),
  notes: z.string().trim().max(300).optional().default(''),
  consent: z.literal(true, { message: 'é necessário aceitar a política de privacidade' }),
  website: z.string().max(0).optional(), // honeypot anti-spam
});

export function appointmentPublic(code: string): Row | null {
  const a = get(
    `SELECT a.code, a.service_name, a.date, a.start_min, a.end_min, a.price_cents, a.status, c.name client_name, p.name professional_name
     FROM appointments a JOIN clients c ON c.id = a.client_id JOIN professionals p ON p.id = a.professional_id WHERE a.code = ?`, code,
  );
  if (!a) return null;
  return { ...a, start: minToHHMM(a.start_min), end: minToHHMM(a.end_min), client_first_name: String(a.client_name).split(' ')[0], client_name: undefined };
}

publicRouter.post('/appointments', rateLimit('booking', 8, 60_000), async (req, res) => {
  const body = parse(bookingSchema, req.body);
  const phone = normalizePhone(body.phone);
  if (!isValidPhone(phone)) throw badRequest('Telefone/WhatsApp inválido. Informe DDD + número.');
  const result = tx(() => {
    const service = get('SELECT * FROM services WHERE id = ? AND active = 1', body.service_id);
    if (!service) throw notFound('Serviço indisponível.');
    const winErr = dateWindowError(body.date);
    if (winErr) throw badRequest(winErr);
    // Revalida no servidor, dentro da transação (BEGIN IMMEDIATE), os horários realmente livres
    const av = availability(service.id, body.date, body.professional_id ?? null);
    if ((av as any).suspended) throw conflict(av.reason!);
    const slot = av.slots.find((s) => s.start === body.start_min);
    if (!slot) throw conflict('Este horário não está mais disponível. Escolha outro horário.');
    const professionalId = body.professional_id ?? slot.professionalIds[0];
    const clientId = upsertClient(body.name, phone, body.email || null, true);
    const price = service.promo_price_cents != null && service.promo_price_cents < service.price_cents ? service.promo_price_cents : service.price_cents;
    const code = randomCode(8);
    const status = bookingRules().autoConfirm ? 'confirmado' : 'aguardando';
    const id = run(
      `INSERT INTO appointments (code, client_id, service_id, professional_id, service_name, date, start_min, end_min, price_cents, status, source, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'online', ?)`,
      code, clientId, service.id, professionalId, service.name, body.date, body.start_min, body.start_min + service.duration_min, price, status, body.notes,
    ).id;
    run("INSERT INTO appointment_events (appointment_id, action, details) VALUES (?, 'criado', ?)", id, JSON.stringify({ origem: 'site' }));
    return { code };
  });
  const appt = appointmentPublic(result.code)!;
  const biz = getSetting<any>('business', {});
  if (biz.notifyOnBooking && biz.notifyEmail) {
    void sendMail(biz.notifyEmail, `Novo agendamento ${appt.code}`, `${appt.service_name} em ${appt.date} às ${appt.start} com ${appt.professional_name}.`);
  }
  res.status(201).json(appt);
});

publicRouter.get('/appointments/:code', (req, res) => {
  const a = appointmentPublic(String(req.params.code).toUpperCase());
  if (!a) throw notFound('Agendamento não encontrado.');
  res.json(a);
});

publicRouter.get('/appointments/:code/ics', (req, res) => {
  const a = appointmentPublic(String(req.params.code).toUpperCase());
  if (!a) throw notFound('Agendamento não encontrado.');
  const content = loadContent();
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const loc = content.location;
  const esc = (s: string) => s.replace(/[\\;,]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Barbearia//Agendamento//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${a.code}@barbearia`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(localToUtc(a.date, a.start_min))}`,
    `DTEND:${fmt(localToUtc(a.date, a.end_min))}`,
    `SUMMARY:${esc(`${a.service_name} — ${content.brand.name}`)}`,
    `DESCRIPTION:${esc(`Profissional: ${a.professional_name}\nCódigo: ${a.code}`)}`,
    `LOCATION:${esc(`${loc.street}, ${loc.neighborhood}, ${loc.city} - ${loc.state}`)}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="agendamento-${a.code}.ics"`);
  res.send(ics);
});

// ───────── Lojas ─────────
const storeParam = (s: string) => {
  if (s !== 'barber' && s !== 'shop') throw notFound('Loja não encontrada.');
  return s;
};

publicRouter.get('/store/:store/categories', (req, res) => {
  const store = storeParam(String(req.params.store));
  res.json(all(
    `SELECT c.id, c.name, c.slug, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.active = 1) count
     FROM product_categories c WHERE c.store = ? AND c.active = 1 ORDER BY c.sort_order, c.name`, store,
  ));
});

publicRouter.get('/store/:store/products', (req, res) => {
  const store = storeParam(String(req.params.store));
  const page = Math.max(1, Number(req.query.page) || 1);
  const per = 12;
  const where = ['p.store = ?', 'p.active = 1'];
  const params: any[] = [store];
  if (req.query.category) { where.push('c.slug = ?'); params.push(String(req.query.category)); }
  if (req.query.q) { where.push('(p.name LIKE ? OR p.brand LIKE ?)'); params.push(`%${req.query.q}%`, `%${req.query.q}%`); }
  const sortMap: Record<string, string> = { recentes: 'p.id DESC', menor: 'COALESCE(p.promo_price_cents, p.price_cents) ASC', maior: 'COALESCE(p.promo_price_cents, p.price_cents) DESC' };
  const order = sortMap[String(req.query.sort)] ?? 'p.featured DESC, p.sort_order, p.id DESC';
  const base = `FROM products p LEFT JOIN product_categories c ON c.id = p.category_id WHERE ${where.join(' AND ')}`;
  const total = get<{ n: number }>(`SELECT COUNT(*) n ${base}`, ...params)!.n;
  const items = all(`SELECT p.*, c.name category_name ${base} ORDER BY ${order} LIMIT ? OFFSET ?`, ...params, per, (page - 1) * per).map(productCard);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / per)) });
});

publicRouter.get('/store/:store/products/:slug', (req, res) => {
  const store = storeParam(String(req.params.store));
  const p = get(
    `SELECT p.*, c.name category_name, c.slug category_slug FROM products p LEFT JOIN product_categories c ON c.id = p.category_id
     WHERE p.store = ? AND p.slug = ? AND p.active = 1`, store, String(req.params.slug),
  );
  if (!p) throw notFound('Produto não encontrado.');
  const { list, price } = effectivePrice(p as any);
  res.json({
    id: p.id, store: p.store, name: p.name, slug: p.slug, sku: p.sku, description: p.description, additional_info: p.additional_info,
    brand: p.brand, material: p.material, size: p.size, color: p.color, category_name: p.category_name, category_slug: p.category_slug,
    price_cents: list, final_price_cents: price, on_sale: price < list, stock: p.stock,
    images: all('SELECT url FROM product_images WHERE product_id = ? ORDER BY is_main DESC, sort_order, id', p.id).map((i) => i.url),
    variants: all('SELECT id, name, size, color, price_cents, stock FROM product_variants WHERE product_id = ? AND active = 1 ORDER BY sort_order, id', p.id),
    related: all(
      `SELECT p2.*, c.name category_name FROM products p2 LEFT JOIN product_categories c ON c.id = p2.category_id
       WHERE p2.store = ? AND p2.active = 1 AND p2.id <> ? ORDER BY (p2.category_id = ?) DESC, p2.featured DESC LIMIT 4`, store, p.id, p.category_id,
    ).map(productCard),
  });
});

// ───────── Carrinho (persistido no servidor, identificado por cookie) ─────────
const CART_COOKIE = 'eb_cart';
function cartId(req: Request, res: Response, create: boolean): string | null {
  let id = readCookie(req, CART_COOKIE);
  if (id && get('SELECT 1 FROM carts WHERE id = ?', id)) return id;
  if (!create) return null;
  id = crypto.randomBytes(18).toString('base64url');
  run('INSERT INTO carts (id) VALUES (?)', id);
  res.cookie(CART_COOKIE, id, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 30 * 864e5 });
  return id;
}

function cartResponse(id: string | null, delivery: 'retirada' | 'entrega' = 'retirada') {
  const lines = id ? cartLines(id) : [];
  return { items: lines.map(({ cost_cents, ...l }) => l), totals: cartTotals(lines, delivery) };
}

publicRouter.get('/cart', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(cartResponse(cartId(req, res, false), req.query.delivery === 'entrega' ? 'entrega' : 'retirada'));
});

publicRouter.post('/cart/items', rateLimit('cart', 60, 60_000), (req, res) => {
  const body = parse(z.object({ product_id: z.number().int(), variant_id: z.number().int().nullable().optional(), qty: z.number().int().min(1).max(99) }), req.body);
  const p = get('SELECT id, stock, active FROM products WHERE id = ?', body.product_id);
  if (!p || !p.active) throw notFound('Produto indisponível.');
  const hasVariants = get('SELECT 1 FROM product_variants WHERE product_id = ? AND active = 1', p.id);
  if (hasVariants && !body.variant_id) throw badRequest('Selecione uma opção (tamanho/cor).');
  let stock = p.stock;
  if (body.variant_id) {
    const v = get('SELECT stock FROM product_variants WHERE id = ? AND product_id = ? AND active = 1', body.variant_id, p.id);
    if (!v) throw badRequest('Opção indisponível.');
    stock = v.stock;
  }
  const id = cartId(req, res, true)!;
  const existing = get('SELECT id, qty FROM cart_items WHERE cart_id = ? AND product_id = ? AND variant_id IS ?', id, p.id, body.variant_id ?? null);
  const qty = (existing?.qty ?? 0) + body.qty;
  if (qty > stock) throw conflict(stock > 0 ? `Só temos ${stock} unidade(s) disponível(is).` : 'Produto sem estoque.');
  if (existing) run('UPDATE cart_items SET qty = ? WHERE id = ?', qty, existing.id);
  else run('INSERT INTO cart_items (cart_id, product_id, variant_id, qty) VALUES (?, ?, ?, ?)', id, p.id, body.variant_id ?? null, body.qty);
  run('UPDATE carts SET updated_at = ? WHERE id = ?', nowIso(), id);
  res.json(cartResponse(id));
});

publicRouter.patch('/cart/items/:id', (req, res) => {
  const id = cartId(req, res, false);
  if (!id) throw notFound('Carrinho vazio.');
  const { qty } = parse(z.object({ qty: z.number().int().min(1).max(99) }), req.body);
  const line = cartLines(id).find((l) => l.id === Number(req.params.id));
  if (!line) throw notFound('Item não encontrado.');
  if (qty > line.stock) throw conflict(`Só temos ${line.stock} unidade(s) disponível(is).`);
  run('UPDATE cart_items SET qty = ? WHERE id = ? AND cart_id = ?', qty, line.id, id);
  res.json(cartResponse(id));
});

publicRouter.delete('/cart/items/:id', (req, res) => {
  const id = cartId(req, res, false);
  if (id) run('DELETE FROM cart_items WHERE id = ? AND cart_id = ?', Number(req.params.id), id);
  res.json(cartResponse(id));
});

const checkoutSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(8).max(25),
  email: z.string().trim().email('e-mail inválido').max(120).optional().or(z.literal('')),
  delivery_method: z.enum(['retirada', 'entrega']),
  address: z.object({
    zip: z.string().trim().min(8).max(9), street: z.string().trim().min(2).max(120), number: z.string().trim().min(1).max(10),
    complement: z.string().trim().max(60).optional().default(''), neighborhood: z.string().trim().min(2).max(60), city: z.string().trim().min(2).max(60),
  }).nullable().optional(),
  payment_mode: z.enum(['online', 'whatsapp', 'loja']),
  notes: z.string().trim().max(300).optional().default(''),
  consent: z.literal(true, { message: 'é necessário aceitar a política de privacidade' }),
});

publicRouter.post('/checkout', rateLimit('checkout', 6, 60_000), async (req, res) => {
  const body = parse(checkoutSchema, req.body);
  const s = storeSettings();
  const phone = normalizePhone(body.phone);
  if (!isValidPhone(phone)) throw badRequest('Telefone/WhatsApp inválido.');
  if (body.delivery_method === 'entrega' && (!s.deliveryEnabled || !body.address)) throw badRequest(s.deliveryEnabled ? 'Informe o endereço de entrega.' : 'Entrega indisponível.');
  if (body.delivery_method === 'retirada' && !s.pickupEnabled) throw badRequest('Retirada na loja indisponível.');
  if (body.payment_mode === 'online' && !(paymentsConfigured() && s.onlinePaymentEnabled)) throw badRequest('Pagamento online ainda não está disponível.');
  if (body.payment_mode === 'whatsapp' && !s.whatsappSalesEnabled) throw badRequest('Venda por WhatsApp desativada.');
  if (body.payment_mode === 'loja' && !s.payInStoreEnabled) throw badRequest('Pagamento na loja desativado.');
  const id = cartId(req, res, false);
  if (!id) throw badRequest('Seu carrinho está vazio.');
  const order = createOrderFromCart(id, {
    name: body.name, phone, email: body.email || null, delivery_method: body.delivery_method,
    address: body.delivery_method === 'entrega' ? (body.address as Record<string, string>) : null, payment_mode: body.payment_mode, notes: body.notes, consent: true,
  });
  let checkoutUrl: string | null = null;
  let paymentError: string | null = null;
  if (body.payment_mode === 'online') {
    const r = await createCheckout(order.orderId);
    if ('url' in r) checkoutUrl = r.url;
    else paymentError = r.error;
  }
  const biz = getSetting<any>('business', {});
  if (biz.notifyOnOrder && biz.notifyEmail) void sendMail(biz.notifyEmail, `Novo pedido ${order.code}`, `Total: R$ ${(order.totals.total_cents / 100).toFixed(2)} — ${body.payment_mode}`);
  res.status(201).json({ code: order.code, checkoutUrl, paymentError });
});

publicRouter.get('/orders/:code', (req, res) => {
  const o = get('SELECT * FROM orders WHERE code = ?', String(req.params.code).toUpperCase());
  if (!o) throw notFound('Pedido não encontrado.');
  res.set('Cache-Control', 'no-store');
  res.json({
    code: o.code, status: o.status, payment_status: o.payment_status, payment_mode: o.payment_mode, delivery_method: o.delivery_method,
    subtotal_cents: o.subtotal_cents, discount_cents: o.discount_cents, shipping_cents: o.shipping_cents, total_cents: o.total_cents,
    created_at: o.created_at, customer_first_name: String(o.customer_name).split(' ')[0],
    items: all('SELECT name, variant_name, unit_price_cents, qty FROM order_items WHERE order_id = ?', o.id),
    onlinePaymentAvailable: paymentsConfigured(),
  });
});

publicRouter.post('/orders/:code/pay', rateLimit('pay', 6, 60_000), async (req, res) => {
  const o = get('SELECT id, status, payment_status, payment_mode FROM orders WHERE code = ?', String(req.params.code).toUpperCase());
  if (!o) throw notFound('Pedido não encontrado.');
  if (o.payment_status === 'aprovado' || o.status === 'cancelado' || o.payment_mode !== 'online') throw conflict('Este pedido não aceita pagamento online.');
  const r = await createCheckout(o.id);
  if ('error' in r) throw new HttpError(503, r.error);
  res.json({ checkoutUrl: r.url });
});

// Webhook do Mercado Pago: confirmação confiável via consulta direta à API do provedor
publicRouter.post('/webhooks/mercadopago', async (req, res) => {
  const dataId = String(req.body?.data?.id ?? req.query['data.id'] ?? req.query.id ?? '');
  const type = String(req.body?.type ?? req.query.type ?? req.query.topic ?? '');
  if (!dataId || !validSignature(req.headers, dataId)) return res.status(401).end();
  if (type === 'payment') {
    try {
      await handleMercadoPagoNotification(dataId);
    } catch (e) {
      console.error('[webhook] erro', (e as Error).message);
      return res.status(500).end(); // o provedor reenviará
    }
  }
  res.status(200).end();
});
