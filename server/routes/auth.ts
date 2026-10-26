import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { get, nowIso, run } from '../db/index.ts';
import { config, smtpConfigured } from '../config.ts';
import { audit } from '../lib/audit.ts';
import {
  burnVerify, clientIp, createSession, destroySession, hashPassword, loginLocked, passwordProblems, recordAttempt,
  revokeUserSessions, sha256, verifyPassword,
} from '../lib/auth.ts';
import { HttpError, badRequest, parse } from '../lib/http.ts';
import { sendMail } from '../lib/mailer.ts';

export const authRouter = Router();

authRouter.post('/login', (req, res) => {
  const { email, password } = parse(z.object({ email: z.string().trim().toLowerCase().email().max(120), password: z.string().min(1).max(200) }), req.body);
  const ip = clientIp(req);
  if (loginLocked(email, ip)) throw new HttpError(429, 'Muitas tentativas de login. Aguarde 15 minutos e tente novamente.');
  const user = get('SELECT id, email, password_hash, active, must_change_password FROM users WHERE email = ?', email);
  if (!user) burnVerify(password);
  const ok = Boolean(user && user.active && verifyPassword(password, user.password_hash));
  recordAttempt(email, ip, ok);
  if (!ok) {
    run('INSERT INTO audit_logs (user_email, action, ip) VALUES (?, ?, ?)', email, 'login_falhou', ip);
    throw new HttpError(401, 'E-mail ou senha inválidos.');
  }
  createSession(user!.id, req, res);
  run('UPDATE users SET last_login_at = ? WHERE id = ?', nowIso(), user!.id);
  run('INSERT INTO audit_logs (user_id, user_email, action, ip) VALUES (?, ?, ?, ?)', user!.id, user!.email, 'login', ip);
  res.json({ ok: true, mustChangePassword: !!user!.must_change_password });
});

authRouter.post('/logout', (req, res) => {
  if (req.user) audit(req, 'logout');
  destroySession(req, res);
  res.json({ ok: true });
});

authRouter.get('/me', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!req.user) return res.status(401).json({ error: 'Não autenticado.' });
  const u = req.user;
  res.json({
    id: u.id, name: u.name, email: u.email, role: u.role_key, role_name: u.role_name, professional_id: u.professional_id,
    must_change_password: !!u.must_change_password, permissions: [...u.permissions],
  });
});

authRouter.post('/change-password', (req, res) => {
  if (!req.user) throw new HttpError(401, 'Sessão expirada.');
  const { current, next } = parse(z.object({ current: z.string().min(1).max(200), next: z.string().min(1).max(200) }), req.body);
  const row = get('SELECT password_hash FROM users WHERE id = ?', req.user.id)!;
  if (!verifyPassword(current, row.password_hash)) throw badRequest('Senha atual incorreta.');
  if (current === next) throw badRequest('A nova senha deve ser diferente da atual.');
  const problem = passwordProblems(next, req.user.email);
  if (problem) throw badRequest(problem);
  run('UPDATE users SET password_hash = ?, must_change_password = 0, password_changed_at = ? WHERE id = ?', hashPassword(next), nowIso(), req.user.id);
  revokeUserSessions(req.user.id, req.user.sessionId); // encerra as demais sessões
  audit(req, 'senha_alterada', 'user', req.user.id);
  res.json({ ok: true });
});

const RESET_TTL_MIN = 30;

authRouter.post('/forgot', async (req, res) => {
  const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email().max(120) }), req.body);
  const ip = clientIp(req);
  if (loginLocked(email, ip)) throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos.');
  recordAttempt(email, ip, false); // conta para o limite, evitando abuso do envio de e-mails
  const user = get('SELECT id, email, active FROM users WHERE email = ?', email);
  if (user?.active && smtpConfigured()) {
    const token = crypto.randomBytes(32).toString('base64url');
    run('INSERT INTO password_resets (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)',
      user.id, sha256(token), new Date(Date.now() + RESET_TTL_MIN * 60_000).toISOString(), nowIso());
    await sendMail(user.email, 'Redefinição de senha — painel administrativo',
      `Recebemos um pedido para redefinir sua senha.\n\nAcesse em até ${RESET_TTL_MIN} minutos:\n${config.appUrl}/admin/redefinir-senha?token=${token}\n\nSe não foi você, ignore este e-mail.`);
    run('INSERT INTO audit_logs (user_id, user_email, action, ip) VALUES (?, ?, ?, ?)', user.id, user.email, 'recuperacao_senha_solicitada', ip);
  }
  // Resposta idêntica em todos os casos (não revela se o e-mail existe)
  res.json({
    ok: true,
    emailEnabled: smtpConfigured(),
    message: smtpConfigured()
      ? 'Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.'
      : 'O envio de e-mails não está configurado. Peça a um administrador para redefinir sua senha no painel.',
  });
});

authRouter.post('/reset', (req, res) => {
  const { token, password } = parse(z.object({ token: z.string().min(20).max(200), password: z.string().min(1).max(200) }), req.body);
  const row = get('SELECT r.id, r.user_id, r.expires_at, r.used_at, u.email FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash = ?', sha256(token));
  if (!row || row.used_at || row.expires_at < nowIso()) throw badRequest('Link inválido ou expirado. Solicite novamente.');
  const problem = passwordProblems(password, row.email);
  if (problem) throw badRequest(problem);
  run('UPDATE users SET password_hash = ?, must_change_password = 0, password_changed_at = ? WHERE id = ?', hashPassword(password), nowIso(), row.user_id);
  run('UPDATE password_resets SET used_at = ? WHERE id = ?', nowIso(), row.id);
  revokeUserSessions(row.user_id);
  run('INSERT INTO audit_logs (user_id, user_email, action, ip) VALUES (?, ?, ?, ?)', row.user_id, row.email, 'senha_redefinida', clientIp(req));
  res.json({ ok: true });
});
