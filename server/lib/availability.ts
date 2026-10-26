import { all, get, getSetting } from '../db/index.ts';
import { DEFAULT_SETTINGS } from './content-defaults.ts';
import { addDays, diffDays, isValidDate, minToHHMM, nowLocal, timezone, weekdayOf } from './time.ts';

export const ACTIVE_STATUSES = ['aguardando', 'confirmado', 'concluido'] as const;
type Range = [number, number];

export const bookingRules = () => ({ ...DEFAULT_SETTINGS.booking, ...getSetting('booking', DEFAULT_SETTINGS.booking) });

export function eligibleProfessionals(serviceId: number): { id: number; name: string }[] {
  const linked = all<{ id: number; name: string }>(
    `SELECT p.id, p.name FROM professionals p JOIN service_professionals sp ON sp.professional_id = p.id
     WHERE sp.service_id = ? AND p.active = 1 ORDER BY p.sort_order, p.id`,
    serviceId,
  );
  if (linked.length) return linked;
  const anyLink = get('SELECT 1 FROM service_professionals WHERE service_id = ?', serviceId);
  if (anyLink) return []; // vinculado apenas a profissionais inativos
  return all('SELECT id, name FROM professionals WHERE active = 1 ORDER BY sort_order, id');
}

function intersect(a: Range[], b: Range[]): Range[] {
  const out: Range[] = [];
  for (const [s1, e1] of a) for (const [s2, e2] of b) {
    const s = Math.max(s1, s2), e = Math.min(e1, e2);
    if (e > s) out.push([s, e]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}

function subtract(ranges: Range[], cut: Range[]): Range[] {
  let cur = ranges;
  for (const [cs, ce] of cut) {
    const next: Range[] = [];
    for (const [s, e] of cur) {
      if (ce <= s || cs >= e) next.push([s, e]);
      else {
        if (cs > s) next.push([s, cs]);
        if (ce < e) next.push([ce, e]);
      }
    }
    cur = next;
  }
  return cur;
}

export function dayConfig(date: string) {
  const wd = weekdayOf(date);
  return get<{ is_open: number; slot_step_min: number; buffer_min: number }>('SELECT * FROM weekday_settings WHERE weekday = ?', wd)
    ?? { is_open: 0, slot_step_min: 30, buffer_min: 0 };
}

/** Intervalos de trabalho do profissional na data (já descontando bloqueios). Retorna também o motivo quando vazio. */
export function workingRanges(proId: number, date: string): { ranges: Range[]; reason?: string } {
  const wd = weekdayOf(date);
  const cfg = dayConfig(date);
  if (!cfg.is_open) return { ranges: [], reason: 'Fechado neste dia da semana.' };
  let ranges: Range[] = all<{ start_min: number; end_min: number }>(
    'SELECT start_min, end_min FROM business_hours WHERE weekday = ? ORDER BY start_min', wd,
  ).map((r) => [r.start_min, r.end_min]);

  const hasOwnHours = get('SELECT 1 FROM professional_hours WHERE professional_id = ?', proId);
  if (hasOwnHours) {
    const own: Range[] = all<{ start_min: number; end_min: number }>(
      'SELECT start_min, end_min FROM professional_hours WHERE professional_id = ? AND weekday = ? ORDER BY start_min', proId, wd,
    ).map((r) => [r.start_min, r.end_min]);
    ranges = intersect(ranges, own);
  }

  const blocks = all<{ start_min: number | null; end_min: number | null; type: string; reason: string }>(
    `SELECT start_min, end_min, type, reason FROM schedule_blocks
     WHERE start_date <= ? AND end_date >= ? AND (professional_id IS NULL OR professional_id = ?)`,
    date, date, proId,
  );
  const fullDay = blocks.find((b) => b.start_min == null);
  if (fullDay) return { ranges: [], reason: fullDay.type === 'feriado' ? 'Feriado — agenda fechada.' : 'Agenda fechada nesta data.' };
  ranges = subtract(ranges, blocks.map((b) => [b.start_min!, b.end_min!] as Range));
  return { ranges, reason: ranges.length ? undefined : 'Sem expediente nesta data.' };
}

function busyIntervals(proId: number, date: string, excludeId?: number): Range[] {
  return all<{ start_min: number; end_min: number }>(
    `SELECT start_min, end_min FROM appointments
     WHERE professional_id = ? AND date = ? AND status IN ('aguardando','confirmado','concluido') AND id IS NOT ?`,
    proId, date, excludeId ?? null,
  ).map((r) => [r.start_min, r.end_min]);
}

/** Verifica a janela de datas permitida para clientes. */
export function dateWindowError(date: string): string | null {
  if (!isValidDate(date)) return 'Data inválida.';
  const rules = bookingRules();
  const today = nowLocal(timezone()).date;
  const d = diffDays(today, date);
  if (d < 0) return 'Não é possível agendar em datas passadas.';
  if (d >= rules.windowDays) return `Agendamentos só podem ser feitos para os próximos ${rules.windowDays} dias.`;
  return null;
}

interface SlotOpts {
  excludeAppointmentId?: number;
  admin?: boolean; // painel: ignora janela/antecedência/suspensão, mas respeita expediente e conflitos
}

export function slotsForProfessional(proId: number, date: string, duration: number, opts: SlotOpts = {}): { slots: number[]; reason?: string } {
  const { ranges, reason } = workingRanges(proId, date);
  if (!ranges.length) return { slots: [], reason };
  const cfg = dayConfig(date);
  const rules = bookingRules();
  const now = nowLocal(timezone());
  const busy = busyIntervals(proId, date, opts.excludeAppointmentId);
  const minStart = !opts.admin && date === now.date ? now.minutes + rules.minNoticeMin : -1;
  const step = Math.max(5, cfg.slot_step_min);
  const buffer = cfg.buffer_min;
  const slots: number[] = [];
  for (const [rs, re] of ranges) {
    for (let t = rs; t + duration <= re; t += step) {
      if (t < minStart) continue;
      const conflict = busy.some(([bs, be]) => t < be + buffer && bs - buffer < t + duration);
      if (!conflict) slots.push(t);
    }
  }
  return { slots, reason: slots.length ? undefined : 'Sem horários livres nesta data.' };
}

export interface PublicSlot { start: number; label: string; professionalIds: number[] }

export function availability(serviceId: number, date: string, professionalId: number | null, opts: SlotOpts = {}) {
  const service = get<{ id: number; duration_min: number; active: number }>('SELECT id, duration_min, active FROM services WHERE id = ?', serviceId);
  if (!service || (!service.active && !opts.admin)) return { slots: [] as PublicSlot[], reason: 'Serviço indisponível.' };
  const rules = bookingRules();
  if (!opts.admin) {
    if (rules.suspended) return { slots: [], reason: rules.suspendedMessage || 'Agendamentos online suspensos no momento.', suspended: true };
    const err = dateWindowError(date);
    if (err) return { slots: [], reason: err };
  }
  let pros = eligibleProfessionals(serviceId);
  if (professionalId) pros = pros.filter((p) => p.id === professionalId);
  if (!pros.length) return { slots: [], reason: 'Nenhum profissional disponível para este serviço.' };

  const map = new Map<number, number[]>();
  let lastReason: string | undefined;
  for (const p of pros) {
    const r = slotsForProfessional(p.id, date, service.duration_min, opts);
    lastReason = r.reason ?? lastReason;
    for (const s of r.slots) map.set(s, [...(map.get(s) ?? []), p.id]);
  }
  const slots = [...map.entries()].sort((a, b) => a[0] - b[0]).map(([start, ids]) => ({ start, label: minToHHMM(start), professionalIds: ids }));
  return { slots, reason: slots.length ? undefined : lastReason || 'Sem horários disponíveis.' };
}

/** Resumo de disponibilidade por dia dentro da janela (para o calendário público). */
export function availableDays(serviceId: number, professionalId: number | null) {
  const rules = bookingRules();
  const today = nowLocal(timezone()).date;
  const days: { date: string; available: boolean; count: number }[] = [];
  for (let i = 0; i < rules.windowDays; i++) {
    const date = addDays(today, i);
    const r = availability(serviceId, date, professionalId);
    days.push({ date, available: r.slots.length > 0, count: r.slots.length });
  }
  return { today, windowDays: rules.windowDays, suspended: !!rules.suspended, suspendedMessage: rules.suspended ? rules.suspendedMessage : '', days };
}
