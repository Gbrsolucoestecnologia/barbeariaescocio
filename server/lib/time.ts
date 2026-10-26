import { getSetting } from '../db/index.ts';

export function timezone(): string {
  return getSetting<{ timezone: string }>('business', { timezone: 'America/Sao_Paulo' }).timezone || 'America/Sao_Paulo';
}

function parts(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second };
}

/** Data (YYYY-MM-DD) e minutos do dia atuais no fuso da barbearia. */
export function nowLocal(tz = timezone(), at = new Date()) {
  const p = parts(at, tz);
  const date = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  return { date, minutes: p.h * 60 + p.mi };
}

export const todayLocal = (tz = timezone()) => nowLocal(tz).date;

export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const weekdayOf = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay();

export const isValidDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

export const diffDays = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);

/** Converte data + minutos locais do fuso para um instante UTC. */
export function localToUtc(date: string, minutes: number, tz = timezone()): Date {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
  let ts = guess;
  for (let i = 0; i < 2; i++) {
    const p = parts(new Date(ts), tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
    ts = guess - (asUtc - ts);
  }
  return new Date(ts);
}

/** Converte um instante ISO para a data local do fuso (para agrupar por dia). */
export const isoToLocalDate = (iso: string, tz = timezone()) => nowLocal(tz, new Date(iso)).date;

export const minToHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const hhmmToMin = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};

export function monthRange(date: string) {
  const start = date.slice(0, 8) + '01';
  const d = new Date(start + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return { from: start, to: d.toISOString().slice(0, 10) };
}
