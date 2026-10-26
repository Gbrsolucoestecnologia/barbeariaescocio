import { Router } from 'express';
import { z } from 'zod';
import { all, get, nowIso, run, tx } from '../../db/index.ts';
import { audit } from '../../lib/audit.ts';
import { requirePerm } from '../../lib/auth.ts';
import { addPayment, categoryId, logEntry } from '../../lib/finance.ts';
import { badRequest, bool, cents, conflict, dateStr, notFound, optCents, parse, slugify, urlOrEmpty } from '../../lib/http.ts';
import { cancelOrder, logOrder, markOrderPaid, moveStock } from '../../lib/orders.ts';
import { todayLocal } from '../../lib/time.ts';

export const storeRouter = Router();
const storeEnum = z.enum(['barber', 'shop']);

// ───────── Categorias ─────────
storeRouter.get('/categories', requirePerm('products.manage', 'stock.manage', 'orders.manage'), (req, res) => {
  const store = req.query.store ? storeEnum.parse(req.query.store) : null;
  res.json(all(
    `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) products FROM product_categories c
     ${store ? 'WHERE c.store = ?' : ''} ORDER BY c.store, c.sort_order, c.name`, ...(store ? [store] : []),
  ));
});

const catSchema = z.object({ store: storeEnum, name: z.string().trim().min(2).max(60), description: z.string().max(300).default(''), active: bool.default(1) });

storeRouter.post('/categories', requirePerm('products.manage'), (req, res) => {
  const b = parse(catSchema, req.body);
  const id = run('INSERT INTO product_categories (store, name, slug, description, active, sort_order) VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order),0)+1 FROM product_categories WHERE store = ?))',
    b.store, b.name, slugify(b.name), b.description, b.active, b.store).id;
  audit(req, 'categoria_criada', 'category', id, b);
  res.status(201).json({ id });
});

storeRouter.put('/categories/:id', requirePerm('products.manage'), (req, res) => {
  const b = parse(catSchema, req.body);
  if (!run('UPDATE product_categories SET name = ?, slug = ?, description = ?, active = ? WHERE id = ?', b.name, slugify(b.name), b.description, b.active, Number(req.params.id)).changes) throw notFound();
  audit(req, 'categoria_editada', 'category', String(req.params.id), b);
  res.json({ ok: true });
});

storeRouter.delete('/categories/:id', requirePerm('products.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (get('SELECT 1 FROM products WHERE category_id = ?', id)) throw conflict('Há produtos nesta categoria. Mova-os ou desative a categoria.');
  if (!run('DELETE FROM product_categories WHERE id = ?', id).changes) throw notFound();
  audit(req, 'categoria_excluida', 'category', id);
  res.json({ ok: true });
});

storeRouter.post('/categories/reorder', requirePerm('products.manage'), (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.number().int()) }), req.body);
  tx(() => ids.forEach((id, i) => run('UPDATE product_categories SET sort_order = ? WHERE id = ?', i, id)));
  res.json({ ok: true });
});

// ───────── Produtos ─────────
const variantSchema = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(1).max(60),
  size: z.string().max(30).default(''),
  color: z.string().max(30).default(''),
  sku: z.string().max(40).nullable().optional(),
  price_cents: optCents,
  stock: z.number().int().min(0).max(100000),
  active: bool.default(1),
});

const productSchema = z.object({
  store: storeEnum,
  category_id: z.number().int().nullable(),
  name: z.string().trim().min(2).max(120),
  sku: z.string().trim().min(1).max(40),
  description: z.string().max(5000).default(''),
  additional_info: z.string().max(3000).default(''),
  brand: z.string().max(60).default(''),
  material: z.string().max(60).default(''),
  size: z.string().max(60).default(''),
  color: z.string().max(60).default(''),
  price_cents: cents,
  promo_price_cents: optCents,
  cost_cents: cents.default(0),
  stock: z.number().int().min(0).max(100000).default(0),
  low_stock_threshold: z.number().int().min(0).max(1000).default(3),
  featured: bool.default(0),
  active: bool.default(1),
  images: z.array(urlOrEmpty).max(15).default([]),
  main_image: z.number().int().min(0).default(0),
  variants: z.array(variantSchema).max(60).default([]),
});

storeRouter.get('/products', requirePerm('products.manage', 'stock.manage', 'orders.manage'), (req, res) => {
  const where: string[] = [];
  const params: any[] = [];
  if (req.query.store) { where.push('p.store = ?'); params.push(storeEnum.parse(req.query.store)); }
  if (req.query.category_id) { where.push('p.category_id = ?'); params.push(Number(req.query.category_id)); }
  if (req.query.q) { where.push('(p.name LIKE ? OR p.sku LIKE ? OR p.brand LIKE ?)'); params.push(...Array(3).fill(`%${req.query.q}%`)); }
  if (req.query.status === 'ativo') where.push('p.active = 1');
  if (req.query.status === 'inativo') where.push('p.active = 0');
  if (req.query.status === 'baixo') where.push('p.stock <= p.low_stock_threshold');
  if (req.query.status === 'promocao') where.push('p.promo_price_cents IS NOT NULL');
  const per = Math.min(200, Number(req.query.per) || 25);
  const page = Math.max(1, Number(req.query.page) || 1);
  const base = `FROM products p LEFT JOIN product_categories c ON c.id = p.category_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  const total = get<{ n: number }>(`SELECT COUNT(*) n ${base}`, ...params)!.n;
  const items = all(
    `SELECT p.*, c.name category_name,
       (SELECT url FROM product_images WHERE product_id = p.id ORDER BY is_main DESC, sort_order LIMIT 1) image,
       (SELECT COUNT(*) FROM product_images WHERE product_id = p.id) images_count,
       (SELECT COUNT(*) FROM product_variants WHERE product_id = p.id) variants_count
     ${base} ORDER BY p.sort_order, p.id DESC LIMIT ? OFFSET ?`, ...params, per, (page - 1) * per,
  );
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / per)) });
});

storeRouter.get('/products/:id', requirePerm('products.manage', 'stock.manage'), (req, res) => {
  const p = get('SELECT * FROM products WHERE id = ?', Number(req.params.id));
  if (!p) throw notFound();
  const images = all('SELECT url, is_main FROM product_images WHERE product_id = ? ORDER BY sort_order, id', p.id);
  res.json({
    ...p,
    images: images.map((i) => i.url),
    main_image: Math.max(0, images.findIndex((i) => i.is_main)),
    variants: all('SELECT * FROM product_variants WHERE product_id = ? ORDER BY sort_order, id', p.id),
    movements: all(`SELECT m.*, u.name user_name, v.name variant_name FROM stock_movements m LEFT JOIN users u ON u.id = m.user_id
                    LEFT JOIN product_variants v ON v.id = m.variant_id WHERE m.product_id = ? ORDER BY m.id DESC LIMIT 50`, p.id),
  });
});

function saveProduct(id: number | null, b: z.infer<typeof productSchema>, userId: number) {
  if (b.promo_price_cents != null && b.promo_price_cents >= b.price_cents) throw badRequest('O preço promocional deve ser menor que o preço de venda.');
  if (b.category_id) {
    const c = get('SELECT store FROM product_categories WHERE id = ?', b.category_id);
    if (!c || c.store !== b.store) throw badRequest('Categoria não pertence a esta loja.');
  }
  return tx(() => {
    let slug = slugify(b.name);
    if (get('SELECT 1 FROM products WHERE store = ? AND slug = ? AND id IS NOT ?', b.store, slug, id)) slug = `${slug}-${b.sku.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    const vals = [b.store, b.category_id, b.name, slug, b.sku, b.description, b.additional_info, b.brand, b.material, b.size, b.color,
      b.price_cents, b.promo_price_cents ?? null, b.cost_cents, b.low_stock_threshold, b.featured, b.active] as const;
    const hasVariants = b.variants.length > 0;
    if (id) {
      const before = get('SELECT stock FROM products WHERE id = ?', id)!;
      run(`UPDATE products SET store=?, category_id=?, name=?, slug=?, sku=?, description=?, additional_info=?, brand=?, material=?, size=?, color=?,
           price_cents=?, promo_price_cents=?, cost_cents=?, low_stock_threshold=?, featured=?, active=?, updated_at=? WHERE id = ?`, ...vals, nowIso(), id);
      // Estoque simples (sem variações): ajuste gera movimentação
      if (!hasVariants && b.stock !== before.stock && !get('SELECT 1 FROM product_variants WHERE product_id = ?', id)) {
        moveStock(id, null, b.stock - before.stock, 'ajuste', { notes: 'Ajuste pelo cadastro do produto', userId });
      }
    } else {
      id = run(`INSERT INTO products (store, category_id, name, slug, sku, description, additional_info, brand, material, size, color, price_cents,
           promo_price_cents, cost_cents, low_stock_threshold, featured, active, stock, sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,
           (SELECT COALESCE(MAX(sort_order),0)+1 FROM products WHERE store = ?))`, ...vals, b.store).id;
      if (!hasVariants && b.stock > 0) moveStock(id, null, b.stock, 'inicial', { cost: b.cost_cents, userId });
    }
    run('DELETE FROM product_images WHERE product_id = ?', id);
    b.images.filter(Boolean).forEach((url, i) => run('INSERT INTO product_images (product_id, url, is_main, sort_order) VALUES (?, ?, ?, ?)', id, url, i === b.main_image ? 1 : 0, i));
    // Variações: atualiza/insere/remove preservando o histórico de estoque
    const keep = new Set<number>();
    b.variants.forEach((v, i) => {
      const existing = v.id ? get('SELECT id, stock FROM product_variants WHERE id = ? AND product_id = ?', v.id, id) : undefined;
      if (existing) {
        run('UPDATE product_variants SET name=?, size=?, color=?, sku=?, price_cents=?, active=?, sort_order=? WHERE id = ?', v.name, v.size, v.color, v.sku ?? null, v.price_cents ?? null, v.active, i, existing.id);
        if (v.stock !== existing.stock) moveStock(id!, existing.id, v.stock - existing.stock, 'ajuste', { notes: 'Ajuste pelo cadastro', userId });
        keep.add(existing.id);
      } else {
        const vid = run('INSERT INTO product_variants (product_id, name, size, color, sku, price_cents, stock, active, sort_order) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)',
          id, v.name, v.size, v.color, v.sku ?? null, v.price_cents ?? null, v.active, i).id;
        if (v.stock > 0) moveStock(id!, vid, v.stock, 'inicial', { userId });
        keep.add(vid);
      }
    });
    for (const old of all('SELECT id FROM product_variants WHERE product_id = ?', id)) {
      if (!keep.has(old.id)) {
        if (get('SELECT 1 FROM order_items WHERE variant_id = ?', old.id)) run('UPDATE product_variants SET active = 0, stock = 0 WHERE id = ?', old.id);
        else run('DELETE FROM product_variants WHERE id = ?', old.id);
      }
    }
    if (hasVariants) run('UPDATE products SET stock = (SELECT COALESCE(SUM(stock),0) FROM product_variants WHERE product_id = ? AND active = 1) WHERE id = ?', id, id);
    return id!;
  });
}

storeRouter.post('/products', requirePerm('products.manage'), (req, res) => {
  const b = parse(productSchema, req.body);
  const id = saveProduct(null, b, req.user!.id);
  audit(req, 'produto_criado', 'product', id, { nome: b.name, loja: b.store, preco: b.price_cents });
  res.status(201).json({ id });
});

storeRouter.put('/products/:id', requirePerm('products.manage'), (req, res) => {
  const id = Number(req.params.id);
  const before = get('SELECT * FROM products WHERE id = ?', id);
  if (!before) throw notFound();
  const b = parse(productSchema, req.body);
  saveProduct(id, b, req.user!.id);
  const priceChanged = before.price_cents !== b.price_cents || (before.promo_price_cents ?? null) !== (b.promo_price_cents ?? null);
  audit(req, priceChanged ? 'preco_produto_alterado' : 'produto_editado', 'product', id,
    priceChanged ? { nome: b.name, de: before.price_cents, para: b.price_cents, promo_de: before.promo_price_cents, promo_para: b.promo_price_cents ?? null } : { nome: b.name });
  res.json({ ok: true });
});

storeRouter.patch('/products/:id/active', requirePerm('products.manage'), (req, res) => {
  const { active } = parse(z.object({ active: z.boolean() }), req.body);
  if (!run('UPDATE products SET active = ?, updated_at = ? WHERE id = ?', active ? 1 : 0, nowIso(), Number(req.params.id)).changes) throw notFound();
  audit(req, active ? 'produto_ativado' : 'produto_desativado', 'product', String(req.params.id));
  res.json({ ok: true });
});

storeRouter.delete('/products/:id', requirePerm('products.manage'), (req, res) => {
  const id = Number(req.params.id);
  const p = get('SELECT name FROM products WHERE id = ?', id);
  if (!p) throw notFound();
  if (get('SELECT 1 FROM order_items WHERE product_id = ?', id)) throw conflict('Produto já vendido: desative-o para preservar o histórico de pedidos.');
  run('DELETE FROM products WHERE id = ?', id);
  audit(req, 'produto_excluido', 'product', id, p);
  res.json({ ok: true });
});

storeRouter.post('/products/reorder', requirePerm('products.manage'), (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.number().int()) }), req.body);
  tx(() => ids.forEach((id, i) => run('UPDATE products SET sort_order = ? WHERE id = ?', i, id)));
  res.json({ ok: true });
});

// ───────── Estoque ─────────
const stockSchema = z.object({
  product_id: z.number().int(),
  variant_id: z.number().int().nullable().optional(),
  type: z.enum(['compra', 'ajuste', 'devolucao']),
  qty: z.number().int().refine((n) => n !== 0, 'quantidade não pode ser zero'),
  unit_cost_cents: optCents,
  notes: z.string().max(300).default(''),
  // compra de mercadoria pode gerar a despesa correspondente
  create_expense: z.boolean().default(false),
  expense: z.object({
    supplier: z.string().max(100).default(''),
    due_date: dateStr,
    paid: z.boolean().default(false),
    payment_method_id: z.number().int().nullable().optional(),
  }).optional(),
});

storeRouter.post('/stock/movements', requirePerm('stock.manage'), (req, res) => {
  const b = parse(stockSchema, req.body);
  if (b.type === 'compra' && b.qty < 0) throw badRequest('Compra deve ter quantidade positiva.');
  const p = get('SELECT * FROM products WHERE id = ?', b.product_id);
  if (!p) throw notFound('Produto não encontrado.');
  const hasVariants = get('SELECT 1 FROM product_variants WHERE product_id = ?', p.id);
  if (hasVariants && !b.variant_id) throw badRequest('Selecione a variação.');
  const result = tx(() => {
    moveStock(p.id, b.variant_id ?? null, b.qty, b.type, { cost: b.unit_cost_cents ?? null, notes: b.notes, userId: req.user!.id, type: 'manual' });
    if (b.type === 'compra' && b.unit_cost_cents != null) {
      // custo médio ponderado
      const newStock = get('SELECT stock FROM products WHERE id = ?', p.id)!.stock;
      const prevStock = newStock - b.qty;
      const avg = newStock > 0 ? Math.round((prevStock * p.cost_cents + b.qty * b.unit_cost_cents) / newStock) : b.unit_cost_cents;
      run('UPDATE products SET cost_cents = ? WHERE id = ?', avg, p.id);
    }
    let expenseId: number | null = null;
    if (b.type === 'compra' && b.create_expense && b.expense && b.unit_cost_cents) {
      const amount = b.unit_cost_cents * b.qty;
      expenseId = run(
        `INSERT INTO finance_entries (type, description, category_id, amount_cents, competence_date, due_date, origin_type, origin_id, supplier, created_by)
         VALUES ('despesa', ?, ?, ?, ?, ?, 'compra', ?, ?, ?)`,
        `Compra: ${b.qty}x ${p.name}`, categoryId('despesa', 'Compra de mercadorias'), amount, todayLocal(), b.expense.due_date, p.id, b.expense.supplier, req.user!.id,
      ).id;
      logEntry(expenseId, 'criado', req.user!.id, { origem: 'compra_mercadoria', produto: p.id });
      if (b.expense.paid) addPayment(expenseId, { amount_cents: amount, payment_method_id: b.expense.payment_method_id ?? null }, req.user!.id);
    }
    return { expenseId };
  });
  audit(req, 'estoque_movimentado', 'product', p.id, { tipo: b.type, qtd: b.qty, variacao: b.variant_id ?? null, despesa: result.expenseId });
  res.status(201).json({ ok: true, ...result });
});

storeRouter.get('/stock/movements', requirePerm('stock.manage', 'products.manage'), (req, res) => {
  const per = 50;
  const page = Math.max(1, Number(req.query.page) || 1);
  const where = req.query.product_id ? 'WHERE m.product_id = ?' : '';
  const params = req.query.product_id ? [Number(req.query.product_id)] : [];
  const total = get<{ n: number }>(`SELECT COUNT(*) n FROM stock_movements m ${where}`, ...params)!.n;
  res.json({
    items: all(`SELECT m.*, p.name product_name, p.store, v.name variant_name, u.name user_name FROM stock_movements m
                JOIN products p ON p.id = m.product_id LEFT JOIN product_variants v ON v.id = m.variant_id LEFT JOIN users u ON u.id = m.user_id
                ${where} ORDER BY m.id DESC LIMIT ? OFFSET ?`, ...params, per, (page - 1) * per),
    total, page, pages: Math.max(1, Math.ceil(total / per)),
  });
});

// ───────── Pedidos ─────────
storeRouter.get('/orders', requirePerm('orders.manage'), (req, res) => {
  const where: string[] = [];
  const params: any[] = [];
  if (req.query.status) { where.push('o.status = ?'); params.push(String(req.query.status)); }
  if (req.query.payment_status) { where.push('o.payment_status = ?'); params.push(String(req.query.payment_status)); }
  if (req.query.q) { where.push('(o.code LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ?)'); params.push(`%${String(req.query.q).toUpperCase()}%`, `%${req.query.q}%`, `%${String(req.query.q).replace(/\D/g, '') || '#'}%`); }
  if (req.query.from) { where.push('o.created_at >= ?'); params.push(String(req.query.from)); }
  if (req.query.to) { where.push('o.created_at < ?'); params.push(String(req.query.to) + 'T23:59:59.999Z'); }
  const per = 25;
  const page = Math.max(1, Number(req.query.page) || 1);
  const base = `FROM orders o ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  const total = get<{ n: number }>(`SELECT COUNT(*) n ${base}`, ...params)!.n;
  res.json({
    items: all(`SELECT o.*, (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) items_count ${base} ORDER BY o.id DESC LIMIT ? OFFSET ?`, ...params, per, (page - 1) * per),
    total, page, pages: Math.max(1, Math.ceil(total / per)),
  });
});

storeRouter.get('/orders/:id', requirePerm('orders.manage'), (req, res) => {
  const o = get('SELECT * FROM orders WHERE id = ?', Number(req.params.id));
  if (!o) throw notFound();
  res.json({
    ...o,
    address: o.address ? JSON.parse(o.address) : null,
    items: all('SELECT * FROM order_items WHERE order_id = ?', o.id),
    payments: all('SELECT id, provider, provider_ref, status, amount_cents, method, created_at FROM payments WHERE order_id = ? ORDER BY id', o.id),
    events: all('SELECT e.at, e.action, e.details, u.name user_name FROM order_events e LEFT JOIN users u ON u.id = e.user_id WHERE e.order_id = ? ORDER BY e.id', o.id),
  });
});

storeRouter.patch('/orders/:id/status', requirePerm('orders.manage'), (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['em_separacao', 'pronto', 'enviado', 'entregue']) }), req.body);
  const o = get('SELECT id, status, payment_status, payment_mode FROM orders WHERE id = ?', Number(req.params.id));
  if (!o) throw notFound();
  if (o.status === 'cancelado') throw conflict('Pedido cancelado.');
  if (status === 'entregue' && o.payment_status !== 'aprovado') throw conflict('Registre o pagamento antes de marcar como entregue.');
  run('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', status, nowIso(), o.id);
  logOrder(o.id, `status:${status}`, req.user!.id, { de: o.status });
  audit(req, 'pedido_status', 'order', o.id, { de: o.status, para: status });
  res.json({ ok: true });
});

/** Confirmação manual de pagamento (venda por WhatsApp ou na loja). Pagamentos online são confirmados pelo webhook. */
storeRouter.post('/orders/:id/mark-paid', requirePerm('orders.manage'), (req, res) => {
  const b = parse(z.object({ payment_method_id: z.number().int() }), req.body);
  const o = get('SELECT id, payment_mode FROM orders WHERE id = ?', Number(req.params.id));
  if (!o) throw notFound();
  if (o.payment_mode === 'online') throw conflict('Pedidos com pagamento online são confirmados automaticamente pelo provedor de pagamento.');
  const m = get('SELECT name FROM payment_methods WHERE id = ?', b.payment_method_id);
  if (!m) throw badRequest('Forma de pagamento inválida.');
  markOrderPaid(o.id, { provider: 'manual', method: m.name, payment_method_id: b.payment_method_id }, req.user!.id);
  audit(req, 'pedido_pago', 'order', o.id, { forma: m.name });
  res.json({ ok: true });
});

storeRouter.post('/orders/:id/cancel', requirePerm('orders.manage'), (req, res) => {
  const b = parse(z.object({ reason: z.string().trim().min(3, 'informe o motivo').max(300), refund_method_id: z.number().int().nullable().optional() }), req.body);
  const r = cancelOrder(Number(req.params.id), b.reason, req.user!.id, b.refund_method_id);
  audit(req, 'pedido_cancelado', 'order', String(req.params.id), { motivo: b.reason, reembolso: r.refunded });
  res.json({ ok: true, ...r });
});
