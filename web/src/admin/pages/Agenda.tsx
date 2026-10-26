import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Check, ChevronLeft, ChevronRight, Plus, Search, UserX, X } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { APPT_STATUS, WEEKDAYS_SHORT, addDays, brl, fmtDate, fmtDateTime, fmtPhone, hhmmToMin, localToday, maskPhone, minToHHMM, monthBounds, waLink } from '../../lib/format';
import { useAuth } from '../auth';
import { Badge, Btn, Field, Input, Modal, MoneyInput, PageHeader, Pagination, Select, Spinner, Table, Tabs, Textarea, Toggle, useAction, useApi, useConfirm } from '../ui';

type View = 'dia' | 'semana' | 'mes' | 'lista';
interface Appt { id: number; code: string; date: string; start_min: number; end_min: number; start: string; end: string; status: string; payment_status: string; price_cents: number; service_name: string; source: string; professional_id: number; professional_name: string; client_name: string; client_phone: string; notes: string }

const weekStart = (d: string) => addDays(d, -new Date(d + 'T12:00:00Z').getUTCDay());

function range(view: View, anchor: string) {
  if (view === 'dia') return { from: anchor, to: anchor };
  if (view === 'semana') { const s = weekStart(anchor); return { from: s, to: addDays(s, 6) }; }
  if (view === 'mes') return monthBounds(anchor);
  return { from: '', to: '' };
}

export default function Agenda() {
  const { can } = useAuth();
  const manage = can('appointments.manage');
  const allPros = can('appointments.view_all');
  const [view, setView] = useState<View>('dia');
  const [anchor, setAnchor] = useState(localToday());
  const [pro, setPro] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
  const [creating, setCreating] = useState<{ date: string; start?: number } | null>(null);
  const r = range(view, anchor);
  const url = view === 'lista'
    ? `/api/admin/appointments${qs({ q: query, status, professional_id: pro, page, order: 'desc', per: 30 })}`
    : `/api/admin/appointments${qs({ from: r.from, to: r.to, status, professional_id: pro, per: 500 })}`;
  const { data, reload } = useApi<{ items: Appt[]; total: number; pages: number; page: number }>(url);
  const pros = useApi<any[]>('/api/admin/professionals');

  const step = (d: number) => setAnchor((a) => (view === 'dia' ? addDays(a, d) : view === 'semana' ? addDays(a, 7 * d) : (() => { const x = new Date(a + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + d, 1); return x.toISOString().slice(0, 10); })()));
  const title = view === 'dia' ? fmtDate(anchor, 'weekday') : view === 'semana' ? `${fmtDate(r.from)} – ${fmtDate(r.to)}` : view === 'mes' ? new Date(anchor + 'T12:00:00Z').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'Todos os agendamentos';

  return (
    <>
      <PageHeader title="Agenda" subtitle={allPros ? 'Todos os profissionais' : 'Sua agenda'} actions={<>
        {can('schedule.manage') && <Link to="/admin/horarios"><Btn icon={<CalendarClock className="size-4" />}>Bloqueios e horários</Btn></Link>}
        {manage && <Btn variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating({ date: view === 'lista' ? localToday() : anchor })}>Novo agendamento</Btn>}
      </>} />
      <Tabs tabs={[{ key: 'dia', label: 'Dia' }, { key: 'semana', label: 'Semana' }, { key: 'mes', label: 'Mês' }, { key: 'lista', label: 'Pesquisa / histórico' }]} value={view} onChange={(v) => { setView(v); setPage(1); }} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {view !== 'lista' ? (
          <>
            <Btn size="sm" aria-label="Anterior" onClick={() => step(-1)}><ChevronLeft className="size-4" /></Btn>
            <Btn size="sm" onClick={() => setAnchor(localToday())}>Hoje</Btn>
            <Btn size="sm" aria-label="Próximo" onClick={() => step(1)}><ChevronRight className="size-4" /></Btn>
            <input type="date" aria-label="Ir para data" className="admin-input !w-auto !py-1.5" value={anchor} onChange={(e) => e.target.value && setAnchor(e.target.value)} />
            <span className="ml-1 text-sm font-medium capitalize text-bone">{title}</span>
          </>
        ) : (
          <form className="relative" onSubmit={(e) => { e.preventDefault(); setQuery(q); setPage(1); }}>
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-smoke" />
            <Input className="!w-72 !pl-8" placeholder="Cliente, telefone ou código" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        )}
        <div className="ml-auto flex gap-2">
          {allPros && (
            <Select className="!w-auto !py-1.5" aria-label="Profissional" value={pro} onChange={(e) => setPro(e.target.value)}>
              <option value="">Todos os profissionais</option>
              {pros.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          )}
          <Select className="!w-auto !py-1.5" aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Todos os status</option>
            {Object.entries(APPT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </div>
      </div>

      {!data ? <Spinner /> : view === 'dia' ? (
        <DayView items={data.items} pros={(pros.data ?? []).filter((p) => p.active && (!pro || String(p.id) === pro) && (allPros || data.items.some((a) => a.professional_id === p.id)))} onOpen={setOpenId} onCreate={manage ? (start) => setCreating({ date: anchor, start }) : undefined} />
      ) : view === 'semana' ? (
        <div className="grid gap-2 md:grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => addDays(r.from, i)).map((d) => (
            <div key={d} className={`min-h-40 rounded-lg border p-2 ${d === localToday() ? 'border-accent/50' : 'border-white/[0.07]'} bg-coal`}>
              <button onClick={() => { setAnchor(d); setView('dia'); }} className="mb-2 block w-full text-left text-xs text-ash hover:text-bone">{WEEKDAYS_SHORT[new Date(d + 'T12:00:00Z').getUTCDay()]} <span className="font-semibold text-bone">{d.slice(8)}/{d.slice(5, 7)}</span></button>
              <ul className="space-y-1.5">
                {data.items.filter((a) => a.date === d).map((a) => <li key={a.id}><ApptChip a={a} onClick={() => setOpenId(a.id)} /></li>)}
              </ul>
            </div>
          ))}
        </div>
      ) : view === 'mes' ? (
        <MonthView anchor={anchor} items={data.items} onPick={(d) => { setAnchor(d); setView('dia'); }} />
      ) : (
        <>
          <Table head={['Data', 'Horário', 'Cliente', 'Serviço', 'Profissional', 'Valor', 'Status', '']}
            empty={data.items.length === 0 ? <p className="p-8 text-center text-sm text-smoke">Nenhum agendamento encontrado.</p> : undefined}>
            {data.items.map((a) => (
              <tr key={a.id} className="cursor-pointer hover:bg-white/[0.02]" onClick={() => setOpenId(a.id)}>
                <td className="whitespace-nowrap">{fmtDate(a.date)}</td>
                <td className="tabular-nums">{a.start}</td>
                <td><p>{a.client_name}</p><p className="text-xs text-smoke">{fmtPhone(a.client_phone)}</p></td>
                <td>{a.service_name}</td>
                <td>{a.professional_name}</td>
                <td className="tabular-nums">{brl(a.price_cents)}</td>
                <td><Badge tone={APPT_STATUS[a.status].tone}>{APPT_STATUS[a.status].label}</Badge>{a.payment_status === 'pago' && <span className="ml-1"><Badge tone="ok">Pago</Badge></span>}</td>
                <td className="font-mono text-xs text-smoke">{a.code}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
        </>
      )}

      {openId && <ApptDetail id={openId} onClose={() => setOpenId(null)} onChanged={reload} canManage={manage} />}
      {creating && <NewAppointment initial={creating} pros={(pros.data ?? []).filter((p) => p.active)} onClose={() => setCreating(null)} onSaved={() => { setCreating(null); reload(); }} />}
    </>
  );
}

function ApptChip({ a, onClick }: { a: Appt; onClick: () => void }) {
  const tone = { aguardando: 'border-l-warn', confirmado: 'border-l-sky-400', concluido: 'border-l-ok', cancelado: 'border-l-danger opacity-50 line-through', nao_compareceu: 'border-l-smoke opacity-60' }[a.status];
  return (
    <button onClick={onClick} className={`w-full rounded border border-white/[0.06] border-l-2 bg-white/[0.03] px-2 py-1 text-left text-xs hover:bg-white/[0.07] ${tone}`}>
      <span className="tabular-nums text-bone">{a.start}</span> <span className="text-ash">{a.client_name}</span>
    </button>
  );
}

function DayView({ items, pros, onOpen, onCreate }: { items: Appt[]; pros: any[]; onOpen: (id: number) => void; onCreate?: (start: number) => void }) {
  const active = items.filter((a) => a.status !== 'cancelado');
  const startH = Math.min(8, ...active.map((a) => Math.floor(a.start_min / 60)));
  const endH = Math.max(20, ...active.map((a) => Math.ceil(a.end_min / 60)));
  const PX = 1.1; // px por minuto
  const cols = pros.length ? pros : [{ id: 0, name: 'Agenda' }];
  const cancelled = items.filter((a) => a.status === 'cancelado');
  return (
    <div className="overflow-x-auto rounded-lg border border-white/[0.07] bg-coal">
      <div className="flex min-w-[560px]">
        <div className="w-14 shrink-0 border-r border-white/[0.06] pt-9">
          {Array.from({ length: endH - startH }, (_, i) => <div key={i} style={{ height: 60 * PX }} className="pr-2 text-right text-[0.65rem] tabular-nums text-smoke">{String(startH + i).padStart(2, '0')}:00</div>)}
        </div>
        {cols.map((p) => (
          <div key={p.id} className="min-w-44 flex-1 border-r border-white/[0.06] last:border-r-0">
            <p className="sticky top-0 h-9 truncate border-b border-white/[0.06] px-2 py-2 text-xs font-medium text-bone">{p.name}</p>
            <div className="relative" style={{ height: (endH - startH) * 60 * PX }}>
              {Array.from({ length: (endH - startH) * 2 }, (_, i) => (
                <button key={i} aria-label={onCreate ? `Agendar às ${minToHHMM(startH * 60 + i * 30)}` : undefined} disabled={!onCreate}
                  onClick={() => onCreate?.(startH * 60 + i * 30)} style={{ top: i * 30 * PX, height: 30 * PX }}
                  className={`absolute inset-x-0 border-t ${i % 2 ? 'border-white/[0.025]' : 'border-white/[0.06]'} ${onCreate ? 'hover:bg-white/[0.03]' : 'cursor-default'}`} />
              ))}
              {active.filter((a) => !p.id || a.professional_id === p.id).map((a) => (
                <button key={a.id} onClick={() => onOpen(a.id)} style={{ top: (a.start_min - startH * 60) * PX, height: Math.max(22, (a.end_min - a.start_min) * PX - 2) }}
                  className={`absolute inset-x-1 overflow-hidden rounded-md border-l-2 px-2 py-1 text-left text-xs shadow ${
                    a.status === 'concluido' ? 'border-ok bg-ok/15' : a.status === 'confirmado' ? 'border-sky-400 bg-sky-400/15' : a.status === 'nao_compareceu' ? 'border-smoke bg-white/5 opacity-70' : 'border-warn bg-warn/15'}`}>
                  <p className="font-semibold text-bone">{a.start}–{a.end} · {a.client_name}</p>
                  <p className="truncate text-ash">{a.service_name}</p>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {items.length === 0 && <p className="border-t border-white/[0.06] p-4 text-center text-sm text-smoke">Nenhum agendamento neste dia.{onCreate && ' Clique em um horário para agendar.'}</p>}
      {cancelled.length > 0 && (
        <div className="border-t border-white/[0.06] p-3 text-xs text-smoke">
          Cancelados: {cancelled.map((a) => <button key={a.id} onClick={() => onOpen(a.id)} className="mr-2 underline">{a.start} {a.client_name}</button>)}
        </div>
      )}
    </div>
  );
}

function MonthView({ anchor, items, onPick }: { anchor: string; items: Appt[]; onPick: (d: string) => void }) {
  const { from, to } = monthBounds(anchor);
  const lead = new Date(from + 'T12:00:00Z').getUTCDay();
  const days: (string | null)[] = [...Array(lead).fill(null)];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const count = useMemo(() => {
    const m = new Map<string, { total: number; done: number; cancel: number }>();
    for (const a of items) {
      const c = m.get(a.date) ?? { total: 0, done: 0, cancel: 0 };
      if (a.status === 'cancelado' || a.status === 'nao_compareceu') c.cancel++;
      else c.total++;
      if (a.status === 'concluido') c.done++;
      m.set(a.date, c);
    }
    return m;
  }, [items]);
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {WEEKDAYS_SHORT.map((w) => <p key={w} className="pb-1 text-center text-[0.68rem] uppercase text-smoke">{w}</p>)}
      {days.map((d, i) => d ? (
        <button key={d} onClick={() => onPick(d)} className={`min-h-20 rounded-md border p-2 text-left transition hover:border-white/25 ${d === localToday() ? 'border-accent/60' : 'border-white/[0.07]'} bg-coal`}>
          <span className="text-xs text-ash">{Number(d.slice(8))}</span>
          {count.get(d) && (
            <span className="mt-1 block text-xs">
              <span className="block font-semibold text-bone">{count.get(d)!.total} agend.</span>
              {count.get(d)!.done > 0 && <span className="block text-ok">{count.get(d)!.done} concl.</span>}
              {count.get(d)!.cancel > 0 && <span className="block text-danger/80">{count.get(d)!.cancel} canc.</span>}
            </span>
          )}
        </button>
      ) : <span key={'e' + i} />)}
    </div>
  );
}

function ApptDetail({ id, onClose, onChanged, canManage }: { id: number; onClose: () => void; onChanged: () => void; canManage: boolean }) {
  const { data: a, reload } = useApi<any>(`/api/admin/appointments/${id}`);
  const meta = useApi<any>(canManage ? '/api/admin/finance/meta' : null);
  const { run, busy } = useAction();
  const confirm = useConfirm();
  const [mode, setMode] = useState<'view' | 'complete' | 'reschedule'>('view');
  const [pay, setPay] = useState({ paid: true, method: '', amount: 0 });
  const [rs, setRs] = useState({ date: '', start: '' });
  const [slots, setSlots] = useState<number[] | null>(null);
  useEffect(() => { if (a) { setPay((p) => ({ ...p, amount: a.price_cents })); setRs({ date: a.date, start: a.start }); } }, [a]);
  useEffect(() => {
    if (mode !== 'reschedule' || !a || !rs.date) return;
    setSlots(null);
    api.get(`/api/admin/availability${qs({ service: a.service_id, date: rs.date, professional: a.professional_id, exclude: a.id })}`).then((r: any) => setSlots(r.slots.map((s: any) => s.start))).catch(() => setSlots([]));
  }, [mode, rs.date, a]);

  const done = () => { reload(); onChanged(); setMode('view'); };
  const setStatus = async (status: string) => {
    const needs = status === 'cancelado';
    const ok = await confirm({
      title: status === 'cancelado' ? 'Cancelar agendamento' : status === 'nao_compareceu' ? 'Marcar como não compareceu' : 'Confirmar agendamento',
      text: status === 'cancelado' && a.payment_status === 'pago' ? 'Este atendimento já foi pago: o sistema registrará o estorno no financeiro sem apagar o lançamento original.' : undefined,
      danger: status !== 'confirmado', reason: needs, confirm: 'Confirmar',
    });
    if (ok === false) return;
    await run(() => api.patch(`/api/admin/appointments/${id}/status`, { status, reason: ok === 'ok' ? '' : ok }), 'Agendamento atualizado.');
    done();
  };

  return (
    <Modal open onClose={onClose} wide title={a ? `${a.service_name} — ${a.client_name}` : 'Agendamento'}>
      {!a ? <Spinner /> : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            <Badge tone={APPT_STATUS[a.status].tone}>{APPT_STATUS[a.status].label}</Badge>
            <Badge tone={a.payment_status === 'pago' ? 'ok' : a.payment_status === 'estornado' ? 'danger' : 'muted'}>Pagamento: {a.payment_status}</Badge>
            <Badge>Origem: {a.source}</Badge>
            <span className="font-mono text-xs text-smoke">{a.code}</span>
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-smoke">Data</dt><dd>{fmtDate(a.date, 'weekday')}</dd></div>
            <div><dt className="text-xs text-smoke">Horário</dt><dd>{a.start} – {a.end}</dd></div>
            <div><dt className="text-xs text-smoke">Profissional</dt><dd>{a.professional_name}</dd></div>
            <div><dt className="text-xs text-smoke">Cliente</dt><dd>{a.client_name}</dd></div>
            <div><dt className="text-xs text-smoke">Telefone</dt><dd><a className="text-accent" href={waLink(a.client_phone)} target="_blank" rel="noopener noreferrer">{fmtPhone(a.client_phone)}</a></dd></div>
            <div><dt className="text-xs text-smoke">Valor</dt><dd>{brl(a.price_cents)}</dd></div>
            {a.notes && <div className="sm:col-span-3"><dt className="text-xs text-smoke">Observações</dt><dd>{a.notes}</dd></div>}
            {a.cancel_reason && <div className="sm:col-span-3"><dt className="text-xs text-smoke">Motivo do cancelamento</dt><dd>{a.cancel_reason}</dd></div>}
            {a.income && <div className="sm:col-span-3"><dt className="text-xs text-smoke">Financeiro</dt><dd>Receita #{a.income.id} — {a.income.status} · recebido {brl(a.income.paid_cents)} de {brl(a.income.amount_cents)}</dd></div>}
          </dl>

          {canManage && mode === 'view' && (
            <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-4">
              {a.status === 'aguardando' && <Btn variant="primary" icon={<Check className="size-4" />} onClick={() => setStatus('confirmado')} loading={busy}>Confirmar</Btn>}
              {['aguardando', 'confirmado'].includes(a.status) && <Btn variant="primary" onClick={() => setMode('complete')}>Concluir atendimento</Btn>}
              {a.status === 'concluido' && a.payment_status !== 'pago' && <Btn variant="primary" onClick={() => setMode('complete')}>Registrar pagamento</Btn>}
              {['aguardando', 'confirmado'].includes(a.status) && <Btn icon={<CalendarClock className="size-4" />} onClick={() => setMode('reschedule')}>Reagendar</Btn>}
              {['aguardando', 'confirmado'].includes(a.status) && <Btn icon={<UserX className="size-4" />} onClick={() => setStatus('nao_compareceu')}>Não compareceu</Btn>}
              {a.status !== 'cancelado' && <Btn variant="danger" icon={<X className="size-4" />} onClick={() => setStatus('cancelado')}>Cancelar</Btn>}
              {['cancelado', 'nao_compareceu'].includes(a.status) && <Btn onClick={() => setStatus('aguardando')}>Reabrir</Btn>}
            </div>
          )}

          {mode === 'complete' && (
            <div className="space-y-3 rounded-lg border border-white/10 p-4">
              <p className="text-sm font-medium">Concluir e registrar no financeiro</p>
              <Toggle checked={pay.paid} onChange={(v) => setPay({ ...pay, paid: v })} label="Pagamento recebido agora" />
              {!pay.paid && <p className="text-xs text-ash">Será criada uma conta a receber — não conta como dinheiro recebido.</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Valor cobrado"><MoneyInput value={pay.amount} onChange={(v) => setPay({ ...pay, amount: v ?? 0 })} /></Field>
                {pay.paid && (
                  <Field label="Forma de pagamento">
                    <Select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                      <option value="">Selecione…</option>
                      {meta.data?.methods.filter((m: any) => m.active).map((m: any) => <option key={m.id} value={m.id}>{m.name}{m.fee_pct ? ` (taxa ${m.fee_pct}%)` : ''}</option>)}
                    </Select>
                  </Field>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Btn onClick={() => setMode('view')}>Voltar</Btn>
                <Btn variant="primary" loading={busy} disabled={pay.paid && !pay.method || pay.amount <= 0} onClick={async () => {
                  const r = await run(() => api.post(`/api/admin/appointments/${id}/complete`, { paid: pay.paid, amount_cents: pay.amount, payment_method_id: pay.method ? Number(pay.method) : null }), 'Atendimento concluído.');
                  if (r) done();
                }}>Salvar</Btn>
              </div>
            </div>
          )}

          {mode === 'reschedule' && (
            <div className="space-y-3 rounded-lg border border-white/10 p-4">
              <p className="text-sm font-medium">Reagendar</p>
              <Field label="Nova data" className="max-w-xs"><Input type="date" value={rs.date} onChange={(e) => setRs({ date: e.target.value, start: '' })} /></Field>
              {!slots ? <Spinner className="!py-4" /> : slots.length === 0 ? <p className="text-sm text-smoke">Sem horários livres nesta data.</p> : (
                <div className="flex flex-wrap gap-1.5">
                  {slots.map((s) => <button key={s} onClick={() => setRs({ ...rs, start: minToHHMM(s) })} className={`rounded border px-2.5 py-1 text-xs tabular-nums ${rs.start === minToHHMM(s) ? 'border-accent bg-accent text-white' : 'border-white/10 hover:border-white/30'}`}>{minToHHMM(s)}</button>)}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Btn onClick={() => setMode('view')}>Voltar</Btn>
                <Btn variant="primary" loading={busy} disabled={!rs.start} onClick={async () => {
                  const r = await run(() => api.post(`/api/admin/appointments/${id}/reschedule`, { date: rs.date, start_min: hhmmToMin(rs.start) }), 'Reagendado.');
                  if (r) done();
                }}>Salvar novo horário</Btn>
              </div>
            </div>
          )}

          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-smoke">Histórico</p>
            <ol className="space-y-1.5 border-l border-white/10 pl-4 text-xs">
              {a.events.map((e: any, i: number) => (
                <li key={i}><span className="text-smoke">{fmtDateTime(e.at)}</span> — <span className="text-bone">{e.action.replace('status:', 'status → ')}</span> {e.user_name ? `por ${e.user_name}` : '(site)'} {e.details && <span className="text-smoke">{e.details}</span>}</li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Modal>
  );
}

function NewAppointment({ initial, pros, onClose, onSaved }: { initial: { date: string; start?: number }; pros: any[]; onClose: () => void; onSaved: () => void }) {
  const { me, can } = useAuth();
  const services = useApi<any[]>('/api/admin/services');
  const { run, busy } = useAction();
  const ownOnly = !can('appointments.view_all');
  const [f, setF] = useState({ name: '', phone: '', email: '', service: '', pro: ownOnly ? String(me?.professional_id ?? '') : String(pros[0]?.id ?? ''), date: initial.date, start: initial.start != null ? minToHHMM(initial.start) : '', source: 'presencial', status: 'confirmado', notes: '', force: false });
  const [slots, setSlots] = useState<number[] | null>(null);
  const [clientHits, setClientHits] = useState<any[]>([]);
  useEffect(() => {
    if (!f.service || !f.pro || !f.date) return setSlots(null);
    api.get(`/api/admin/availability${qs({ service: f.service, date: f.date, professional: f.pro })}`).then((r: any) => setSlots(r.slots.map((s: any) => s.start))).catch(() => setSlots([]));
  }, [f.service, f.pro, f.date]);
  useEffect(() => {
    if (!can('clients.view') || f.name.length < 3) return setClientHits([]);
    const t = setTimeout(() => api.get(`/api/admin/clients${qs({ q: f.name })}`).then((r: any) => setClientHits(r.items.slice(0, 5))).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [f.name, can]);

  const save = async () => {
    const r = await run(() => api.post('/api/admin/appointments', {
      client: { name: f.name, phone: f.phone, email: f.email }, service_id: Number(f.service), professional_id: Number(f.pro), date: f.date,
      start_min: hhmmToMin(f.start), source: f.source, status: f.status, notes: f.notes, force: f.force,
    }), 'Agendamento criado.');
    if (r) onSaved();
  };

  return (
    <Modal open onClose={onClose} wide title="Novo agendamento (presencial / telefone)" footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn variant="primary" loading={busy} disabled={!f.name || !f.phone || !f.service || !f.pro || !f.start} onClick={save}>Agendar</Btn></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome do cliente *">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} list="client-hits" />
          {clientHits.length > 0 && (
            <ul className="mt-1 rounded-md border border-white/10 bg-[#0f0f11] text-xs">
              {clientHits.map((c) => <li key={c.id}><button type="button" className="w-full px-2 py-1.5 text-left hover:bg-white/5" onClick={() => { setF({ ...f, name: c.name, phone: maskPhone(c.phone.replace(/^55/, '')), email: c.email ?? '' }); setClientHits([]); }}>{c.name} · {fmtPhone(c.phone)}</button></li>)}
            </ul>
          )}
        </Field>
        <Field label="Telefone *"><Input value={f.phone} inputMode="tel" onChange={(e) => setF({ ...f, phone: maskPhone(e.target.value) })} /></Field>
        <Field label="E-mail"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Serviço *">
          <Select value={f.service} onChange={(e) => setF({ ...f, service: e.target.value, start: '' })}>
            <option value="">Selecione…</option>
            {services.data?.map((s) => <option key={s.id} value={s.id}>{s.name} — {brl(s.promo_price_cents ?? s.price_cents)} ({s.duration_min} min){!s.active ? ' [inativo]' : ''}</option>)}
          </Select>
        </Field>
        <Field label="Profissional *">
          <Select value={f.pro} disabled={ownOnly} onChange={(e) => setF({ ...f, pro: e.target.value, start: '' })}>
            {pros.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Data *"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value, start: '' })} /></Field>
        <div className="sm:col-span-2">
          <p className="mb-1 text-xs font-medium text-ash">Horário *</p>
          {f.force ? (
            <Input type="time" className="!w-36" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} />
          ) : !f.service ? <p className="text-xs text-smoke">Escolha o serviço para ver os horários livres.</p> : !slots ? <Spinner className="!py-3" /> : slots.length === 0 ? <p className="text-xs text-smoke">Sem horários livres na grade deste dia.</p> : (
            <div className="flex flex-wrap gap-1.5">
              {slots.map((s) => <button type="button" key={s} onClick={() => setF({ ...f, start: minToHHMM(s) })} className={`rounded border px-2.5 py-1 text-xs tabular-nums ${f.start === minToHHMM(s) ? 'border-accent bg-accent text-white' : 'border-white/10 hover:border-white/30'}`}>{minToHHMM(s)}</button>)}
            </div>
          )}
          <div className="mt-2"><Toggle checked={f.force} onChange={(v) => setF({ ...f, force: v, start: '' })} label="Encaixe fora da grade (o sistema ainda impede sobreposição)" /></div>
        </div>
        <Field label="Origem"><Select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}><option value="presencial">Presencial</option><option value="telefone">Telefone/WhatsApp</option></Select></Field>
        <Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="confirmado">Confirmado</option><option value="aguardando">Aguardando</option></Select></Field>
        <Field label="Observações" className="sm:col-span-2"><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
