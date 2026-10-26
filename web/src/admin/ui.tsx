import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, ArrowUp, ImagePlus, Inbox, Loader2, Star, Trash2, Upload, X } from 'lucide-react';
import { api } from '../lib/api';
import { centsToInput, parseBRL } from '../lib/format';
import { compressImage } from '../lib/image';
import { useToast } from '../lib/toast';

// ───────── Básicos ─────────
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'subtle'; size?: 'sm' | 'md'; loading?: boolean; icon?: ReactNode };
export function Btn({ variant = 'ghost', size = 'md', loading, icon, children, className = '', disabled, ...rest }: BtnProps) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-md font-medium transition disabled:cursor-not-allowed disabled:opacity-50';
  const sz = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm';
  const v = {
    primary: 'bg-accent text-white hover:brightness-110 shadow-[0_6px_20px_-10px_var(--color-glow)]',
    ghost: 'border border-white/12 text-bone hover:bg-white/5 hover:border-white/25',
    danger: 'border border-danger/40 text-danger hover:bg-danger/10',
    subtle: 'text-ash hover:text-bone hover:bg-white/5',
  }[variant];
  return (
    <button className={`${base} ${sz} ${v} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function Field({ label, hint, error, children, className = '' }: { label?: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1 block text-xs font-medium text-ash">{label}</span>}
      {children}
      {hint && !error && <span className="mt-1 block text-[0.7rem] text-smoke">{hint}</span>}
      {error && <span className="mt-1 block text-[0.7rem] text-danger">{error}</span>}
    </label>
  );
}

export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`admin-input ${p.className ?? ''}`} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={`admin-input ${p.className ?? ''}`} />;
export const Select = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`admin-input ${p.className ?? ''}`} />;

/** Campo monetário em reais (mostra "35,00"; devolve centavos). */
export function MoneyInput({ value, onChange, allowEmpty = false, ...rest }: { value: number | null; onChange: (c: number | null) => void; allowEmpty?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [text, setText] = useState(centsToInput(value));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) setText(centsToInput(value));
    last.current = value;
  }, [value]);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-smoke">R$</span>
      <input
        {...rest}
        inputMode="decimal"
        className="admin-input !pl-9"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const c = parseBRL(e.target.value);
          last.current = c;
          onChange(c === null && !allowEmpty ? 0 : c);
        }}
        onBlur={() => setText(centsToInput(last.current))}
      />
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className={`inline-flex cursor-pointer items-center gap-2.5 text-sm ${disabled ? 'opacity-50' : ''}`}>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition ${checked ? 'bg-accent' : 'bg-white/15'}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
      {label && <span className="text-bone/90">{label}</span>}
    </label>
  );
}

const TONES: Record<string, string> = {
  ok: 'bg-ok/12 text-ok border-ok/25', warn: 'bg-warn/12 text-warn border-warn/25', danger: 'bg-danger/12 text-danger border-danger/30',
  info: 'bg-sky-400/10 text-sky-300 border-sky-400/25', muted: 'bg-white/5 text-ash border-white/10', accent: 'bg-accent/12 text-accent border-accent/30',
};
export const Badge = ({ tone = 'muted', children }: { tone?: string; children: ReactNode }) => (
  <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.68rem] font-medium ${TONES[tone] ?? TONES.muted}`}>{children}</span>
);

export const Spinner = ({ className = '' }: { className?: string }) => (
  <div className={`flex items-center justify-center py-16 text-ash ${className}`} role="status" aria-label="Carregando"><Loader2 className="size-6 animate-spin" /></div>
);

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-white/10 px-6 py-14 text-center">
      <Inbox className="size-8 text-smoke" />
      <p className="mt-3 font-medium text-bone">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-ash">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-wide text-bone sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ash">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export const Card = ({ children, className = '', title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) => (
  <section className={`rounded-lg border border-white/[0.07] bg-coal ${className}`}>
    {(title || actions) && (
      <header className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
        <h2 className="text-sm font-semibold text-bone">{title}</h2>
        {actions}
      </header>
    )}
    <div className="p-4">{children}</div>
  </section>
);

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'ok' | 'danger' | 'warn' }) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-coal p-4">
      <p className="text-[0.7rem] font-medium uppercase tracking-wider text-smoke">{label}</p>
      <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${tone === 'ok' ? 'text-ok' : tone === 'danger' ? 'text-danger' : tone === 'warn' ? 'text-warn' : 'text-bone'}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-ash">{hint}</p>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="no-scrollbar mb-5 flex gap-1 overflow-x-auto border-b border-white/[0.07]" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={`relative shrink-0 px-3.5 py-2.5 text-sm transition ${value === t.key ? 'text-bone' : 'text-ash hover:text-bone'}`}>
          {t.label}
          {value === t.key && <motion.span layoutId="tabbar" className="absolute inset-x-2 -bottom-px h-0.5 bg-accent" />}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ page, pages, onChange, total }: { page: number; pages: number; total?: number; onChange: (p: number) => void }) {
  if (pages <= 1) return total != null ? <p className="mt-3 text-xs text-smoke">{total} registro(s)</p> : null;
  return (
    <div className="mt-4 flex items-center justify-between text-sm">
      <span className="text-xs text-smoke">{total != null && `${total} registro(s) · `}Página {page} de {pages}</span>
      <div className="flex gap-2">
        <Btn size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Anterior</Btn>
        <Btn size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Próxima</Btn>
      </div>
    </div>
  );
}

/** Tabela responsiva simples. */
export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-white/[0.07]">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-white/[0.03] text-left text-[0.7rem] uppercase tracking-wider text-smoke">
          <tr>{head.map((h, i) => <th key={i} className="px-3 py-2.5 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05] [&_td]:px-3 [&_td]:py-2.5">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

// ───────── Modal e confirmação ─────────
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean | 'xl' }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.22 }}
            className={`flex max-h-[94vh] w-full flex-col rounded-t-xl border border-white/10 bg-[#141416] shadow-2xl sm:rounded-xl ${wide === 'xl' ? 'sm:max-w-5xl' : wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
          >
            <header className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
              <h2 className="font-semibold text-bone">{title}</h2>
              <button aria-label="Fechar" onClick={onClose} className="rounded p-1 text-ash hover:bg-white/5 hover:text-bone"><X className="size-5" /></button>
            </header>
            <div className="flex-1 overflow-y-auto p-5">{children}</div>
            {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-white/[0.07] px-5 py-3">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

type ConfirmOpts = { title: string; text?: ReactNode; confirm?: string; danger?: boolean; reason?: boolean };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<false | string>>(async () => false);

/** Confirmação antes de operações destrutivas. Retorna false ou o texto do motivo (quando solicitado). */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: false | string) => void }) | null>(null);
  const [reason, setReason] = useState('');
  const ask = useCallback((o: ConfirmOpts) => new Promise<false | string>((resolve) => { setReason(''); setState({ ...o, resolve }); }), []);
  const close = (v: false | string) => { state?.resolve(v); setState(null); };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal open={!!state} onClose={() => close(false)} title={state?.title ?? ''}
        footer={<>
          <Btn onClick={() => close(false)}>Voltar</Btn>
          <Btn variant={state?.danger ? 'danger' : 'primary'} disabled={!!state?.reason && reason.trim().length < 3} onClick={() => close(reason.trim() || 'ok')}>{state?.confirm ?? 'Confirmar'}</Btn>
        </>}>
        {state?.text && <div className="text-sm text-ash">{state.text}</div>}
        {state?.reason && (
          <Field label="Motivo *" className="mt-4"><Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Descreva o motivo (fica registrado no histórico)" /></Field>
        )}
      </Modal>
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

// ───────── Dados ─────────
/** Carrega dados de uma URL; `reload` recarrega. */
export function useApi<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    setLoading(true);
    api.get<T>(url).then((d) => { if (alive) { setData(d); setError(''); } }).catch((e) => alive && setError(e.message)).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [url, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData };
}

/** Executa uma ação com toast de sucesso/erro. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>, okMsg?: string): Promise<T | undefined> => {
    setBusy(true);
    try {
      const r = await fn();
      if (okMsg) toast('ok', okMsg);
      return r;
    } catch (e: any) {
      toast('error', e.message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return { run, busy };
}

// ───────── Upload de imagens ─────────
export async function uploadFiles(files: File[]): Promise<{ url: string; kind: string }[]> {
  const out: { url: string; kind: string }[] = [];
  for (const f of files) {
    const { file, width, height } = await compressImage(f);
    const form = new FormData();
    form.append('files', file);
    if (width) form.append('width', String(width));
    if (height) form.append('height', String(height));
    const r = await api.upload<{ url: string; kind: string }[]>('/api/admin/media', form);
    out.push(...r);
  }
  return out;
}

/** Campo de imagem única com pré-visualização, troca e remoção; indica se difere da versão publicada. */
export function ImageField({ value, onChange, published, label, accept = 'image/*', aspect = 'aspect-video' }: { value: string; onChange: (url: string) => void; published?: string; label?: string; accept?: string; aspect?: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const isVideo = accept.startsWith('video');
  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const [r] = await uploadFiles([files[0]]);
      onChange(r.url);
    } catch (e: any) {
      toast('error', e.message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const status = published === undefined ? null : value === published ? (value ? 'publicada' : null) : 'alterada';
  return (
    <div>
      {label && (
        <div className="mb-1 flex items-center justify-between text-xs">
          <span className="font-medium text-ash">{label}</span>
          {status === 'publicada' && <Badge tone="ok">Publicada</Badge>}
          {status === 'alterada' && <Badge tone="warn">Rascunho (não publicada)</Badge>}
        </div>
      )}
      <div className={`group relative overflow-hidden rounded-md border border-dashed border-white/15 bg-[#0f0f11] ${aspect}`}>
        {value ? (
          isVideo ? <video src={value} className="h-full w-full object-cover" muted /> : <img src={value} alt="" className="h-full w-full object-contain" />
        ) : (
          <button type="button" onClick={() => input.current?.click()} className="flex h-full w-full flex-col items-center justify-center gap-1 text-xs text-smoke hover:text-bone">
            {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-6" />}
            {busy ? 'Enviando…' : isVideo ? 'Enviar vídeo (MP4/WEBM)' : 'Enviar imagem'}
          </button>
        )}
        {value && (
          <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1 bg-gradient-to-t from-black/80 p-2 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100">
            <Btn size="sm" type="button" onClick={() => input.current?.click()} loading={busy} icon={<Upload className="size-3.5" />}>Trocar</Btn>
            <Btn size="sm" type="button" variant="danger" onClick={() => onChange('')} icon={<Trash2 className="size-3.5" />}>Remover</Btn>
          </div>
        )}
      </div>
      <input ref={input} type="file" accept={accept} hidden onChange={(e) => pick(e.target.files)} />
    </div>
  );
}

/** Várias imagens: envio múltiplo, ordenação, remoção e escolha da principal. */
export function MultiImageField({ value, onChange, main, onMain, max = 15 }: { value: string[]; onChange: (v: string[]) => void; main?: number; onMain?: (i: number) => void; max?: number }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, max - value.length);
    setBusy(true);
    try {
      const r = await uploadFiles(list);
      onChange([...value, ...r.map((x) => x.url)]);
    } catch (e: any) {
      toast('error', e.message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
    if (onMain && main !== undefined) onMain(main === i ? j : main === j ? i : main);
  };
  const remove = (i: number) => {
    onChange(value.filter((_, k) => k !== i));
    if (onMain && main !== undefined) onMain(main === i ? 0 : main > i ? main - 1 : main);
  };
  return (
    <div>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {value.map((url, i) => (
          <li key={url + i} className={`group relative aspect-square overflow-hidden rounded-md border bg-[#0f0f11] ${onMain && main === i ? 'border-accent' : 'border-white/10'}`}>
            <img src={url} alt="" className="h-full w-full object-cover" />
            {onMain && main === i && <span className="absolute left-1 top-1"><Badge tone="accent">Principal</Badge></span>}
            <div className="absolute inset-x-0 bottom-0 flex justify-center gap-0.5 bg-black/75 p-1">
              <button type="button" aria-label="Mover para a esquerda" onClick={() => move(i, -1)} className="rounded p-1 text-ash hover:text-bone"><ArrowUp className="size-3.5 -rotate-90" /></button>
              <button type="button" aria-label="Mover para a direita" onClick={() => move(i, 1)} className="rounded p-1 text-ash hover:text-bone"><ArrowDown className="size-3.5 -rotate-90" /></button>
              {onMain && <button type="button" aria-label="Definir como principal" onClick={() => onMain(i)} className="rounded p-1 text-ash hover:text-accent"><Star className="size-3.5" /></button>}
              <button type="button" aria-label="Remover" onClick={() => remove(i)} className="rounded p-1 text-ash hover:text-danger"><Trash2 className="size-3.5" /></button>
            </div>
          </li>
        ))}
        {value.length < max && (
          <li>
            <button type="button" onClick={() => input.current?.click()} className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-white/15 text-xs text-smoke hover:border-white/30 hover:text-bone">
              {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
              {busy ? 'Enviando…' : 'Adicionar'}
            </button>
          </li>
        )}
      </ul>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      <p className="mt-1 text-[0.7rem] text-smoke">As imagens são comprimidas automaticamente antes do envio. {value.length}/{max}</p>
    </div>
  );
}

export function PeriodFilter({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const today = new Date();
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const presets: [string, () => [string, string]][] = [
    ['Hoje', () => [iso(today), iso(today)]],
    ['7 dias', () => { const a = new Date(today); a.setDate(a.getDate() - 6); return [iso(a), iso(today)]; }],
    ['Mês', () => [iso(new Date(today.getFullYear(), today.getMonth(), 1)), iso(new Date(today.getFullYear(), today.getMonth() + 1, 0))]],
    ['Mês anterior', () => [iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)), iso(new Date(today.getFullYear(), today.getMonth(), 0))]],
    ['Ano', () => [`${today.getFullYear()}-01-01`, `${today.getFullYear()}-12-31`]],
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {presets.map(([label, fn]) => {
        const [a, b] = fn();
        return <Btn key={label} size="sm" variant={a === from && b === to ? 'primary' : 'ghost'} onClick={() => onChange(a, b)}>{label}</Btn>;
      })}
      <input type="date" aria-label="De" className="admin-input !w-auto !py-1.5" value={from} onChange={(e) => e.target.value && onChange(e.target.value, to < e.target.value ? e.target.value : to)} />
      <span className="text-xs text-smoke">até</span>
      <input type="date" aria-label="Até" className="admin-input !w-auto !py-1.5" value={to} onChange={(e) => e.target.value && onChange(from > e.target.value ? e.target.value : from, e.target.value)} />
    </div>
  );
}
