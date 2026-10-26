const brlFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const brl = (cents: number | null | undefined) => brlFmt.format((cents ?? 0) / 100);

/** "35,00" → 3500 ; aceita "1.234,56", "1234.56", "35" */
export function parseBRL(input: string): number | null {
  const s = input.trim().replace(/[R$\s]/g, '');
  if (!s) return null;
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}
export const centsToInput = (c: number | null | undefined) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','));

export const WEEKDAYS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
export const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function fmtDate(date: string | null | undefined, opts: 'short' | 'long' | 'weekday' = 'short') {
  if (!date) return '—';
  const d = new Date(date.length === 10 ? date + 'T12:00:00Z' : date);
  if (opts === 'long') return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: date.length === 10 ? 'UTC' : undefined });
  if (opts === 'weekday') return d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: date.length === 10 ? 'UTC' : undefined });
  return d.toLocaleDateString('pt-BR', { timeZone: date.length === 10 ? 'UTC' : undefined });
}

export const fmtDateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

export const minToHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const hhmmToMin = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
};

export function fmtPhone(digits: string | null | undefined) {
  if (!digits) return '';
  const d = digits.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return digits;
}

export function maskPhone(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export const waLink = (number: string, text = '') => {
  const d = number.replace(/\D/g, '');
  const full = d.length === 10 || d.length === 11 ? '55' + d : d;
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};

export const addDays = (date: string, n: number) => {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function monthBounds(date: string) {
  const from = date.slice(0, 8) + '01';
  const d = new Date(from + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return { from, to: d.toISOString().slice(0, 10) };
}

export const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const APPT_STATUS: Record<string, { label: string; tone: string }> = {
  aguardando: { label: 'Aguardando', tone: 'warn' },
  confirmado: { label: 'Confirmado', tone: 'info' },
  concluido: { label: 'Concluído', tone: 'ok' },
  cancelado: { label: 'Cancelado', tone: 'danger' },
  nao_compareceu: { label: 'Não compareceu', tone: 'muted' },
};

export const ORDER_STATUS: Record<string, { label: string; tone: string }> = {
  pendente: { label: 'Pendente', tone: 'warn' },
  pago: { label: 'Pago', tone: 'ok' },
  em_separacao: { label: 'Em separação', tone: 'info' },
  pronto: { label: 'Pronto p/ retirada', tone: 'info' },
  enviado: { label: 'Enviado', tone: 'info' },
  entregue: { label: 'Entregue', tone: 'ok' },
  cancelado: { label: 'Cancelado', tone: 'danger' },
};

export const PAYMENT_STATUS: Record<string, { label: string; tone: string }> = {
  pendente: { label: 'Aguardando pagamento', tone: 'warn' },
  aprovado: { label: 'Pagamento aprovado', tone: 'ok' },
  pago: { label: 'Pago', tone: 'ok' },
  recusado: { label: 'Recusado', tone: 'danger' },
  estornado: { label: 'Estornado', tone: 'muted' },
};

export const ENTRY_STATUS: Record<string, { label: string; tone: string }> = {
  pendente: { label: 'Em aberto', tone: 'warn' },
  parcial: { label: 'Parcial', tone: 'info' },
  pago: { label: 'Quitado', tone: 'ok' },
  cancelado: { label: 'Cancelado', tone: 'muted' },
  estornado: { label: 'Estornado', tone: 'danger' },
};
