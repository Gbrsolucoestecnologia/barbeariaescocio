import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { all, get, getSetting, nowIso, run, setSetting, tx } from '../../db/index.ts';
import { config, paymentsConfigured, smtpConfigured } from '../../config.ts';
import { audit } from '../../lib/audit.ts';
import { hashPassword, requirePerm, revokeUserSessions, userPermissions } from '../../lib/auth.ts';
import { DEFAULT_SETTINGS } from '../../lib/content-defaults.ts';
import { badRequest, conflict, notFound, parse } from '../../lib/http.ts';
import { ALL_PERMISSIONS, PERMISSIONS, type Permission } from '../../lib/permissions.ts';

export const settingsRouter = Router();
const usersPerm = requirePerm('users.manage');

// ───────── Usuários ─────────
settingsRouter.get('/users', usersPerm, (_req, res) => {
  const users = all(
    `SELECT u.id, u.name, u.email, u.role_key, r.name role_name, u.professional_id, p.name professional_name, u.active, u.must_change_password,
       u.last_login_at, u.created_at,
       (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ?) active_sessions
     FROM users u JOIN roles r ON r.key = u.role_key LEFT JOIN professionals p ON p.id = u.professional_id ORDER BY u.name`, nowIso(),
  );
  res.json(users.map((u) => ({
    ...u,
    overrides: all('SELECT permission, granted FROM user_permissions WHERE user_id = ?', u.id),
    permissions: [...userPermissions(u.id, u.role_key)],
  })));
});

const userSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(120),
  role_key: z.string(),
  professional_id: z.number().int().nullable().optional(),
  active: z.boolean().default(true),
  overrides: z.array(z.object({ permission: z.string(), granted: z.boolean() })).default([]),
});

function validateUser(b: z.infer<typeof userSchema>) {
  if (!get('SELECT 1 FROM roles WHERE key = ?', b.role_key)) throw badRequest('Perfil inválido.');
  for (const o of b.overrides) if (!ALL_PERMISSIONS.includes(o.permission as Permission)) throw badRequest(`Permissão desconhecida: ${o.permission}`);
  if (b.professional_id && !get('SELECT 1 FROM professionals WHERE id = ?', b.professional_id)) throw badRequest('Profissional inválido.');
}

function adminCount(excludeId?: number) {
  return get<{ n: number }>("SELECT COUNT(*) n FROM users WHERE role_key = 'admin' AND active = 1 AND id IS NOT ?", excludeId ?? null)!.n;
}

/** Gera senha temporária forte; o usuário é obrigado a trocá-la no primeiro acesso. */
const tempPassword = () => crypto.randomBytes(9).toString('base64url') + '7a';

settingsRouter.post('/users', usersPerm, (req, res) => {
  const b = parse(userSchema, req.body);
  validateUser(b);
  const temp = tempPassword();
  const id = tx(() => {
    const id = run('INSERT INTO users (name, email, password_hash, role_key, professional_id, active, must_change_password) VALUES (?, ?, ?, ?, ?, ?, 1)',
      b.name, b.email, hashPassword(temp), b.role_key, b.professional_id ?? null, b.active ? 1 : 0).id;
    for (const o of b.overrides) run('INSERT INTO user_permissions (user_id, permission, granted) VALUES (?, ?, ?)', id, o.permission, o.granted ? 1 : 0);
    return id;
  });
  audit(req, 'usuario_criado', 'user', id, { email: b.email, perfil: b.role_key, excecoes: b.overrides });
  // A senha temporária é exibida uma única vez ao administrador; nunca é registrada em log
  res.status(201).json({ id, temporaryPassword: temp });
});

settingsRouter.put('/users/:id', usersPerm, (req, res) => {
  const id = Number(req.params.id);
  const before = get('SELECT * FROM users WHERE id = ?', id);
  if (!before) throw notFound();
  const b = parse(userSchema, req.body);
  validateUser(b);
  if (before.role_key === 'admin' && (b.role_key !== 'admin' || !b.active) && adminCount(id) === 0) throw conflict('O sistema precisa de pelo menos um administrador geral ativo.');
  if (id === req.user!.id && (!b.active || b.role_key !== before.role_key)) throw conflict('Você não pode desativar nem alterar o próprio perfil.');
  const overridesKey = (o: { permission: string; granted: boolean | number }[]) => o.map((x) => `${x.permission}:${x.granted ? 1 : 0}`).sort().join(',');
  const permsChanged = before.role_key !== b.role_key || overridesKey(all('SELECT permission, granted FROM user_permissions WHERE user_id = ?', id) as any) !== overridesKey(b.overrides);
  tx(() => {
    run('UPDATE users SET name = ?, email = ?, role_key = ?, professional_id = ?, active = ? WHERE id = ?', b.name, b.email, b.role_key, b.professional_id ?? null, b.active ? 1 : 0, id);
    run('DELETE FROM user_permissions WHERE user_id = ?', id);
    for (const o of b.overrides) run('INSERT INTO user_permissions (user_id, permission, granted) VALUES (?, ?, ?)', id, o.permission, o.granted ? 1 : 0);
    if (!b.active) revokeUserSessions(id);
  });
  audit(req, permsChanged ? 'usuario_permissoes_alteradas' : 'usuario_editado', 'user', id,
    { email: b.email, perfil_de: before.role_key, perfil_para: b.role_key, ativo: b.active, excecoes: b.overrides });
  res.json({ ok: true });
});

settingsRouter.post('/users/:id/reset-password', usersPerm, (req, res) => {
  const id = Number(req.params.id);
  const u = get('SELECT email FROM users WHERE id = ?', id);
  if (!u) throw notFound();
  const temp = tempPassword();
  run('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', hashPassword(temp), id);
  revokeUserSessions(id);
  audit(req, 'usuario_senha_redefinida', 'user', id, { email: u.email });
  res.json({ temporaryPassword: temp });
});

settingsRouter.post('/users/:id/revoke-sessions', usersPerm, (req, res) => {
  const id = Number(req.params.id);
  if (!get('SELECT 1 FROM users WHERE id = ?', id)) throw notFound();
  revokeUserSessions(id, id === req.user!.id ? req.user!.sessionId : undefined);
  audit(req, 'usuario_sessoes_revogadas', 'user', id);
  res.json({ ok: true });
});

settingsRouter.get('/users/:id/sessions', usersPerm, (req, res) => {
  res.json(all('SELECT created_at, last_seen_at, expires_at, ip, user_agent, revoked_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20', Number(req.params.id)));
});

// ───────── Perfis e permissões ─────────
settingsRouter.get('/roles', usersPerm, (_req, res) => {
  res.json({
    permissions: Object.entries(PERMISSIONS).map(([key, label]) => ({ key, label })),
    roles: all('SELECT * FROM roles ORDER BY rowid').map((r) => ({
      ...r,
      permissions: all('SELECT permission FROM role_permissions WHERE role_key = ?', r.key).map((p) => p.permission),
      users: get<{ n: number }>('SELECT COUNT(*) n FROM users WHERE role_key = ?', r.key)!.n,
    })),
  });
});

settingsRouter.put('/roles/:key', usersPerm, (req, res) => {
  const key = String(req.params.key);
  if (key === 'admin') throw conflict('O perfil Administrador geral sempre tem acesso completo.');
  if (!get('SELECT 1 FROM roles WHERE key = ?', key)) throw notFound();
  const { permissions } = parse(z.object({ permissions: z.array(z.string()) }), req.body);
  for (const p of permissions) if (!ALL_PERMISSIONS.includes(p as Permission)) throw badRequest(`Permissão desconhecida: ${p}`);
  const before = all('SELECT permission FROM role_permissions WHERE role_key = ?', key).map((p) => p.permission);
  tx(() => {
    run('DELETE FROM role_permissions WHERE role_key = ?', key);
    for (const p of permissions) run('INSERT INTO role_permissions (role_key, permission) VALUES (?, ?)', key, p);
  });
  audit(req, 'perfil_permissoes_alteradas', 'role', key, {
    adicionadas: permissions.filter((p) => !before.includes(p)), removidas: before.filter((p) => !permissions.includes(p)),
  });
  res.json({ ok: true });
});

// ───────── Configurações gerais ─────────
settingsRouter.get('/settings', requirePerm('settings.manage'), (_req, res) => {
  res.json({
    business: { ...DEFAULT_SETTINGS.business, ...getSetting('business', DEFAULT_SETTINGS.business) },
    store: { ...DEFAULT_SETTINGS.store, ...getSetting('store', DEFAULT_SETTINGS.store) },
    integrations: {
      payments: { provider: 'Mercado Pago', configured: paymentsConfigured(), webhookSecret: Boolean(config.mercadoPago.webhookSecret), webhookUrl: `${config.appUrl}/api/public/webhooks/mercadopago` },
      email: { configured: smtpConfigured(), host: config.smtp.host || null, from: config.smtp.from },
      appUrl: config.appUrl,
    },
  });
});

const tzList = Intl.supportedValuesOf('timeZone');

settingsRouter.put('/settings/business', requirePerm('settings.manage'), (req, res) => {
  const b = parse(z.object({
    timezone: z.string().refine((t) => tzList.includes(t), 'fuso horário inválido'),
    currency: z.enum(['BRL']),
    cancellationPolicy: z.string().max(1000),
    servicePolicy: z.string().max(1000),
    notifyEmail: z.string().email().or(z.literal('')),
    notifyOnBooking: z.boolean(),
    notifyOnOrder: z.boolean(),
  }), req.body);
  setSetting('business', { ...getSetting('business', DEFAULT_SETTINGS.business), ...b });
  audit(req, 'configuracoes_gerais_alteradas', 'settings', 'business', b);
  res.json({ ok: true });
});

settingsRouter.put('/settings/store', requirePerm('settings.manage', 'orders.manage'), (req, res) => {
  const b = parse(z.object({
    pickupEnabled: z.boolean(), deliveryEnabled: z.boolean(),
    deliveryFeeCents: z.number().int().min(0).max(100000), freeShippingAboveCents: z.number().int().min(0).max(10000000),
    deliveryNote: z.string().max(300), whatsappSalesEnabled: z.boolean(), payInStoreEnabled: z.boolean(), onlinePaymentEnabled: z.boolean(),
  }), req.body);
  if (!b.pickupEnabled && !b.deliveryEnabled) throw badRequest('Ative ao menos retirada ou entrega.');
  setSetting('store', { ...getSetting('store', DEFAULT_SETTINGS.store), ...b });
  audit(req, 'configuracoes_loja_alteradas', 'settings', 'store', b);
  res.json({ ok: true });
});

settingsRouter.get('/settings/timezones', requirePerm('settings.manage'), (_req, res) => res.json(tzList.filter((t) => t.startsWith('America/'))));

// ───────── Auditoria ─────────
settingsRouter.get('/audit', requirePerm('audit.view'), (req, res) => {
  const where: string[] = [];
  const params: any[] = [];
  if (String(req.query.q)) { where.push('(action LIKE ? OR user_email LIKE ? OR entity LIKE ? OR details LIKE ?)'); params.push(...Array(4).fill(`%${req.query.q}%`)); }
  if (req.query.user_id) { where.push('user_id = ?'); params.push(Number(req.query.user_id)); }
  if (String(req.query.from)) { where.push('at >= ?'); params.push(String(String(req.query.from))); }
  if (String(req.query.to)) { where.push('at <= ?'); params.push(String(String(req.query.to)) + 'T23:59:59.999Z'); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const per = 50;
  const page = Math.max(1, Number(req.query.page) || 1);
  const total = get<{ n: number }>(`SELECT COUNT(*) n FROM audit_logs ${w}`, ...params)!.n;
  res.json({ items: all(`SELECT * FROM audit_logs ${w} ORDER BY id DESC LIMIT ? OFFSET ?`, ...params, per, (page - 1) * per), total, page, pages: Math.max(1, Math.ceil(total / per)) });
});

// Minha conta: atualizar o próprio nome
settingsRouter.put('/me', (req, res) => {
  const { name } = parse(z.object({ name: z.string().trim().min(2).max(80) }), req.body);
  run('UPDATE users SET name = ? WHERE id = ?', name, req.user!.id);
  res.json({ ok: true });
});
