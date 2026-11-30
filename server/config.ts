import fs from 'node:fs';
import path from 'node:path';

if (fs.existsSync('.env')) process.loadEnvFile('.env');

const env = process.env;

export const config = {
  port: Number(env.PORT || 3001),
  isProd: env.NODE_ENV === 'production',
  appUrl: (env.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
  // Sem DATABASE_URL em desenvolvimento usa o Postgres local embutido (PGlite) iniciado por `npm run dev`
  // DATABASE_PASSWORD (opcional) substitui o marcador da URL copiada do Supabase, já com a codificação de caracteres especiais
  databaseUrl: (env.DATABASE_URL || (env.NODE_ENV === 'production' ? '' : 'postgres://postgres@127.0.0.1:54329/postgres'))
    .replace('[YOUR-DATABASE-PASSWORD]', encodeURIComponent(env.DATABASE_PASSWORD || '')),
  databaseSchema: env.DATABASE_SCHEMA || '', // esquema próprio num projeto compartilhado; vazio = public
  uploadsDir: path.resolve(env.UPLOADS_DIR || './uploads'),
  // Supabase Storage: quando configurado, os uploads vão para o bucket em vez da pasta local
  supabase: {
    url: (env.SUPABASE_URL || '').replace(/\/$/, ''),
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
    bucket: env.SUPABASE_BUCKET || 'uploads',
  },
  trustProxy: env.TRUST_PROXY === '1',
  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.SMTP_FROM || 'no-reply@localhost',
  },
  mercadoPago: {
    accessToken: env.MP_ACCESS_TOKEN || '',
    webhookSecret: env.MP_WEBHOOK_SECRET || '',
  },
  session: {
    cookie: 'eb_sid',
    ttlHours: 12,
  },
};

export const smtpConfigured = () => Boolean(config.smtp.host && config.smtp.user);
export const paymentsConfigured = () => Boolean(config.mercadoPago.accessToken);
