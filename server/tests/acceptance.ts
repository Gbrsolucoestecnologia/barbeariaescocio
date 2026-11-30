/**
 * Testes de aceitação ponta a ponta (HTTP real, banco temporário isolado).
 *   npm test
 * Cobre os critérios de aceitação do projeto. Nada aqui toca o banco de desenvolvimento.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { spawn } from 'node:child_process';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'escossio-test-'));
// Postgres embutido (PGlite) em memória, num processo separado: a ponte síncrona do banco bloqueia esta thread
const PG_PORT = 54000 + Math.floor(Math.random() * 900);
const pgProc = spawn(process.execPath, ['--import', 'tsx', path.join(import.meta.dirname, '../scripts/pglite-server.ts'), String(PG_PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise<void>((ok, fail) => {
  pgProc.stdout!.on('data', (d) => String(d).includes('PGLITE_READY') && ok());
  pgProc.once('exit', (c) => fail(new Error(`PGlite saiu (${c})`)));
});
process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${PG_PORT}/postgres`;
process.env.SUPABASE_URL = '';
process.env.UPLOADS_DIR = path.join(tmp, 'uploads');
process.env.SMTP_HOST = '';
process.env.MP_ACCESS_TOKEN = '';
process.env.RATE_LIMIT_FACTOR = '50';

const { openDb, run, get, closeDb } = await import('../db/index.ts');
const { hashPassword } = await import('../lib/auth.ts');
const { createApp } = await import('../index.ts');
const { addDays, nowLocal, weekdayOf } = await import('../lib/time.ts');

openDb();
const ADMIN_EMAIL = 'admin@teste.local';
const ADMIN_PW = crypto.randomBytes(9).toString('base64url') + '9a';
run("INSERT INTO users (name, email, password_hash, role_key, must_change_password) VALUES ('Admin Teste', ?, ?, 'admin', 1)", ADMIN_EMAIL, hashPassword(ADMIN_PW));

const server = createApp().listen(0);
await new Promise((r) => server.once('listening', r));
const BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

// ───── cliente HTTP com cookies ─────
class Client {
  cookies = new Map<string, string>();
  async req(method: string, url: string, body?: unknown, opts: { csrf?: boolean; form?: FormData } = {}) {
    const headers: Record<string, string> = { Origin: BASE };
    if (opts.csrf !== false) headers['X-Requested-With'] = 'fetch';
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(BASE + url, { method, headers, body: opts.form ?? (body === undefined ? undefined : JSON.stringify(body)) });
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      this.cookies.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const text = await res.text();
    let data: any = text;
    try { data = JSON.parse(text); } catch { /* texto */ }
    return { status: res.status, data };
  }
  get = (u: string) => this.req('GET', u);
  post = (u: string, b?: unknown) => this.req('POST', u, b ?? {});
  put = (u: string, b?: unknown) => this.req('PUT', u, b ?? {});
  patch = (u: string, b?: unknown) => this.req('PATCH', u, b ?? {});
}

const results: { name: string; ok: boolean; info?: string }[] = [];
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, info: (e as Error).message });
  }
}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const eq = (a: unknown, b: unknown, msg: string) => expect(a === b, `${msg} (esperado ${JSON.stringify(b)}, obtido ${JSON.stringify(a)})`);

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
async function upload(c: Client, name: string) {
  const form = new FormData();
  form.append('files', new Blob([PNG], { type: 'image/png' }), name);
  const r = await c.req('POST', '/api/admin/media', undefined, { form });
  eq(r.status, 201, 'upload');
  return r.data[0].url as string;
}

const admin = new Client();
const visitor = new Client();
const tz = 'America/Sao_Paulo';
const today = nowLocal(tz).date;
/** Próxima data aberta (seg–sáb) a partir de amanhã. */
const nextOpenDay = (from = addDays(today, 1)) => { let d = from; while (weekdayOf(d) === 0) d = addDays(d, 1); return d; };

// ═════════ Autenticação e proteção do painel ═════════
await test('14. Painel protegido: sem sessão → 401, sem cabeçalho anti-CSRF → 403', async () => {
  eq((await visitor.get('/api/admin/dashboard')).status, 401, 'dashboard sem sessão');
  eq((await visitor.get('/api/admin/users')).status, 401, 'usuários sem sessão');
  eq((await admin.req('POST', '/api/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PW }, { csrf: false })).status, 403, 'login sem cabeçalho');
});

await test('Primeiro acesso exige troca de senha antes de liberar o painel', async () => {
  const r = await admin.post('/api/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PW });
  eq(r.status, 200, 'login');
  eq(r.data.mustChangePassword, true, 'flag de troca');
  eq((await admin.get('/api/admin/dashboard')).status, 403, 'painel bloqueado até trocar a senha');
  eq((await admin.post('/api/auth/change-password', { current: ADMIN_PW, next: 'curta' })).status, 400, 'senha fraca recusada');
  eq((await admin.post('/api/auth/change-password', { current: ADMIN_PW, next: 'NovaSenhaForte2026' })).status, 200, 'troca');
  eq((await admin.get('/api/admin/dashboard')).status, 200, 'painel liberado');
  const row = get<{ password_hash: string }>('SELECT password_hash FROM users WHERE email = ?', ADMIN_EMAIL)!;
  expect(row.password_hash.startsWith('scrypt$') && !row.password_hash.includes('NovaSenhaForte'), 'senha armazenada apenas como hash');
});

await test('Limite de tentativas de login (bloqueio após 5 falhas)', async () => {
  const bad = new Client();
  for (let i = 0; i < 5; i++) eq((await bad.post('/api/auth/login', { email: 'alvo@teste.local', password: 'errada' + i })).status, 401, `tentativa ${i + 1}`);
  eq((await bad.post('/api/auth/login', { email: 'alvo@teste.local', password: 'qualquer' })).status, 429, 'bloqueado');
});

// ═════════ Conteúdo e preços ═════════
await test('1. Administrador altera uma imagem e ela aparece na landing page (após publicar)', async () => {
  const url = await upload(admin, 'banner.png');
  const content = (await admin.get('/api/admin/site/content')).data.sections.hero.draft;
  eq((await admin.put('/api/admin/site/content/hero', { value: { ...content, bgImage: url } })).status, 200, 'salvar rascunho');
  expect((await visitor.get('/api/public/site')).data.content.hero.bgImage !== url, 'rascunho não pode aparecer antes de publicar');
  const prev = await admin.get('/api/public/site?preview=1');
  eq(prev.data.content.hero.bgImage, url, 'pré-visualização mostra o rascunho');
  eq((await visitor.get('/api/public/site?preview=1')).data.preview, false, 'visitante não acessa rascunho');
  eq((await admin.post('/api/admin/site/publish')).status, 200, 'publicar');
  eq((await visitor.get('/api/public/site')).data.content.hero.bgImage, url, 'imagem publicada');
  eq((await fetch(BASE + url)).status, 200, 'arquivo servido');
});

await test('2. Administrador altera o preço do Combo e o novo valor aparece publicamente', async () => {
  const site = (await visitor.get('/api/public/site')).data;
  const combo = site.services.find((s: any) => s.slug === 'combo-completo');
  eq(combo.price_cents, 3500, 'preço inicial R$ 35,00');
  const svc = (await admin.get('/api/admin/services')).data.find((s: any) => s.id === combo.id);
  const body = { ...svc, price_cents: 4500, professional_ids: svc.professionals.map((p: any) => p.id) };
  eq((await admin.put(`/api/admin/services/${combo.id}`, body)).status, 200, 'editar preço');
  eq((await visitor.get('/api/public/site')).data.services.find((s: any) => s.id === combo.id).price_cents, 4500, 'novo preço público');
  expect(get("SELECT 1 FROM audit_logs WHERE action = 'preco_servico_alterado'"), 'mudança de preço auditada');
});

let productId = 0;
let productSlug = '';
await test('3. Produto cadastrado com várias fotos exibe todas corretamente', async () => {
  const imgs = [await upload(admin, 'a.png'), await upload(admin, 'b.png'), await upload(admin, 'c.png')];
  const cat = (await admin.get('/api/admin/categories?store=shop')).data.find((c: any) => c.name === 'Relógios');
  const r = await admin.post('/api/admin/products', {
    store: 'shop', category_id: cat.id, name: 'Relógio Teste', sku: 'REL-001', description: 'Produto de teste', price_cents: 20000, promo_price_cents: 18000,
    cost_cents: 9000, stock: 5, images: imgs, main_image: 1, variants: [],
  });
  eq(r.status, 201, 'criar produto');
  productId = r.data.id;
  const p = await visitor.get('/api/public/store/shop/products/relogio-teste');
  eq(p.status, 200, 'página do produto');
  productSlug = p.data.slug;
  eq(p.data.images.length, 3, 'três imagens');
  eq(p.data.images[0], imgs[1], 'imagem principal primeiro');
  eq(p.data.final_price_cents, 18000, 'preço promocional');
  eq((await visitor.get('/api/public/store/barber/products/relogio-teste')).status, 404, 'lojas independentes');
});

// ═════════ Agendamento ═════════
let bookedSlot: { date: string; start: number } | null = null;
await test('4. Cliente agenda dentro dos próximos 30 dias', async () => {
  const days = (await visitor.get('/api/public/availability/days?service=1')).data;
  eq(days.days.length, 30, 'janela de 30 dias');
  eq(days.today, today, 'hoje no fuso da barbearia');
  const date = nextOpenDay();
  const av = (await visitor.get(`/api/public/availability?service=1&date=${date}`)).data;
  expect(av.slots.length > 0, 'há horários');
  expect(av.slots.every((s: any) => s.start + 60 <= 19 * 60), 'nenhum horário ultrapassa o fechamento (19h, serviço de 60 min)');
  expect(!av.slots.some((s: any) => s.start > 11 * 60 && s.start < 13 * 60), 'respeita a pausa do almoço');
  const r = await visitor.post('/api/public/appointments', { service_id: 1, date, start_min: av.slots[0].start, name: 'Cliente Teste', phone: '(11) 98888-7777', consent: true });
  eq(r.status, 201, 'agendamento criado');
  expect(/^[A-Z0-9]{8}$/.test(r.data.code), 'identificador do agendamento');
  eq(r.data.price_cents, 4500, 'preço atualizado no agendamento');
  bookedSlot = { date, start: av.slots[0].start };
  const ics = await fetch(`${BASE}/api/public/appointments/${r.data.code}/ics`);
  expect((await ics.text()).includes('BEGIN:VEVENT'), 'arquivo de calendário');
});

await test('5. Cliente não consegue agendar fora do expediente, em datas passadas, além de 30 dias ou em dia fechado', async () => {
  const date = nextOpenDay(addDays(today, 2));
  const base = { service_id: 1, name: 'Fora', phone: '11977776666', consent: true };
  eq((await visitor.post('/api/public/appointments', { ...base, date, start_min: 20 * 60 })).status, 409, 'após o fechamento');
  eq((await visitor.post('/api/public/appointments', { ...base, date, start_min: 18 * 60 + 30 })).status, 409, 'ultrapassaria o fechamento');
  eq((await visitor.post('/api/public/appointments', { ...base, date, start_min: 12 * 60 })).status, 409, 'na pausa do almoço');
  eq((await visitor.post('/api/public/appointments', { ...base, date: addDays(today, -1), start_min: 10 * 60 })).status, 400, 'data passada');
  eq((await visitor.post('/api/public/appointments', { ...base, date: addDays(today, 31), start_min: 10 * 60 })).status, 400, 'além de 30 dias');
  let sunday = addDays(today, 1);
  while (weekdayOf(sunday) !== 0) sunday = addDays(sunday, 1);
  eq((await visitor.post('/api/public/appointments', { ...base, date: sunday, start_min: 10 * 60 })).status, 409, 'domingo fechado');
  eq((await visitor.post('/api/public/appointments', { ...base, date, start_min: 10 * 60, consent: false })).status, 400, 'exige consentimento LGPD');
});

await test('6. Dois clientes não conseguem reservar simultaneamente o mesmo horário', async () => {
  const date = nextOpenDay(addDays(today, 3));
  const slot = (await visitor.get(`/api/public/availability?service=1&date=${date}`)).data.slots[2].start;
  const a = new Client(), b = new Client();
  const [r1, r2] = await Promise.all([
    a.post('/api/public/appointments', { service_id: 1, date, start_min: slot, name: 'Cliente A', phone: '11911112222', consent: true }),
    b.post('/api/public/appointments', { service_id: 1, date, start_min: slot, name: 'Cliente B', phone: '11933334444', consent: true }),
  ]);
  const codes = [r1.status, r2.status].sort();
  eq(codes.join(','), '201,409', 'exatamente uma reserva aceita');
  // Proteção no próprio banco (trigger), mesmo se a aplicação falhasse
  const appt = get<any>('SELECT * FROM appointments WHERE date = ? AND start_min = ?', date, slot)!;
  let blocked = false;
  try {
    run("INSERT INTO appointments (code, client_id, service_id, professional_id, service_name, date, start_min, end_min, price_cents) VALUES ('DUPLICAD', ?, 1, ?, 'x', ?, ?, ?, 0)",
      appt.client_id, appt.professional_id, date, slot + 30, slot + 90);
  } catch (e) {
    blocked = String((e as Error).message).includes('SLOT_CONFLICT');
  }
  expect(blocked, 'trigger do banco impede sobreposição parcial');
  const av = (await visitor.get(`/api/public/availability?service=1&date=${date}`)).data;
  expect(!av.slots.some((s: any) => s.start > slot - 60 && s.start < slot + 60), 'horário ocupado deixa de ser oferecido');
});

await test('7. Administrador fecha a agenda e novos horários deixam de ser oferecidos', async () => {
  const date = nextOpenDay(addDays(today, 4));
  expect((await visitor.get(`/api/public/availability?service=1&date=${date}`)).data.slots.length > 0, 'antes: há horários');
  const blk = await admin.post('/api/admin/schedule/blocks', { professional_id: null, type: 'feriado', start_date: date, end_date: date, start_min: null, end_min: null, reason: 'Teste' });
  eq(blk.status, 201, 'bloqueio criado');
  eq((await visitor.get(`/api/public/availability?service=1&date=${date}`)).data.slots.length, 0, 'depois: nenhum horário');
  eq((await visitor.post('/api/public/appointments', { service_id: 1, date, start_min: 10 * 60, name: 'Cliente Bloqueado', phone: '11955556666', consent: true })).status, 409, 'reserva recusada no servidor');
  // Bloqueio de horário parcial
  const d2 = nextOpenDay(addDays(today, 5));
  await admin.post('/api/admin/schedule/blocks', { professional_id: null, type: 'bloqueio', start_date: d2, end_date: d2, start_min: 14 * 60, end_min: 16 * 60, reason: '' });
  const s2 = (await visitor.get(`/api/public/availability?service=1&date=${d2}`)).data.slots.map((s: any) => s.start);
  expect(!s2.some((s: number) => s < 16 * 60 && s + 60 > 14 * 60), 'bloqueio parcial respeitado');
  // Suspensão geral
  const rules = (await admin.get('/api/admin/schedule')).data.rules;
  await admin.put('/api/admin/schedule/rules', { ...rules, suspended: true });
  const sus = (await visitor.get(`/api/public/availability?service=1&date=${nextOpenDay()}`)).data;
  eq(sus.slots.length, 0, 'suspensão remove todos os horários');
  expect((await visitor.get('/api/public/site')).data.booking.suspended, 'site informa suspensão');
  await admin.put('/api/admin/schedule/rules', { ...rules, suspended: false });
  // Reabrir
  await admin.req('DELETE', `/api/admin/schedule/blocks/${blk.data.id}`);
  expect((await visitor.get(`/api/public/availability?service=1&date=${date}`)).data.slots.length > 0, 'reaberta');
});

// ═════════ Usuários e permissões ═════════
const fin = new Client();
await test('8. Administrador cadastra novo usuário e define permissões', async () => {
  const r = await admin.post('/api/admin/users', { name: 'Financeiro Teste', email: 'fin@teste.local', role_key: 'financeiro', active: true, overrides: [{ permission: 'clients.view', granted: false }] });
  eq(r.status, 201, 'criar usuário');
  expect(typeof r.data.temporaryPassword === 'string', 'senha temporária gerada');
  eq((await fin.post('/api/auth/login', { email: 'fin@teste.local', password: r.data.temporaryPassword })).data.mustChangePassword, true, 'troca obrigatória');
  eq((await fin.post('/api/auth/change-password', { current: r.data.temporaryPassword, next: 'Contas2026xyz' })).status, 200, 'trocou');
  const me = (await fin.get('/api/auth/me')).data;
  expect(me.permissions.includes('finance.manage') && !me.permissions.includes('services.manage'), 'permissões do perfil');
});

await test('9. Usuário sem permissão não acessa funções restritas (verificado no servidor)', async () => {
  eq((await fin.get('/api/admin/clients')).status, 403, 'clientes');
  eq((await fin.post('/api/admin/services', { name: 'Hack', kind: 'servico', finance_category: 'Cortes', price_cents: 1, duration_min: 30 })).status, 403, 'criar serviço');
  eq((await fin.get('/api/admin/users')).status, 403, 'usuários');
  eq((await fin.put('/api/admin/site/content/brand', { value: { name: 'Hack' } })).status, 403, 'editar site');
  eq((await fin.get('/api/admin/finance/overview')).status, 200, 'financeiro permitido');
  const dash = (await fin.get('/api/admin/dashboard')).data;
  expect(!dash.appointments && !dash.store && dash.finance, 'dashboard só com blocos permitidos');
  // Barbeiro só vê a própria agenda
  const pro2 = (await admin.post('/api/admin/professionals', { name: 'Barbeiro Dois', active: true, show_on_site: false, commission_pct: 40, service_ids: [1] })).data.id;
  const ub = await admin.post('/api/admin/users', { name: 'Barbeiro Dois', email: 'b2@teste.local', role_key: 'barbeiro', professional_id: pro2, active: true, overrides: [] });
  const barber = new Client();
  await barber.post('/api/auth/login', { email: 'b2@teste.local', password: ub.data.temporaryPassword });
  await barber.post('/api/auth/change-password', { current: ub.data.temporaryPassword, next: 'Barbeiro2026x' });
  const list = (await barber.get('/api/admin/appointments?per=500')).data;
  eq(list.items.length, 0, 'barbeiro não vê agendamentos de outro profissional');
  const other = get<{ id: number }>('SELECT id FROM appointments LIMIT 1')!;
  eq((await barber.get(`/api/admin/appointments/${other.id}`)).status, 403, 'acesso direto bloqueado');
  expect(get("SELECT 1 FROM audit_logs WHERE action = 'usuario_criado'"), 'auditoria de usuários');
});

// ═════════ Vendas e financeiro ═════════
await test('10/11. Venda atualiza pedido, estoque e financeiro; previsto ≠ recebido', async () => {
  const shopper = new Client();
  eq((await shopper.post('/api/public/cart/items', { product_id: productId, qty: 2 })).status, 200, 'adicionar ao carrinho');
  eq((await shopper.post('/api/public/cart/items', { product_id: productId, qty: 10 })).status, 409, 'não excede estoque');
  const co = await shopper.post('/api/public/checkout', { name: 'Comprador Teste', phone: '11966665555', delivery_method: 'retirada', payment_mode: 'loja', consent: true });
  eq(co.status, 201, 'pedido criado');
  eq((await shopper.get('/api/public/cart')).data.items.length, 0, 'carrinho esvaziado');
  const order = get<any>('SELECT * FROM orders WHERE code = ?', co.data.code)!;
  eq(order.total_cents, 36000, 'total com preço promocional');
  eq(get<any>('SELECT stock FROM products WHERE id = ?', productId)!.stock, 3, 'estoque reservado');
  const income = get<any>("SELECT * FROM finance_entries WHERE origin_type = 'pedido' AND origin_id = ?", order.id)!;
  eq(income.status, 'pendente', 'receita a receber (prevista)');
  const { from, to } = { from: addDays(today, -1), to: addDays(today, 1) };
  let ov = (await fin.get(`/api/admin/finance/overview?from=${from}&to=${to}`)).data;
  eq(ov.realized.income_gross, 0, 'nada recebido antes do pagamento');
  expect(ov.receivable.v >= 36000, 'aparece em contas a receber');
  eq(ov.billed.sales, 36000, 'faturamento por competência');
  // Pagamento confirmado no painel (venda presencial)
  const pix = get<any>("SELECT id FROM payment_methods WHERE name = 'Pix'")!.id;
  eq((await admin.post(`/api/admin/orders/${order.id}/mark-paid`, { payment_method_id: pix })).status, 200, 'marcar pago');
  eq((await admin.post(`/api/admin/orders/${order.id}/mark-paid`, { payment_method_id: pix })).status, 200, 'repetir é idempotente');
  eq(get<any>('SELECT COUNT(*) n FROM finance_entries WHERE origin_type = ? AND origin_id = ?', 'pedido', order.id)!.n, 1, 'sem receita duplicada');
  eq(get<any>('SELECT status, payment_status FROM orders WHERE id = ?', order.id)!.payment_status, 'aprovado', 'pedido pago');
  ov = (await fin.get(`/api/admin/finance/overview?from=${from}&to=${to}`)).data;
  eq(ov.realized.income_gross, 36000, 'recebido após confirmação');
  // Cancelamento de pedido pago: estoque volta, estorno registrado sem apagar o original
  eq((await admin.post(`/api/admin/orders/${order.id}/cancel`, { reason: 'Teste de estorno' })).status, 200, 'cancelar');
  eq(get<any>('SELECT stock FROM products WHERE id = ?', productId)!.stock, 5, 'estoque devolvido');
  eq(get<any>('SELECT status FROM finance_entries WHERE id = ?', income.id)!.status, 'estornado', 'original preservado como estornado');
  expect(get("SELECT 1 FROM finance_entries WHERE reversal_of_id = ? AND type = 'despesa'", income.id), 'lançamento de reembolso vinculado');
  ov = (await fin.get(`/api/admin/finance/overview?from=${from}&to=${to}`)).data;
  eq(ov.realized.result, 0, 'resultado de caixa líquido zero após reembolso');
  eq(get<any>("SELECT COUNT(*) n FROM stock_movements WHERE ref_type = 'pedido' AND ref_id = ?", order.id)!.n, 2, 'movimentações de estoque rastreadas');
});

await test('Atendimento concluído e pago gera receita vinculada; agendamento futuro não é receita', async () => {
  const appt = get<any>("SELECT id, price_cents FROM appointments WHERE status = 'aguardando' ORDER BY id LIMIT 1")!;
  expect(!get("SELECT 1 FROM finance_entries WHERE origin_type = 'agendamento' AND origin_id = ?", appt.id), 'agendamento futuro não gera receita');
  const cash = get<any>("SELECT id FROM payment_methods WHERE name = 'Dinheiro'")!.id;
  eq((await admin.post(`/api/admin/appointments/${appt.id}/complete`, { paid: true, payment_method_id: cash })).status, 200, 'concluir');
  eq((await admin.post(`/api/admin/appointments/${appt.id}/complete`, { paid: true, payment_method_id: cash })).status, 200, 'concluir de novo');
  const rows = get<any>("SELECT COUNT(*) n, MAX(status) s FROM finance_entries WHERE origin_type = 'agendamento' AND origin_id = ?", appt.id)!;
  eq(rows.n, 1, 'uma única receita');
  eq(rows.s, 'pago', 'receita paga');
  // Pagamento parcial de despesa manual
  const cat = get<any>("SELECT id FROM finance_categories WHERE name = 'Aluguel'")!.id;
  const e = await fin.post('/api/admin/finance/entries', { type: 'despesa', description: 'Aluguel teste', category_id: cat, amount_cents: 100000, competence_date: today, due_date: today });
  const eid = e.data.ids[0];
  eq(get<any>('SELECT status FROM finance_entries WHERE id = ?', eid)!.status, 'pendente', 'cadastrada não é quitada');
  await fin.post(`/api/admin/finance/entries/${eid}/payments`, { amount_cents: 40000, paid_at: today });
  eq(get<any>('SELECT status FROM finance_entries WHERE id = ?', eid)!.status, 'parcial', 'pagamento parcial');
  eq((await fin.post(`/api/admin/finance/entries/${eid}/payments`, { amount_cents: 70000, paid_at: today })).status, 400, 'não paga além do saldo');
  const csv = await fetch(`${BASE}/api/admin/reports/despesas?format=csv`, { headers: { Cookie: [...fin.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } });
  expect((await csv.text()).includes('Aluguel'), 'exportação CSV');
});

await test('12. Alterações persistem após reabrir o banco (reinício do servidor)', async () => {
  closeDb();
  openDb();
  eq(get<any>("SELECT price_cents FROM services WHERE slug = 'combo-completo'")!.price_cents, 4500, 'preço persistido');
  eq((await visitor.get(`/api/public/store/shop/products/${productSlug}`)).data.images.length, 3, 'produto persistido');
  eq((await admin.get('/api/auth/me')).status, 200, 'sessão continua válida');
});

await test('SEO: sitemap, robots e bloqueio de indexação do painel', async () => {
  expect((await (await fetch(BASE + '/sitemap.xml')).text()).includes('/shop/relogio-teste'), 'sitemap com produtos');
  expect((await (await fetch(BASE + '/robots.txt')).text()).includes('Disallow: /admin'), 'robots');
});

await test('Postgres: todas as consultas de leitura do painel e do site executam sem erro', async () => {
  const from = addDays(today, -40), to = addDays(today, 40);
  const anyId = (t: string) => get<any>(`SELECT id FROM ${t} ORDER BY id LIMIT 1`)?.id ?? 1;
  const reports = ['receitas', 'despesas', 'resultado', 'vendas_produto', 'vendas_categoria', 'servicos', 'comissoes', 'atrasadas', 'estoque'];
  const urls = [
    `/api/admin/dashboard?from=${from}&to=${to}`, `/api/admin/appointments?from=${from}&to=${to}&q=Teste&order=desc`,
    `/api/admin/appointments/${anyId('appointments')}`, '/api/admin/services', '/api/admin/professionals', '/api/admin/schedule',
    '/api/admin/clients', '/api/admin/clients?filter=com_compras&sort=gasto', '/api/admin/clients?filter=com_atendimentos&sort=recente',
    '/api/admin/clients?filter=sem_retorno&sort=nome&q=5511', `/api/admin/clients/${anyId('clients')}`,
    '/api/admin/site', '/api/admin/site/content', '/api/admin/media', '/api/admin/media?kind=image', '/api/admin/gallery',
    '/api/admin/categories', '/api/admin/products?q=rel&status=ativos', `/api/admin/products/${anyId('products')}`,
    '/api/admin/stock/movements', `/api/admin/stock/movements?product_id=${anyId('products')}`,
    `/api/admin/orders?q=a&from=${from}&to=${to}`, `/api/admin/orders/${anyId('orders')}`,
    '/api/admin/finance/meta', `/api/admin/finance/overview?from=${from}&to=${to}`, `/api/admin/finance/cashflow?from=${from}&to=${to}`,
    `/api/admin/finance/cashflow?from=${from}&to=${to}&group=month`, `/api/admin/finance/entries?q=a&status=abertos&from=${from}&to=${to}`,
    `/api/admin/finance/entries/${anyId('finance_entries')}`, '/api/admin/reports',
    ...reports.map((k) => `/api/admin/reports/${k}?from=${from}&to=${to}`),
    '/api/admin/users', `/api/admin/users/${anyId('users')}/sessions`, '/api/admin/roles', '/api/admin/settings',
    '/api/admin/settings/timezones', `/api/admin/audit?q=a&from=${from}&to=${to}`,
    '/api/public/site', '/api/public/services', '/api/public/gallery', '/api/public/cart',
    '/api/public/store/shop/categories', '/api/public/store/shop/products?q=rel', `/api/public/store/shop/products/${productSlug}`,
  ];
  const failed: string[] = [];
  for (const u of urls) {
    const r = await admin.get(u);
    if (r.status >= 500) failed.push(`${u} → ${r.status}`);
  }
  expect(!failed.length, failed.join('; '));
});

server.close();
closeDb();
pgProc.kill();
fs.rmSync(tmp, { recursive: true, force: true });

let failed = 0;
for (const r of results) {
  console.log(`${r.ok ? '✔' : '✘'} ${r.name}${r.ok ? '' : `\n    → ${r.info}`}`);
  if (!r.ok) failed++;
}
console.log(`\n${results.length - failed}/${results.length} cenários aprovados`);
process.exit(failed ? 1 : 0);
