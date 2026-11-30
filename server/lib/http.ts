import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { z, ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError(400, msg, details);
export const notFound = (msg = 'Registro não encontrado.') => new HttpError(404, msg);
export const conflict = (msg: string) => new HttpError(409, msg);

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    const field = first?.path.join('.') || '';
    throw badRequest(field ? `Campo inválido (${field}): ${first.message}` : first?.message || 'Dados inválidos.', r.error.issues);
  }
  return r.data;
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, details: err.details });
  if (err instanceof ZodError) return res.status(400).json({ error: 'Dados inválidos.', details: err.issues });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Conteúdo muito grande.' });
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Arquivo acima do tamanho permitido.' });
  const msg = String(err?.message || '');
  if (msg.includes('SLOT_CONFLICT')) return res.status(409).json({ error: 'Este horário acabou de ser reservado. Escolha outro horário.' });
  if (err?.code === '23505' || msg.includes('UNIQUE constraint failed')) return res.status(409).json({ error: 'Já existe um registro com esses dados (valor duplicado).' });
  if (err?.code === '23514' || err?.code === '23502' || msg.includes('CHECK constraint failed')) return res.status(400).json({ error: 'Valores fora das regras permitidas.' });
  if (err?.code === '23503' || msg.includes('FOREIGN KEY constraint failed')) return res.status(409).json({ error: 'Registro vinculado a outros dados; não pode ser alterado/excluído.' });
  console.error('[erro]', err);
  res.status(500).json({ error: 'Erro interno. Tente novamente.' });
}

// ───── utilidades ─────
export const slugify = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 80) || 'item';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomCode(len = 8) {
  const bytes = crypto.randomBytes(len);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** Normaliza telefone brasileiro para apenas dígitos com DDI 55. */
export function normalizePhone(input: string): string {
  let d = input.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d;
}
export const isValidPhone = (d: string) => /^\d{12,13}$/.test(d) || (/^\d{8,15}$/.test(d) && !d.startsWith('55'));

export const bool = z.union([z.boolean(), z.number()]).transform((v) => (v ? 1 : 0));
export const cents = z.number().int().min(0).max(1_000_000_00);
export const optCents = z.number().int().min(0).max(1_000_000_00).nullable().optional();
export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data inválida');
export const urlOrEmpty = z
  .string()
  .max(2000)
  .refine((v) => v === '' || v.startsWith('/') || /^https?:\/\//i.test(v), 'URL deve começar com http(s):// ou /')
  .or(z.literal(''));

export function csv(rows: Record<string, unknown>[], columns: { key: string; label: string }[]) {
  const esc = (v: unknown) => {
    let s = v == null ? '' : String(v);
    if (/^[=+@]|^-(?![\d,.]+$)/.test(s)) s = "'" + s; // evita injeção de fórmulas em planilhas
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => esc(c.label)).join(';')];
  for (const r of rows) lines.push(columns.map((c) => esc(r[c.key])).join(';'));
  return '﻿' + lines.join('\r\n');
}

export const centsToBRL = (c: number) => (c / 100).toFixed(2).replace('.', ',');
