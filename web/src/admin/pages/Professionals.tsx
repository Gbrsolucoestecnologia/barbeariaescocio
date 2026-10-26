import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Clock, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { WEEKDAYS, hhmmToMin, minToHHMM } from '../../lib/format';
import { Badge, Btn, Empty, Field, ImageField, Input, Modal, PageHeader, Spinner, Textarea, Toggle, useAction, useApi, useConfirm } from '../ui';

const EMPTY = { name: '', title: 'Barbeiro', bio: '', photo_url: '', instagram: '', commission_pct: 0, active: true, show_on_site: true, service_ids: [] as number[] };

export default function Professionals() {
  const { data, reload } = useApi<any[]>('/api/admin/professionals');
  const services = useApi<any[]>('/api/admin/services');
  const [editing, setEditing] = useState<any>(null);
  const [hours, setHours] = useState<any>(null);
  const { run, busy } = useAction();
  const confirm = useConfirm();

  const save = async () => {
    const { id, ...b } = editing;
    const body = { name: b.name, title: b.title, bio: b.bio, photo_url: b.photo_url, instagram: b.instagram, commission_pct: Number(b.commission_pct), active: b.active, show_on_site: b.show_on_site, service_ids: b.service_ids };
    const r = await run(() => (id ? api.put(`/api/admin/professionals/${id}`, body) : api.post('/api/admin/professionals', body)), 'Profissional salvo.');
    if (r) { setEditing(null); reload(); }
  };

  return (
    <>
      <PageHeader title="Profissionais" subtitle="Comece com um profissional e amplie a equipe quando quiser." actions={<Btn variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing({ ...EMPTY })}>Novo profissional</Btn>} />
      {!data ? <Spinner /> : data.length === 0 ? <Empty title="Nenhum profissional" /> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.map((p) => (
            <li key={p.id} className="flex gap-4 rounded-lg border border-white/[0.07] bg-coal p-4">
              <div className="size-16 shrink-0 overflow-hidden rounded-full bg-graphite">{p.photo_url ? <img src={p.photo_url} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-xl text-smoke">{p.name[0]}</span>}</div>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">{p.name} {!p.active && <Badge>Inativo</Badge>} {!p.show_on_site && <Badge>Oculto no site</Badge>}</p>
                <p className="text-xs text-ash">{p.title} · comissão {p.commission_pct}% · {p.hours.length ? 'horário próprio' : 'horário da barbearia'}</p>
                <p className="mt-1 text-xs text-smoke">{p.user ? `Usuário vinculado: ${p.user.email}` : 'Sem usuário vinculado'}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Btn size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setEditing({ ...EMPTY, ...p, photo_url: p.photo_url ?? '', instagram: p.instagram ?? '', active: !!p.active, show_on_site: !!p.show_on_site })}>Editar</Btn>
                  <Btn size="sm" icon={<Clock className="size-3.5" />} onClick={() => setHours({ id: p.id, name: p.name, custom: p.hours.length > 0, rows: p.hours.map((h: any) => ({ weekday: h.weekday, start: minToHHMM(h.start_min), end: minToHHMM(h.end_min) })) })}>Horários</Btn>
                  <Link to={`/admin/agenda`}><Btn size="sm" icon={<CalendarDays className="size-3.5" />}>Agenda</Btn></Link>
                  <Btn size="sm" variant="danger" aria-label="Excluir" onClick={async () => {
                    if (await confirm({ title: `Excluir ${p.name}?`, text: 'Profissionais com histórico não podem ser excluídos — desative-os.', danger: true, confirm: 'Excluir' }) === false) return;
                    if (await run(() => api.del(`/api/admin/professionals/${p.id}`), 'Excluído.')) reload();
                  }}><Trash2 className="size-3.5" /></Btn>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <Modal open onClose={() => setEditing(null)} wide title={editing.id ? 'Editar profissional' : 'Novo profissional'} footer={<><Btn onClick={() => setEditing(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={save}>Salvar</Btn></>}>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><ImageField label="Foto" aspect="aspect-square" value={editing.photo_url} onChange={(u) => setEditing({ ...editing, photo_url: u })} /></div>
            <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
              <Field label="Nome *"><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
              <Field label="Cargo / título"><Input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
              <Field label="Instagram"><Input placeholder="@usuario" value={editing.instagram} onChange={(e) => setEditing({ ...editing, instagram: e.target.value })} /></Field>
              <Field label="Comissão (%)"><Input type="number" min={0} max={100} step={0.5} value={editing.commission_pct} onChange={(e) => setEditing({ ...editing, commission_pct: e.target.value })} /></Field>
              <Field label="Apresentação" className="sm:col-span-2"><Textarea value={editing.bio} onChange={(e) => setEditing({ ...editing, bio: e.target.value })} /></Field>
            </div>
            <div className="sm:col-span-3">
              <p className="mb-1 text-xs font-medium text-ash">Serviços que realiza</p>
              <div className="flex flex-wrap gap-3">
                {services.data?.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="accent-[var(--color-accent)]" checked={editing.service_ids.includes(s.id)} onChange={(e) => setEditing({ ...editing, service_ids: e.target.checked ? [...editing.service_ids, s.id] : editing.service_ids.filter((x: number) => x !== s.id) })} />
                    {s.name}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-6 sm:col-span-3">
              <Toggle checked={editing.active} onChange={(v) => setEditing({ ...editing, active: v })} label="Ativo (recebe agendamentos)" />
              <Toggle checked={editing.show_on_site} onChange={(v) => setEditing({ ...editing, show_on_site: v })} label="Exibir na seção Equipe do site" />
            </div>
          </div>
        </Modal>
      )}

      {hours && (
        <Modal open onClose={() => setHours(null)} title={`Horários — ${hours.name}`} footer={<><Btn onClick={() => setHours(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={async () => {
          const r = await run(() => api.put(`/api/admin/professionals/${hours.id}/hours`, { custom: hours.custom, hours: hours.rows.map((h: any) => ({ weekday: Number(h.weekday), start_min: hhmmToMin(h.start), end_min: hhmmToMin(h.end) })) }), 'Horários salvos.');
          if (r) { setHours(null); reload(); }
        }}>Salvar</Btn></>}>
          <Toggle checked={hours.custom} onChange={(v) => setHours({ ...hours, custom: v })} label="Usar horário individual" />
          <p className="mt-2 text-xs text-smoke">Sem horário individual, o profissional segue o funcionamento da barbearia. Com horário individual, só atende nos intervalos abaixo (sempre dentro do expediente da barbearia). Dias sem intervalo = folga.</p>
          {hours.custom && (
            <div className="mt-4 space-y-2">
              {hours.rows.map((h: any, i: number) => (
                <div key={i} className="flex items-center gap-2">
                  <select className="admin-input !w-40" value={h.weekday} onChange={(e) => setHours({ ...hours, rows: hours.rows.map((x: any, k: number) => (k === i ? { ...x, weekday: e.target.value } : x)) })}>
                    {WEEKDAYS.map((w, k) => <option key={k} value={k}>{w}</option>)}
                  </select>
                  <Input type="time" className="!w-28" value={h.start} onChange={(e) => setHours({ ...hours, rows: hours.rows.map((x: any, k: number) => (k === i ? { ...x, start: e.target.value } : x)) })} />
                  <span className="text-smoke">–</span>
                  <Input type="time" className="!w-28" value={h.end} onChange={(e) => setHours({ ...hours, rows: hours.rows.map((x: any, k: number) => (k === i ? { ...x, end: e.target.value } : x)) })} />
                  <Btn size="sm" variant="subtle" aria-label="Remover" onClick={() => setHours({ ...hours, rows: hours.rows.filter((_: any, k: number) => k !== i) })}><Trash2 className="size-3.5" /></Btn>
                </div>
              ))}
              <Btn size="sm" icon={<Plus className="size-3.5" />} onClick={() => setHours({ ...hours, rows: [...hours.rows, { weekday: 2, start: '09:00', end: '18:00' }] })}>Adicionar intervalo</Btn>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
