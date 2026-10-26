/**
 * Cria o primeiro administrador de forma segura no servidor.
 *
 *   ADMIN_EMAIL=...  ADMIN_INITIAL_PASSWORD=...  npm run bootstrap-admin
 *
 * - Grava apenas o hash (scrypt) da senha.
 * - Marca a conta para troca obrigatória de senha no primeiro acesso.
 * - Se a conta já existir, NÃO altera a senha (seguro para reexecutar em novas implantações).
 * - A senha nunca é impressa em log.
 */
import { get, openDb, run } from '../db/index.ts';
import { hashPassword } from '../lib/auth.ts';

const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = process.env.ADMIN_INITIAL_PASSWORD || '';

if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Defina ADMIN_EMAIL com um e-mail válido.');
  process.exit(1);
}

openDb();
const existing = get('SELECT id FROM users WHERE email = ?', email);
if (existing) {
  console.log(`Administrador ${email} já existe — senha mantida sem alterações.`);
  process.exit(0);
}
if (password.length < 8) {
  console.error('Defina ADMIN_INITIAL_PASSWORD (mínimo 8 caracteres) apenas para esta execução.');
  process.exit(1);
}
const id = run(
  "INSERT INTO users (name, email, password_hash, role_key, active, must_change_password) VALUES ('Administrador', ?, ?, 'admin', 1, 1)",
  email, hashPassword(password),
).id;
run("INSERT INTO audit_logs (action, entity, entity_id, details) VALUES ('usuario_inicial_criado', 'user', ?, ?)", String(id), JSON.stringify({ email }));
console.log(`Administrador ${email} criado. A troca de senha será exigida no primeiro acesso.`);
