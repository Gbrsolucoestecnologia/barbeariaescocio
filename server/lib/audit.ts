import type { Request } from 'express';
import { run } from '../db/index.ts';
import { clientIp } from './auth.ts';

/** Registra uma atividade administrativa relevante. Nunca registra senhas ou tokens. */
export function audit(req: Request | null, action: string, entity?: string, entityId?: string | number | null, details?: unknown) {
  run(
    'INSERT INTO audit_logs (user_id, user_email, action, entity, entity_id, details, ip) VALUES (?, ?, ?, ?, ?, ?, ?)',
    req?.user?.id ?? null,
    req?.user?.email ?? null,
    action,
    entity ?? null,
    entityId == null ? null : String(entityId),
    details === undefined ? null : JSON.stringify(details),
    req ? clientIp(req) : null,
  );
}
