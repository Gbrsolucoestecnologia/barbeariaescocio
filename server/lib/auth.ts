import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { all, get, nowIso, run } from '../db/index.ts';
import { config } from '../config.ts';
import { HttpError } from './http.ts';
import type { Permission } from './permissions.ts';

// ───── Senhas (scrypt, sal aleatório por usuário) ─────
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [alg, N, r, p, saltB64, hashB64] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(actual, expected);
}

const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString('hex'));
/** Executa uma verificação mesmo quando o usuário não existe, para não revelar e-mails válidos pelo tempo de resposta. */
export const burnVerify = (pw: string) => void verifyPassword(pw, DUMMY_HASH);

export function passwordProblems(pw: string, email?: string): string | null {
  if (pw.length < 10) return 'A senha deve ter pelo menos 10 caracteres.';
  if (!/[a-z]/i.test(pw) || !/\d/.test(pw)) return 'A senha deve conter letras e números.';
  if (email && pw.toLowerCase().includes(email.split('@')[0].toLowerCase())) return 'A senha não pode conter o seu e-mail.';
  return null;
}

export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

// ───── Limite de tentativas ─────
const WINDOW_MIN = 15;
const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 20;

export function loginLocked(email: string, ip: string): boolean {
  const since = new Date(Date.now() - WINDOW_MIN * 60_000).toISOString();
  const byEmail = get<{ n: number }>('SELECT COUNT(*) n FROM login_attempts WHERE email = ? AND success = 0 AND at > ?', email.toLowerCase(), since)!.n;
  const byIp = get<{ n: number }>('SELECT COUNT(*) n FROM login_attempts WHERE ip = ? AND success = 0 AND at > ?', ip, since)!.n;
  return byEmail >= MAX_PER_EMAIL || byIp >= MAX_PER_IP;
}

export function recordAttempt(email: string, ip: string, success: boolean) {
  run('INSERT INTO login_attempts (email, ip, success, at) VALUES (?, ?, ?, ?)', email.toLowerCase(), ip, success ? 1 : 0, nowIso());
  if (success) run('DELETE FROM login_attempts WHERE email = ? AND success = 0', email.toLowerCase());
}

// ───── Sessões ─────
export function createSession(userId: number, req: Request, res: Response) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const expires = new Date(now.getTime() + config.session.ttlHours * 3600_000);
  run(
    'INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
    sha256(token), userId, now.toISOString(), expires.toISOString(), now.toISOString(), clientIp(req), String(req.headers['user-agent'] || '').slice(0, 200),
  );
  res.cookie(config.session.cookie, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    path: '/',
    maxAge: config.session.ttlHours * 3600_000,
  });
}

export function destroySession(req: Request, res: Response) {
  const token = readCookie(req, config.session.cookie);
  if (token) run('UPDATE sessions SET revoked_at = ? WHERE id = ?', nowIso(), sha256(token));
  res.clearCookie(config.session.cookie, { path: '/' });
}

export function revokeUserSessions(userId: number, exceptSessionId?: string) {
  run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS NOT ?', nowIso(), userId, exceptSessionId ?? null);
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
}

export const clientIp = (req: Request) => (req.ip || req.socket.remoteAddress || 'desconhecido').replace('::ffff:', '');

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role_key: string;
  role_name: string;
  professional_id: number | null;
  must_change_password: number;
  permissions: Set<Permission>;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function userPermissions(userId: number, roleKey: string): Set<Permission> {
  const set = new Set(all<{ permission: Permission }>('SELECT permission FROM role_permissions WHERE role_key = ?', roleKey).map((r) => r.permission));
  for (const o of all<{ permission: Permission; granted: number }>('SELECT permission, granted FROM user_permissions WHERE user_id = ?', userId)) {
    if (o.granted) set.add(o.permission);
    else set.delete(o.permission);
  }
  return set;
}

/** Carrega o usuário da sessão (se houver). Não bloqueia. */
export function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = readCookie(req, config.session.cookie);
  if (token) {
    const sid = sha256(token);
    const row = get(
      `SELECT s.id sid, s.expires_at, s.last_seen_at, u.id, u.name, u.email, u.role_key, r.name role_name, u.professional_id, u.must_change_password, u.active
       FROM sessions s JOIN users u ON u.id = s.user_id JOIN roles r ON r.key = u.role_key
       WHERE s.id = ? AND s.revoked_at IS NULL`,
      sid,
    );
    if (row && row.active && row.expires_at > nowIso()) {
      req.user = {
        id: row.id, name: row.name, email: row.email, role_key: row.role_key, role_name: row.role_name,
        professional_id: row.professional_id, must_change_password: row.must_change_password,
        permissions: userPermissions(row.id, row.role_key), sessionId: sid,
      };
      if (Date.now() - Date.parse(row.last_seen_at) > 60_000) run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', nowIso(), sid);
    }
  }
  next();
}

/** Exige sessão válida e senha já trocada. */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, 'Sessão expirada. Faça login novamente.'));
  if (req.user.must_change_password) return next(new HttpError(403, 'Troque sua senha para continuar.', { code: 'MUST_CHANGE_PASSWORD' }));
  next();
}

export function can(req: Request, ...perms: Permission[]) {
  return Boolean(req.user && perms.some((p) => req.user!.permissions.has(p)));
}

/** Exige ao menos uma das permissões informadas. */
export const requirePerm = (...perms: Permission[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!can(req, ...perms)) return next(new HttpError(403, 'Você não tem permissão para esta ação.'));
  next();
};

/** Protege rotas mutáveis contra CSRF: exige mesma origem e cabeçalho customizado. */
export function sameOrigin(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.headers['x-requested-with'] !== 'fetch') return next(new HttpError(403, 'Requisição recusada.'));
  const origin = req.headers.origin;
  if (origin) {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    try {
      const o = new URL(origin);
      const allowed = o.host === host || origin === config.appUrl;
      if (!allowed) return next(new HttpError(403, 'Origem não permitida.'));
    } catch {
      return next(new HttpError(403, 'Origem inválida.'));
    }
  }
  next();
}
