import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.ts';
import { remoteStorage } from '../lib/storage.ts';
import { get, getSetting, nowIso, run, setSetting, tx } from './index.ts';
import { DEFAULT_ROLES } from '../lib/permissions.ts';
import { CONTENT_KEYS, DEFAULT_CONTENT, DEFAULT_SETTINGS } from '../lib/content-defaults.ts';

/**
 * Dados iniciais idempotentes: perfis, categorias, formas de pagamento, horários e o plano
 * "Combo Completo". Nenhum registro operacional (cliente, pedido, receita) é criado aqui.
 */
export function seed() {
  tx(() => {
    for (const role of DEFAULT_ROLES) {
      const exists = get('SELECT key FROM roles WHERE key = ?', role.key);
      if (!exists) {
        run('INSERT INTO roles (key, name, description) VALUES (?, ?, ?)', role.key, role.name, role.description);
        for (const p of role.permissions) run('INSERT INTO role_permissions (role_key, permission) VALUES (?, ?)', role.key, p);
      }
    }
    // O perfil admin sempre tem todas as permissões, inclusive as adicionadas em versões futuras
    const admin = DEFAULT_ROLES.find((r) => r.key === 'admin')!;
    for (const p of admin.permissions) run('INSERT OR IGNORE INTO role_permissions (role_key, permission) VALUES (?, ?)', 'admin', p);

    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      const current = getSetting<Record<string, unknown> | null>(key, null);
      // Mescla chaves novas sem sobrescrever o que o administrador já configurou
      setSetting(key, { ...value, ...(current ?? {}) });
    }

    const now = nowIso();
    for (const key of CONTENT_KEYS) {
      const row = get<{ draft: string; published: string }>('SELECT draft, published FROM site_content WHERE key = ?', key);
      const def = DEFAULT_CONTENT[key];
      if (!row) {
        const json = JSON.stringify(def);
        run('INSERT INTO site_content (key, draft, published, updated_at, published_at) VALUES (?, ?, ?, ?, ?)', key, json, json, now, now);
      } else {
        const merge = (s: string) => JSON.stringify({ ...def, ...JSON.parse(s) });
        run('UPDATE site_content SET draft = ?, published = ? WHERE key = ?', merge(row.draft), merge(row.published), key);
      }
    }

    if (getSetting('seeded', false)) return;

    // Segunda a sábado 09h–19h com pausa 12h–13h; domingo fechado (valores iniciais editáveis)
    for (let wd = 0; wd <= 6; wd++) {
      run('INSERT OR IGNORE INTO weekday_settings (weekday, is_open, slot_step_min, buffer_min, default_duration_min) VALUES (?, ?, 30, 0, 30)', wd, wd === 0 ? 0 : 1);
      if (wd !== 0) {
        run('INSERT INTO business_hours (weekday, start_min, end_min) VALUES (?, ?, ?)', wd, 9 * 60, 12 * 60);
        run('INSERT INTO business_hours (weekday, start_min, end_min) VALUES (?, ?, ?)', wd, 13 * 60, 19 * 60);
      }
    }

    const pro = run(
      `INSERT INTO professionals (name, title, bio, active, show_on_site, sort_order)
       VALUES ('Barbeiro principal', 'Barbeiro', 'Edite este profissional em Painel → Profissionais (nome, foto e apresentação).', 1, 0, 0)`,
    );

    const combo = run(
      `INSERT INTO services (name, slug, kind, finance_category, description, includes, price_cents, duration_min, featured, active, sort_order)
       VALUES ('Combo Completo', 'combo-completo', 'plano', 'Combos', 'O ritual completo: corte, barba e sobrancelha com acabamento na navalha.',
               ?, 3500, 60, 1, 1, 0)`,
      JSON.stringify(['Corte de cabelo', 'Barba', 'Sobrancelha']),
    );
    run('INSERT INTO service_professionals (service_id, professional_id) VALUES (?, ?)', combo.id, pro.id);

    const methods = ['Dinheiro', 'Pix', 'Cartão de débito', 'Cartão de crédito', 'Transferência', 'Outras modalidades'];
    methods.forEach((m, i) => run('INSERT OR IGNORE INTO payment_methods (name, sort_order) VALUES (?, ?)', m, i));

    const income = ['Cortes', 'Barba', 'Sobrancelha', 'Combos', 'Venda de produtos', 'Barber Shop', 'Outras receitas'];
    const expense = [
      'Aluguel', 'Água', 'Energia', 'Internet', 'Salários e comissões', 'Compra de mercadorias', 'Manutenção',
      'Marketing', 'Impostos', 'Taxas de pagamento', 'Estornos e reembolsos', 'Outras despesas',
    ];
    income.forEach((n) => run("INSERT OR IGNORE INTO finance_categories (type, name) VALUES ('receita', ?)", n));
    expense.forEach((n) => run("INSERT OR IGNORE INTO finance_categories (type, name) VALUES ('despesa', ?)", n));

    const barberCats = [
      'Máquinas de corte', 'Máquinas de acabamento', 'Tesouras', 'Navalhas', 'Pentes e escovas',
      'Produtos para barba', 'Cosméticos profissionais', 'Acessórios de trabalho', 'Outros produtos',
    ];
    const shopCats = ['Roupas', 'Cordões', 'Relógios', 'Pulseiras', 'Acessórios', 'Outros produtos'];
    const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    barberCats.forEach((n, i) => run("INSERT OR IGNORE INTO product_categories (store, name, slug, sort_order) VALUES ('barber', ?, ?, ?)", n, slug(n), i));
    shopCats.forEach((n, i) => run("INSERT OR IGNORE INTO product_categories (store, name, slug, sort_order) VALUES ('shop', ?, ?, ?)", n, slug(n), i));

    setSetting('seeded', true);
  });

  // Limpeza periódica de dados de sessão expirados
  run("DELETE FROM sessions WHERE expires_at < ? OR revoked_at IS NOT NULL AND revoked_at < ?", nowIso(), new Date(Date.now() - 30 * 864e5).toISOString());
}

/**
 * Logomarca oficial: se `brand/logo.(png|webp|jpg)` existir e nenhum logo estiver publicado,
 * copia o arquivo para os uploads e o publica. Nunca sobrescreve um logo já escolhido no painel.
 */
export function importBrandLogo() {
  const file = ['png', 'webp', 'jpg', 'jpeg'].map((e) => path.resolve('brand', `logo.${e}`)).find((f) => fs.existsSync(f));
  if (!file || remoteStorage()) return; // com Storage remoto a logo é enviada pelo script de migração
  const row = get<{ draft: string; published: string }>("SELECT draft, published FROM site_content WHERE key = 'brand'");
  if (!row) return;
  const pub = JSON.parse(row.published);
  if (pub.logoUrl) return;
  const ext = path.extname(file).slice(1).replace('jpeg', 'jpg');
  const dir = path.join(config.uploadsDir, 'brand');
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `logo-${Date.now().toString(36)}.${ext}`);
  fs.copyFileSync(file, dest);
  const url = `/uploads/brand/${path.basename(dest)}`;
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  run('INSERT INTO media (kind, url, original_name, mime, size) VALUES (?, ?, ?, ?, ?)', 'image', url, path.basename(file), mime, fs.statSync(dest).size);
  const draft = { ...JSON.parse(row.draft), logoUrl: url };
  run("UPDATE site_content SET draft = ?, published = ?, published_at = ? WHERE key = 'brand'", JSON.stringify(draft), JSON.stringify({ ...pub, logoUrl: url }), nowIso());
  console.log(`Logomarca importada de ${file}`);
}
