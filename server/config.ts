import fs from 'node:fs';
import path from 'node:path';

if (fs.existsSync('.env')) process.loadEnvFile('.env');

const env = process.env;

export const config = {
  port: Number(env.PORT || 3001),
  isProd: env.NODE_ENV === 'production',
  appUrl: (env.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
  databasePath: path.resolve(env.DATABASE_PATH || './data/escbarber.db'),
  uploadsDir: path.resolve(env.UPLOADS_DIR || './uploads'),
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
