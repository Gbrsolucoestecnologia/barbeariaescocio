import { useEffect, useState } from 'react';
import { Plus, Trash2, Unlock } from 'lucide-react';
import { api } from '../../lib/api';
import { WEEKDAYS, fmtDate, hhmmToMin, minToHHMM } from '../../lib/format';
import { Badge, Btn, Card, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, Toggle, useAction, useApi, useConfirm } from '../ui';

const BLOCK_TYPES: Record<string, string> = { fechamento: 'Agenda fechada', feriado: 'Feriado', ferias: 'Férias', folga: 'Folga', bloqueio: 'Bloqueio de horário' };

export default function Schedule() {
  const { data, reload } = useApi<any>('/api/admin/schedule');
  const pros = useApi<any[]>('/api/admin/professionals');
  const [days, setDays] = useState<any[] | null>(null);
  const [rules, setRules] = useState<any>(null);
  const [block, setBlock] = useState<any>(null);
  const [affected, setAffected] = useState<any[] | null>(null);
  const { run, busy } = useAction();
  const confirm = useConfirm();

  useEffect(() => {
    if (!data) return;
    setDays(data.days.map((d: any) => ({ ...d, is_open: !!d.is_open, ranges: d.ranges.map(([s, e]: number[]) => [minToHHMM(s), minToHHMM(e)]) })));
    setRules(data.rules);
  }, [data]);

  if (!data || !days || !rules) return <Spinner />;
  const order = [1, 2, 3, 4, 5, 6, 0];
  const setDay = (wd: number, patch: any) => setDays(days.map((d) => (d.weekday === wd ? { ...d, ...patch } : d)));

  return (
    <>
      <PageHeader title="Horários e Funcionamento" subtitle={`Fuso horário: ${data.timezone} · hoje: ${fmtDate(data.today)}. Alterações atualizam a disponibilidade pública na hora.`} />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Dias e horários de atendimento" className="xl:col-span-2" actions={<Btn size="sm" variant="primary" loading={busy} onClick={async () => {
          const body = { days: days.map((d) => ({ weekday: d.weekday, is_open: d.is_open, slot_step_min: Number(d.slot_step_min), buffer_min: Number(d.buffer_min), default_duration_min: Number(d.default_duration_min), ranges: d.is_open ? d.ranges.map(([s, e]: string[]) => [hhmmToMin(s), hhmmToMin(e)]) : [] })) };
          if (await run(() => api.put('/api/admin/schedule/days', body), 'Horários salvos.')) reload();
        }}>Salvar horários</Btn>}>
          <p className="mb-4 text-xs text-smoke">Pausas (como almoço) são os intervalos entre dois períodos de atendimento. Nenhum horário que ultrapasse o fim de um período é oferecido.</p>
          <ul className="divide-y divide-white/[0.06]">
            {order.map((wd) => {
              const d = days.find((x) => x.weekday === wd)!;
              return (
                <li key={wd} className="grid gap-3 py-3 md:grid-cols-[150px_1fr]">
                  <div className="flex items-center justify-between md:block">
                    <p className="font-medium">{WEEKDAYS[wd]}</p>
                    <Toggle checked={d.is_open} onChange={(v) => setDay(wd, { is_open: v, ranges: v && !d.ranges.length ? [['09:00', '18:00']] : d.ranges })} label={d.is_open ? 'Aberto' : 'Fechado'} />
                  </div>
                  {d.is_open ? (
                    <div className="space-y-2">
                      {d.ranges.map((r: string[], i: number) => (
                        <div key={i} className="flex items-center gap-2">
                          <Input type="time" className="!w-28" value={r[0]} onChange={(e) => setDay(wd, { ranges: d.ranges.map((x: string[], k: number) => (k === i ? [e.target.value, x[1]] : x)) })} aria-label="Início" />
                          <span className="text-smoke">até</span>
                          <Input type="time" className="!w-28" value={r[1]} onChange={(e) => setDay(wd, { ranges: d.ranges.map((x: string[], k: number) => (k === i ? [x[0], e.target.value] : x)) })} aria-label="Fim" />
                          {d.ranges.length > 1 && <Btn size="sm" variant="subtle" aria-label="Remover período" onClick={() => setDay(wd, { ranges: d.ranges.filter((_: any, k: number) => k !== i) })}><Trash2 className="size-3.5" /></Btn>}
                          {i > 0 && <Badge>após pausa</Badge>}
                        </div>
                      ))}
                      <div className="flex flex-wrap items-end gap-3">
                        <Btn size="sm" icon={<Plus className="size-3.5" />} onClick={() => setDay(wd, { ranges: [...d.ranges, [d.ranges.at(-1)?.[1] ?? '13:00', '19:00']] })}>Período (após pausa)</Btn>
                        <Field label="Grade (min)"><Input type="number" min={5} step={5} className="!w-24" value={d.slot_step_min} onChange={(e) => setDay(wd, { slot_step_min: e.target.value })} /></Field>
                        <Field label="Intervalo entre atend. (min)"><Input type="number" min={0} step={5} className="!w-24" value={d.buffer_min} onChange={(e) => setDay(wd, { buffer_min: e.target.value })} /></Field>
                        <Field label="Duração padrão (min)"><Input type="number" min={5} step={5} className="!w-24" value={d.default_duration_min} onChange={(e) => setDay(wd, { default_duration_min: e.target.value })} /></Field>
                      </div>
                    </div>
                  ) : <p className="text-sm text-smoke">Sem atendimento.</p>}
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="space-y-6">
          <Card title="Regras de agendamento online" actions={<Btn size="sm" variant="primary" loading={busy} onClick={async () => {
            if (await run(() => api.put('/api/admin/schedule/rules', { windowDays: Number(rules.windowDays), minNoticeMin: Number(rules.minNoticeMin), suspended: !!rules.suspended, suspendedMessage: rules.suspendedMessage, autoConfirm: !!rules.autoConfirm }), 'Regras salvas.')) reload();
          }}>Salvar</Btn>}>
            <div className="space-y-4">
              <div className={`rounded-md border p-3 ${rules.suspended ? 'border-danger/50 bg-danger/10' : 'border-white/10'}`}>
                <Toggle checked={!!rules.suspended} onChange={(v) => setRules({ ...rules, suspended: v })} label={<strong>Suspender todos os novos agendamentos</strong>} />
                {rules.suspended && <Field label="Mensagem exibida no site" className="mt-3"><Textarea rows={2} value={rules.suspendedMessage} onChange={(e) => setRules({ ...rules, suspendedMessage: e.target.value })} /></Field>}
              </div>
              <Field label="Janela de agendamento (dias)" hint="Máximo de 30 dias a partir de hoje."><Input type="number" min={1} max={30} value={rules.windowDays} onChange={(e) => setRules({ ...rules, windowDays: e.target.value })} /></Field>
              <Field label="Antecedência mínima (minutos)" hint="Ex.: 60 = não aceita reservas para a próxima hora."><Input type="number" min={0} step={15} value={rules.minNoticeMin} onChange={(e) => setRules({ ...rules, minNoticeMin: e.target.value })} /></Field>
              <Toggle checked={!!rules.autoConfirm} onChange={(v) => setRules({ ...rules, autoConfirm: v })} label="Confirmar automaticamente reservas do site" />
            </div>
          </Card>

          <Card title="Fechamentos e bloqueios" actions={<Btn size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setBlock({ professional_id: '', type: 'fechamento', start_date: data.today, end_date: data.today, partial: false, start: '12:00', end: '13:00', reason: '' })}>Novo</Btn>}>
            {data.blocks.length === 0 ? <p className="text-sm text-smoke">Nenhum bloqueio ativo ou futuro.</p> : (
              <ul className="space-y-2">
                {data.blocks.map((b: any) => (
                  <li key={b.id} className="flex items-start justify-between gap-2 rounded-md bg-white/[0.03] p-2.5 text-sm">
                    <div>
                      <p className="flex flex-wrap items-center gap-1.5"><Badge tone={b.type === 'bloqueio' ? 'warn' : 'danger'}>{BLOCK_TYPES[b.type]}</Badge> <span className="text-xs text-ash">{b.professional_name ?? 'Toda a barbearia'}</span></p>
                      <p className="mt-1">{fmtDate(b.start_date)}{b.end_date !== b.start_date && ` a ${fmtDate(b.end_date)}`}{b.start_min != null && `, ${minToHHMM(b.start_min)}–${minToHHMM(b.end_min)}`}</p>
                      {b.reason && <p className="text-xs text-smoke">{b.reason}</p>}
                    </div>
                    <Btn size="sm" variant="subtle" icon={<Unlock className="size-3.5" />} onClick={async () => {
                      if (await confirm({ title: 'Reabrir agenda?', text: 'O bloqueio será removido e os horários voltarão a ser oferecidos.', confirm: 'Reabrir' }) === false) return;
                      if (await run(() => api.del(`/api/admin/schedule/blocks/${b.id}`), 'Agenda reaberta.')) reload();
                    }}>Reabrir</Btn>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {block && (
        <Modal open onClose={() => setBlock(null)} title="Fechar agenda / bloquear horários" footer={<><Btn onClick={() => setBlock(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={async () => {
          const r: any = await run(() => api.post('/api/admin/schedule/blocks', {
            professional_id: block.professional_id ? Number(block.professional_id) : null, type: block.type, start_date: block.start_date, end_date: block.end_date,
            start_min: block.partial ? hhmmToMin(block.start) : null, end_min: block.partial ? hhmmToMin(block.end) : null, reason: block.reason,
          }), 'Bloqueio criado. Os horários deixaram de ser oferecidos.');
          if (r) { setBlock(null); reload(); if (r.affected.length) setAffected(r.affected); }
        }}>Salvar</Btn></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipo"><Select value={block.type} onChange={(e) => setBlock({ ...block, type: e.target.value, partial: e.target.value === 'bloqueio' })}>{Object.entries(BLOCK_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Aplica-se a"><Select value={block.professional_id} onChange={(e) => setBlock({ ...block, professional_id: e.target.value })}><option value="">Toda a barbearia</option>{pros.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Field label="De"><Input type="date" value={block.start_date} onChange={(e) => setBlock({ ...block, start_date: e.target.value, end_date: block.end_date < e.target.value ? e.target.value : block.end_date })} /></Field>
            <Field label="Até"><Input type="date" value={block.end_date} min={block.start_date} onChange={(e) => setBlock({ ...block, end_date: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Toggle checked={block.partial} onChange={(v) => setBlock({ ...block, partial: v })} label="Apenas um intervalo de horário (em cada dia do período)" /></div>
            {block.partial && <>
              <Field label="Das"><Input type="time" value={block.start} onChange={(e) => setBlock({ ...block, start: e.target.value })} /></Field>
              <Field label="Até"><Input type="time" value={block.end} onChange={(e) => setBlock({ ...block, end: e.target.value })} /></Field>
            </>}
            <Field label="Motivo" className="sm:col-span-2"><Input value={block.reason} onChange={(e) => setBlock({ ...block, reason: e.target.value })} placeholder="Ex.: Feriado municipal" /></Field>
          </div>
        </Modal>
      )}

      {affected && (
        <Modal open onClose={() => setAffected(null)} title="Atendimentos já marcados no período">
          <p className="mb-3 text-sm text-ash">O bloqueio impede novas reservas, mas estes atendimentos continuam marcados. Reagende ou cancele pela Agenda se necessário:</p>
          <ul className="space-y-1 text-sm">{affected.map((a) => <li key={a.id}>{fmtDate(a.date)} {minToHHMM(a.start_min)} — {a.client_name} <span className="font-mono text-xs text-smoke">{a.code}</span></li>)}</ul>
        </Modal>
      )}
    </>
  );
}
