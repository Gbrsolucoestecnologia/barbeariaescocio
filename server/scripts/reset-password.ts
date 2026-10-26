/**
 * Recuperação de acesso pelo servidor (quando não há SMTP e nenhum administrador consegue entrar).
 *
 *   EMAIL=...  NEW_PASSWORD=...  npm run reset-password
 *
 * Define uma senha temporária (somente o hash é salvo), exige troca no próximo login e encerra as sessões.
 */
import { get, nowIso, openDb, run } from '../db/index.ts';
import { hashPassword } from '../lib/auth.ts';

const email = (process.env.EMAIL || '').trim().toLowerCase();
const password = process.env.NEW_PASSWORD || '';
if (!email || password.length < 8) {
  console.error('Uso: EMAIL=usuario@dominio NEW_PASSWORD=<temporária, 8+ caracteres> npm run reset-password');
  process.exit(1);
}
openDb();
const u = get('SELECT id FROM users WHERE email = ?', email);
if (!u) {
  console.error('Usuário não encontrado.');
  process.exit(1);
}
run('UPDATE users SET password_hash = ?, must_change_password = 1, active = 1 WHERE id = ?', hashPassword(password), u.id);
run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', nowIso(), u.id);
run('DELETE FROM login_attempts WHERE email = ?', email);
run("INSERT INTO audit_logs (action, entity, entity_id, details) VALUES ('senha_redefinida_servidor', 'user', ?, ?)", String(u.id), JSON.stringify({ email }));
console.log(`Senha temporária definida para ${email}. A troca será exigida no próximo login.`);
