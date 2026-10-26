import { useState } from 'react';
import { Search } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { ORDER_STATUS, PAYMENT_STATUS, brl, fmtDateTime, fmtPhone, waLink } from '../../lib/format';
import { Badge, Btn, Empty, Field, Input, Modal, PageHeader, Pagination, Select, Spinner, Table, useAction, useApi, useConfirm } from '../ui';

const MODES: Record<string, string> = { online: 'Online (Mercado Pago)', whatsapp: 'WhatsApp', loja: 'Na barbearia' };

export default function Orders() {
  const [q, setQ] = useState('');
  const [p, setP] = useState({ q: '', status: '', payment_status: '', page: 1 });
  const { data, reload } = useApi<any>(`/api/admin/orders${qs(p)}`);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <PageHeader title="Pedidos" subtitle="Pedidos das duas lojas. O estoque é reservado na criação e devolvido no cancelamento." />
      <div className="mb-4 flex flex-wrap gap-2">
        <form className="relative" onSubmit={(e) => { e.preventDefault(); setP({ ...p, q, page: 1 }); }}>
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-smoke" />
          <Input className="!w-64 !pl-8" placeholder="Código, cliente ou telefone" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <Select className="!w-auto" value={p.status} onChange={(e) => setP({ ...p, status: e.target.value, page: 1 })}><option value="">Todos os status</option>{Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        <Select className="!w-auto" value={p.payment_status} onChange={(e) => setP({ ...p, payment_status: e.target.value, page: 1 })}><option value="">Todos os pagamentos</option>{['pendente', 'aprovado', 'estornado'].map((k) => <option key={k} value={k}>{PAYMENT_STATUS[k].label}</option>)}</Select>
      </div>
      {!data ? <Spinner /> : data.items.length === 0 ? <Empty title="Nenhum pedido" /> : (
        <>
          <Table head={['Código', 'Data', 'Cliente', 'Itens', 'Total', 'Pagamento', 'Status']}>
            {data.items.map((o: any) => (
              <tr key={o.id} className="cursor-pointer hover:bg-white/[0.02]" onClick={() => setOpen(o.id)}>
                <td className="font-mono text-xs">{o.code}</td>
                <td className="whitespace-nowrap text-xs">{fmtDateTime(o.created_at)}</td>
                <td>{o.customer_name}<p className="text-xs text-smoke">{MODES[o.payment_mode]} · {o.delivery_method}</p></td>
                <td className="tabular-nums">{o.items_count}</td>
                <td className="tabular-nums">{brl(o.total_cents)}</td>
                <td><Badge tone={PAYMENT_STATUS[o.payment_status].tone}>{PAYMENT_STATUS[o.payment_status].label}</Badge></td>
                <td><Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Badge></td>
              </tr>
            ))}
          </Table>
          <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(page) => setP({ ...p, page })} />
        </>
      )}
      {open && <OrderDetail id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}

function OrderDetail({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { data: o, reload } = useApi<any>(`/api/admin/orders/${id}`);
  const meta = useApi<any>('/api/admin/finance/meta');
  const [method, setMethod] = useState('');
  const { run, busy } = useAction();
  const confirm = useConfirm();
  const done = () => { reload(); onChanged(); };
  return (
    <Modal open onClose={onClose} wide title={o ? `Pedido ${o.code}` : 'Pedido'}>
      {!o ? <Spinner /> : (
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap gap-2">
            <Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Badge>
            <Badge tone={PAYMENT_STATUS[o.payment_status].tone}>{PAYMENT_STATUS[o.payment_status].label}</Badge>
            <Badge>{MODES[o.payment_mode]}</Badge>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-smoke">Cliente</p>
              <p>{o.customer_name}</p>
              {o.customer_phone && <a className="text-accent" href={waLink(o.customer_phone)} target="_blank" rel="noopener noreferrer">{fmtPhone(o.customer_phone)}</a>}
              {o.customer_email && <p className="text-ash">{o.customer_email}</p>}
            </div>
            <div>
              <p className="text-xs text-smoke">{o.delivery_method === 'entrega' ? 'Entrega' : 'Retirada na barbearia'}</p>
              {o.address && <p>{o.address.street}, {o.address.number} {o.address.complement} — {o.address.neighborhood}, {o.address.city} · CEP {o.address.zip}</p>}
              {o.notes && <p className="mt-1 text-ash">Obs.: {o.notes}</p>}
            </div>
          </div>
          <ul className="divide-y divide-white/[0.05] border-y border-white/[0.05]">
            {o.items.map((i: any) => <li key={i.id} className="flex justify-between py-1.5"><span>{i.qty}× {i.name}{i.variant_name ? ` (${i.variant_name})` : ''} <span className="text-xs text-smoke">{i.store === 'barber' ? 'Barber Shop' : 'Shop'}</span></span><span className="tabular-nums">{brl(i.unit_price_cents * i.qty)}</span></li>)}
          </ul>
          <dl className="ml-auto max-w-xs space-y-1">
            <div className="flex justify-between"><dt className="text-ash">Subtotal</dt><dd>{brl(o.subtotal_cents)}</dd></div>
            {o.discount_cents > 0 && <div className="flex justify-between"><dt className="text-ash">Descontos</dt><dd>− {brl(o.discount_cents)}</dd></div>}
            <div className="flex justify-between"><dt className="text-ash">Entrega</dt><dd>{brl(o.shipping_cents)}</dd></div>
            <div className="flex justify-between font-semibold"><dt>Total</dt><dd>{brl(o.total_cents)}</dd></div>
          </dl>

          {o.status !== 'cancelado' && (
            <div className="space-y-3 border-t border-white/[0.06] pt-4">
              {o.payment_status === 'pendente' && o.payment_mode !== 'online' && (
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="Confirmar pagamento recebido"><Select className="!w-56" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Forma de pagamento…</option>{meta.data?.methods.filter((m: any) => m.active).map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
                  <Btn variant="primary" disabled={!method} loading={busy} onClick={async () => { if (await run(() => api.post(`/api/admin/orders/${id}/mark-paid`, { payment_method_id: Number(method) }), 'Pagamento registrado no pedido e no financeiro.')) done(); }}>Marcar como pago</Btn>
                </div>
              )}
              {o.payment_status === 'pendente' && o.payment_mode === 'online' && <p className="text-xs text-ash">Pagamento online: a aprovação é registrada automaticamente quando o Mercado Pago confirmar.</p>}
              <div className="flex flex-wrap gap-2">
                {[['em_separacao', 'Em separação'], ['pronto', 'Pronto p/ retirada'], ['enviado', 'Enviado'], ['entregue', 'Entregue']].map(([k, l]) => (
                  <Btn key={k} size="sm" disabled={o.status === k} onClick={async () => { if (await run(() => api.patch(`/api/admin/orders/${id}/status`, { status: k }), 'Status atualizado.')) done(); }}>{l}</Btn>
                ))}
                <Btn size="sm" variant="danger" onClick={async () => {
                  const reason = await confirm({ title: 'Cancelar pedido', danger: true, reason: true, confirm: 'Cancelar pedido', text: o.payment_status === 'aprovado'
                    ? 'O pedido já foi pago: o estoque volta, a receita é marcada como estornada e um reembolso é lançado no financeiro. Pagamentos online devem ser reembolsados também no painel do Mercado Pago.'
                    : 'O estoque reservado será devolvido e a receita prevista cancelada.' });
                  if (reason === false) return;
                  if (await run(() => api.post(`/api/admin/orders/${id}/cancel`, { reason }), 'Pedido cancelado.')) done();
                }}>Cancelar pedido</Btn>
              </div>
            </div>
          )}

          {o.payments.length > 0 && (
            <div><p className="mb-1 text-xs uppercase tracking-wider text-smoke">Pagamentos</p>
              <ul className="space-y-1">{o.payments.map((pm: any) => <li key={pm.id}>{fmtDateTime(pm.created_at)} · {pm.provider}{pm.method ? ` (${pm.method})` : ''} · {brl(pm.amount_cents)} · <Badge tone={pm.status === 'aprovado' ? 'ok' : 'muted'}>{pm.status}</Badge></li>)}</ul>
            </div>
          )}
          <div><p className="mb-1 text-xs uppercase tracking-wider text-smoke">Histórico</p>
            <ol className="space-y-1 border-l border-white/10 pl-4 text-xs">{o.events.map((e: any, i: number) => <li key={i}><span className="text-smoke">{fmtDateTime(e.at)}</span> — {e.action} {e.user_name ? `por ${e.user_name}` : ''} <span className="text-smoke">{e.details}</span></li>)}</ol>
          </div>
        </div>
      )}
    </Modal>
  );
}
