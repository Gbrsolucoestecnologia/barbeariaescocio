import { useState } from 'react';
import { Search, ShieldOff } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { APPT_STATUS, ORDER_STATUS, brl, fmtDate, fmtDateTime, fmtPhone, waLink } from '../../lib/format';
import { useAuth } from '../auth';
import { Badge, Btn, Empty, Field, Input, Modal, PageHeader, Pagination, Select, Spinner, Stat, Table, Textarea, useAction, useApi, useConfirm } from '../ui';

export default function Clients() {
  const [q, setQ] = useState('');
  const [params, setParams] = useState({ q: '', filter: '', sort: '', page: 1 });
  const { data, reload } = useApi<any>(`/api/admin/clients${qs(params)}`);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <PageHeader title="Clientes" subtitle="Cadastro centralizado. Dados pessoais protegidos pela LGPD — acesso registrado por permissão." />
      <div className="mb-4 flex flex-wrap gap-2">
        <form className="relative" onSubmit={(e) => { e.preventDefault(); setParams({ ...params, q, page: 1 }); }}>
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-smoke" />
          <Input className="!w-72 !pl-8" placeholder="Nome, telefone ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <Select className="!w-auto" value={params.filter} onChange={(e) => setParams({ ...params, filter: e.target.value, page: 1 })}>
          <option value="">Todos</option><option value="com_atendimentos">Com atendimentos</option><option value="com_compras">Com compras</option><option value="sem_retorno">Sem retorno há 60 dias</option>
        </Select>
        <Select className="!w-auto" value={params.sort} onChange={(e) => setParams({ ...params, sort: e.target.value })}>
          <option value="">Mais recentes</option><option value="nome">Nome</option><option value="gasto">Maior gasto</option><option value="recente">Último atendimento</option>
        </Select>
      </div>
      {!data ? <Spinner /> : data.items.length === 0 ? <Empty title="Nenhum cliente encontrado" text="Clientes são cadastrados automaticamente ao agendar ou comprar." /> : (
        <>
          <Table head={['Nome', 'Telefone', 'Primeiro atendimento', 'Último atendimento', 'Agend.', 'Pedidos', 'Total gasto']}>
            {data.items.map((c: any) => (
              <tr key={c.id} className="cursor-pointer hover:bg-white/[0.02]" onClick={() => setOpen(c.id)}>
                <td>{c.name} {c.anonymized_at && <Badge>Anonimizado</Badge>}</td>
                <td>{c.anonymized_at ? '—' : fmtPhone(c.phone)}</td>
                <td>{fmtDate(c.first_visit)}</td>
                <td>{fmtDate(c.last_visit)}</td>
                <td className="tabular-nums">{c.appointments_count}</td>
                <td className="tabular-nums">{c.orders_count}</td>
                <td className="tabular-nums">{brl(c.total_spent_cents)}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(page) => setParams({ ...params, page })} />
        </>
      )}
      {open && <ClientDetail id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}

function ClientDetail({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const { data: c, reload } = useApi<any>(`/api/admin/clients/${id}`);
  const [edit, setEdit] = useState<any>(null);
  const { run, busy } = useAction();
  const confirm = useConfirm();
  return (
    <Modal open onClose={onClose} wide title={c?.name ?? 'Cliente'}>
      {!c ? <Spinner /> : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Total gasto" value={brl(c.total_spent_cents)} />
            <Stat label="Agendamentos" value={c.appointments_count} />
            <Stat label="Primeiro atendimento" value={<span className="text-base">{fmtDate(c.first_visit)}</span>} />
            <Stat label="Último atendimento" value={<span className="text-base">{fmtDate(c.last_visit)}</span>} />
          </div>
          {edit ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
              <Field label="E-mail"><Input value={edit.email ?? ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
              <Field label="Observações internas" className="sm:col-span-2"><Textarea value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
              <div className="flex gap-2 sm:col-span-2"><Btn onClick={() => setEdit(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={async () => { if (await run(() => api.put(`/api/admin/clients/${id}`, edit), 'Cliente atualizado.')) { setEdit(null); reload(); onChanged(); } }}>Salvar</Btn></div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              {!c.anonymized_at && <a className="text-accent" href={waLink(c.phone)} target="_blank" rel="noopener noreferrer">{fmtPhone(c.phone)}</a>}
              <span className="text-ash">{c.email || 'Sem e-mail'}</span>
              <span className="text-smoke">Cadastro: {fmtDateTime(c.created_at)} · Consentimento: {c.consent_at ? fmtDateTime(c.consent_at) : 'não registrado'}</span>
              {c.notes && <p className="w-full text-ash">{c.notes}</p>}
              {can('clients.manage') && !c.anonymized_at && (
                <div className="flex w-full gap-2">
                  <Btn size="sm" onClick={() => setEdit({ name: c.name, email: c.email, notes: c.notes })}>Editar</Btn>
                  <Btn size="sm" variant="danger" icon={<ShieldOff className="size-3.5" />} onClick={async () => {
                    if (await confirm({ title: 'Anonimizar cliente (LGPD)', text: 'Nome, telefone, e-mail e endereços serão removidos de forma irreversível. Registros financeiros e históricos permanecem, sem identificação.', danger: true, confirm: 'Anonimizar' }) === false) return;
                    if (await run(() => api.post(`/api/admin/clients/${id}/anonymize`), 'Dados pessoais removidos.')) { reload(); onChanged(); }
                  }}>Anonimizar (pedido do titular)</Btn>
                </div>
              )}
            </div>
          )}
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-smoke">Histórico de agendamentos</p>
            {c.appointments.length === 0 ? <p className="text-sm text-smoke">Nenhum.</p> : (
              <ul className="divide-y divide-white/[0.05] text-sm">
                {c.appointments.map((a: any) => <li key={a.id} className="flex justify-between gap-2 py-1.5"><span>{fmtDate(a.date)} · {a.service_name} · {a.professional_name}</span><span className="flex gap-1">{brl(a.price_cents)} <Badge tone={APPT_STATUS[a.status].tone}>{APPT_STATUS[a.status].label}</Badge></span></li>)}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-smoke">Histórico de compras</p>
            {c.orders.length === 0 ? <p className="text-sm text-smoke">Nenhuma.</p> : (
              <ul className="divide-y divide-white/[0.05] text-sm">
                {c.orders.map((o: any) => <li key={o.id} className="flex justify-between gap-2 py-1.5"><span>{fmtDateTime(o.created_at)} · <span className="font-mono">{o.code}</span></span><span className="flex gap-1">{brl(o.total_cents)} <Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Badge></span></li>)}
              </ul>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
