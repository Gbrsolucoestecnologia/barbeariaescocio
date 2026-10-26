import { useEffect, useState } from 'react';
import { PackagePlus } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { brl, fmtDateTime, localToday } from '../../lib/format';
import { useAuth } from '../auth';
import { Badge, Btn, Card, Field, Input, Modal, MoneyInput, PageHeader, Pagination, Select, Spinner, Table, Toggle, useAction, useApi } from '../ui';

const REASONS: Record<string, string> = { venda: 'Venda', cancelamento: 'Cancelamento', compra: 'Compra', ajuste: 'Ajuste', devolucao: 'Devolução', inicial: 'Estoque inicial' };

export default function Stock() {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const { data, reload } = useApi<any>(`/api/admin/stock/movements${qs({ page })}`);
  const low = useApi<any>('/api/admin/products?status=baixo&per=100');
  const products = useApi<any>('/api/admin/products?per=200');
  const meta = useApi<any>(can('finance.view') ? '/api/admin/finance/meta' : null);
  const [mov, setMov] = useState<any>(null);
  const [variants, setVariants] = useState<any[]>([]);
  const { run, busy } = useAction();

  useEffect(() => {
    setVariants([]);
    if (!mov?.product_id) return;
    api.get(`/api/admin/products/${mov.product_id}`).then((p: any) => setVariants(p.variants)).catch(() => {});
  }, [mov?.product_id]);

  return (
    <>
      <PageHeader title="Estoque" subtitle="Toda alteração gera uma movimentação rastreável. Vendas baixam o estoque e cancelamentos o devolvem automaticamente."
        actions={<Btn variant="primary" icon={<PackagePlus className="size-4" />} onClick={() => setMov({ product_id: '', variant_id: '', type: 'compra', qty: 1, unit_cost_cents: 0, notes: '', create_expense: can('finance.manage'), supplier: '', due_date: localToday(), paid: false, payment_method_id: '' })}>Entrada / ajuste</Btn>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Estoque baixo">
          {!low.data ? <Spinner /> : low.data.items.length === 0 ? <p className="text-sm text-smoke">Nenhum produto abaixo do limite.</p> : (
            <ul className="space-y-1.5 text-sm">{low.data.items.map((p: any) => <li key={p.id} className="flex justify-between gap-2"><span className="truncate">{p.name}</span><Badge tone={p.stock === 0 ? 'danger' : 'warn'}>{p.stock} / mín. {p.low_stock_threshold}</Badge></li>)}</ul>
          )}
        </Card>
        <div className="lg:col-span-2">
          {!data ? <Spinner /> : (
            <>
              <Table head={['Data', 'Produto', 'Motivo', 'Qtd.', 'Custo unit.', 'Usuário']} empty={data.items.length === 0 ? <p className="p-6 text-center text-sm text-smoke">Nenhuma movimentação.</p> : undefined}>
                {data.items.map((m: any) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap text-xs">{fmtDateTime(m.at)}</td>
                    <td><p>{m.product_name}{m.variant_name && <span className="text-ash"> — {m.variant_name}</span>}</p><p className="text-xs text-smoke">{m.store === 'barber' ? 'Barber Shop' : 'Shop'}{m.ref_type === 'pedido' ? ` · pedido #${m.ref_id}` : ''}{m.notes ? ` · ${m.notes}` : ''}</p></td>
                    <td>{REASONS[m.reason]}</td>
                    <td className={`tabular-nums ${m.delta > 0 ? 'text-ok' : 'text-danger'}`}>{m.delta > 0 ? '+' : ''}{m.delta}</td>
                    <td className="tabular-nums">{m.unit_cost_cents != null ? brl(m.unit_cost_cents) : '—'}</td>
                    <td className="text-xs text-ash">{m.user_name ?? 'Sistema'}</td>
                  </tr>
                ))}
              </Table>
              <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
            </>
          )}
        </div>
      </div>

      {mov && (
        <Modal open onClose={() => setMov(null)} title="Movimentar estoque" footer={<><Btn onClick={() => setMov(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} disabled={!mov.product_id || !Number(mov.qty)} onClick={async () => {
          const body: any = { product_id: Number(mov.product_id), variant_id: mov.variant_id ? Number(mov.variant_id) : null, type: mov.type, qty: Number(mov.qty), unit_cost_cents: mov.type === 'compra' ? mov.unit_cost_cents : null, notes: mov.notes, create_expense: mov.type === 'compra' && mov.create_expense };
          if (body.create_expense) body.expense = { supplier: mov.supplier, due_date: mov.due_date, paid: mov.paid, payment_method_id: mov.payment_method_id ? Number(mov.payment_method_id) : null };
          if (await run(() => api.post('/api/admin/stock/movements', body), 'Estoque atualizado.')) { setMov(null); reload(); low.reload(); }
        }}>Registrar</Btn></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Produto *" className="sm:col-span-2"><Select value={mov.product_id} onChange={(e) => setMov({ ...mov, product_id: e.target.value, variant_id: '' })}><option value="">Selecione…</option>{products.data?.items.map((p: any) => <option key={p.id} value={p.id}>{p.name} ({p.store === 'barber' ? 'Barber Shop' : 'Shop'}) — {p.stock} un</option>)}</Select></Field>
            {variants.length > 0 && <Field label="Variação *" className="sm:col-span-2"><Select value={mov.variant_id} onChange={(e) => setMov({ ...mov, variant_id: e.target.value })}><option value="">Selecione…</option>{variants.map((v) => <option key={v.id} value={v.id}>{v.name} — {v.stock} un</option>)}</Select></Field>}
            <Field label="Tipo"><Select value={mov.type} onChange={(e) => setMov({ ...mov, type: e.target.value })}><option value="compra">Entrada por compra</option><option value="ajuste">Ajuste (inventário/perda)</option><option value="devolucao">Devolução de cliente</option></Select></Field>
            <Field label="Quantidade" hint={mov.type === 'ajuste' ? 'Use negativo para baixar (perda/avaria).' : undefined}><Input type="number" value={mov.qty} onChange={(e) => setMov({ ...mov, qty: e.target.value })} /></Field>
            {mov.type === 'compra' && <Field label="Custo unitário" hint="Atualiza o custo médio"><MoneyInput value={mov.unit_cost_cents} onChange={(v) => setMov({ ...mov, unit_cost_cents: v ?? 0 })} /></Field>}
            <Field label="Observação" className={mov.type === 'compra' ? '' : 'sm:col-span-2'}><Input value={mov.notes} onChange={(e) => setMov({ ...mov, notes: e.target.value })} /></Field>
            {mov.type === 'compra' && can('finance.manage') && (
              <div className="space-y-3 rounded-md border border-white/10 p-3 sm:col-span-2">
                <Toggle checked={mov.create_expense} onChange={(v) => setMov({ ...mov, create_expense: v })} label={`Lançar despesa de compra (${brl(mov.unit_cost_cents * Number(mov.qty || 0))})`} />
                {mov.create_expense && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Fornecedor"><Input value={mov.supplier} onChange={(e) => setMov({ ...mov, supplier: e.target.value })} /></Field>
                    <Field label="Vencimento"><Input type="date" value={mov.due_date} onChange={(e) => setMov({ ...mov, due_date: e.target.value })} /></Field>
                    <Toggle checked={mov.paid} onChange={(v) => setMov({ ...mov, paid: v })} label="Já foi pago" />
                    {mov.paid && <Select value={mov.payment_method_id} onChange={(e) => setMov({ ...mov, payment_method_id: e.target.value })}><option value="">Forma de pagamento…</option>{meta.data?.methods.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
