import { useState } from 'react';
import { AlertTriangle, Download, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { ENTRY_STATUS, brl, fmtDate, fmtDateTime, localToday, monthBounds } from '../../lib/format';
import { useAuth } from '../auth';
import { BarsChart } from '../charts';
import { Badge, Btn, Card, Empty, Field, Input, Modal, MoneyInput, PageHeader, Pagination, PeriodFilter, Select, Spinner, Stat, Table, Tabs, Textarea, Toggle, ImageField, useAction, useApi, useConfirm } from '../ui';

type Tab = 'visao' | 'receitas' | 'despesas' | 'contas' | 'fluxo' | 'cadastros' | 'relatorios';

export default function Finance({ reportsOnly = false }: { reportsOnly?: boolean }) {
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>(reportsOnly ? 'relatorios' : 'visao');
  const [period, setPeriod] = useState(monthBounds(localToday()));
  const tabs: { key: Tab; label: string }[] = reportsOnly ? [] : [
    { key: 'visao', label: 'Visão geral' }, { key: 'receitas', label: 'Receitas' }, { key: 'despesas', label: 'Despesas' },
    { key: 'contas', label: 'Contas a pagar/receber' }, { key: 'fluxo', label: 'Fluxo de caixa' }, { key: 'cadastros', label: 'Formas de pagamento e categorias' },
    ...(can('reports.view', 'finance.view') ? [{ key: 'relatorios' as Tab, label: 'Relatórios' }] : []),
  ];
  return (
    <>
      <PageHeader title={reportsOnly ? 'Relatórios' : 'Financeiro'} subtitle="Valores previstos (faturamento/contas em aberto) são sempre separados dos efetivamente recebidos e pagos." />
      {!reportsOnly && <Tabs tabs={tabs} value={tab} onChange={setTab} />}
      {tab !== 'cadastros' && <div className="mb-5"><PeriodFilter from={period.from} to={period.to} onChange={(from, to) => setPeriod({ from, to })} /></div>}
      {tab === 'visao' && <Overview period={period} />}
      {tab === 'receitas' && <Entries type="receita" period={period} />}
      {tab === 'despesas' && <Entries type="despesa" period={period} />}
      {tab === 'contas' && <Entries period={period} accounts />}
      {tab === 'fluxo' && <CashFlow period={period} />}
      {tab === 'cadastros' && <Registries />}
      {tab === 'relatorios' && <Reports period={period} />}
    </>
  );
}

function Overview({ period }: { period: { from: string; to: string } }) {
  const { data } = useApi<any>(`/api/admin/finance/overview${qs(period)}`);
  if (!data) return <Spinner />;
  const r = data.realized;
  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ok">Realizado no período (dinheiro que entrou/saiu)</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Saldo atual calculado" value={brl(data.balance_cents)} tone={data.balance_cents >= 0 ? undefined : 'danger'} hint="Saldo inicial + tudo realizado até hoje" />
          <Stat label="Receitas recebidas" value={brl(r.income_gross)} tone="ok" hint={`Líquido ${brl(r.income_net)} (taxas ${brl(r.income_fees)})`} />
          <Stat label="Despesas pagas" value={brl(r.expense)} tone={r.expense ? 'danger' : undefined} />
          <Stat label="Resultado do período" value={brl(r.result)} tone={r.result >= 0 ? 'ok' : 'danger'} />
          <Stat label="Faturamento (competência)" value={brl(data.billed.total)} hint={`Serviços ${brl(data.billed.services)} · Vendas ${brl(data.billed.sales)}`} />
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-warn">Previsto / em aberto (ainda não é dinheiro em caixa)</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Contas a receber" value={brl(data.receivable.v)} hint={`${data.receivable.n} lançamento(s)`} />
          <Stat label="Contas a pagar" value={brl(data.payable.v)} hint={`${data.payable.n} lançamento(s)`} />
          <Stat label="Recebíveis atrasados" value={brl(data.overdue_receivable.v)} tone={data.overdue_receivable.v ? 'warn' : undefined} />
          <Stat label="Pagamentos atrasados" value={brl(data.overdue_payable.v)} tone={data.overdue_payable.v ? 'danger' : undefined} />
          <Stat label="Agendamentos previstos" value={brl(data.forecast_appointments.v)} hint={`${data.forecast_appointments.n} atendimento(s) futuros no período — não é receita`} />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Comparativo mensal (realizado, líquido)" className="lg:col-span-2">
          <BarsChart data={data.months} x="month" money series={[{ key: 'income', name: 'Recebido' }, { key: 'expense', name: 'Pago' }]} />
        </Card>
        <Card title={<span className="flex items-center gap-2"><AlertTriangle className="size-4 text-warn" /> Vencidas e a vencer (7 dias)</span>}>
          {data.alerts.length === 0 ? <p className="text-sm text-smoke">Nenhuma conta vencendo.</p> : (
            <ul className="space-y-2 text-sm">
              {data.alerts.map((e: any) => (
                <li key={e.id} className="flex justify-between gap-2">
                  <span className="min-w-0"><span className="block truncate">{e.description}</span><span className={`text-xs ${e.overdue ? 'text-danger' : 'text-ash'}`}>{e.type === 'receita' ? 'Receber' : 'Pagar'} · {fmtDate(e.due_date)}{e.overdue && ' · atrasada'}</span></span>
                  <span className="tabular-nums">{brl(e.amount_cents - e.paid_cents)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function Entries({ type, period, accounts }: { type?: 'receita' | 'despesa'; period: { from: string; to: string }; accounts?: boolean }) {
  const { can } = useAuth();
  const manage = can('finance.manage');
  const [q, setQ] = useState('');
  const [f, setF] = useState({ q: '', status: accounts ? 'aberto' : '', category_id: '', origin_type: '', page: 1, accType: '' });
  const url = `/api/admin/finance/entries${qs({ type: accounts ? f.accType : type, status: f.status, category_id: f.category_id, origin_type: f.origin_type, q: f.q, page: f.page, from: accounts && f.status !== 'pago' ? '' : period.from, to: accounts && f.status !== 'pago' ? '' : period.to, date_field: accounts ? 'due' : 'competence' })}`;
  const { data, reload } = useApi<any>(url);
  const meta = useApi<any>('/api/admin/finance/meta');
  const [form, setForm] = useState<any>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const label = type === 'receita' ? 'receita' : type === 'despesa' ? 'despesa' : 'conta';

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form className="relative" onSubmit={(e) => { e.preventDefault(); setF({ ...f, q, page: 1 }); }}>
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-smoke" />
          <Input className="!w-56 !pl-8" placeholder="Descrição ou fornecedor" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        {accounts && <Select className="!w-auto" value={f.accType} onChange={(e) => setF({ ...f, accType: e.target.value, page: 1 })}><option value="">A pagar e a receber</option><option value="receita">A receber</option><option value="despesa">A pagar</option></Select>}
        <Select className="!w-auto" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })}>
          <option value="">Todos os status</option><option value="aberto">Em aberto</option><option value="atrasado">Atrasadas</option><option value="vence7">Vencem em 7 dias</option>
          {Object.entries(ENTRY_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        {!accounts && <Select className="!w-auto" value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value, page: 1 })}><option value="">Todas as categorias</option>{meta.data?.categories.filter((c: any) => c.type === type).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
        {!accounts && <Select className="!w-auto" value={f.origin_type} onChange={(e) => setF({ ...f, origin_type: e.target.value, page: 1 })}><option value="">Todas as origens</option><option value="manual">Manual</option><option value="agendamento">Atendimentos</option><option value="pedido">Pedidos</option><option value="compra">Compras de mercadoria</option><option value="estorno">Estornos</option></Select>}
        {manage && <Btn variant="primary" className="ml-auto" icon={<Plus className="size-4" />} onClick={() => setForm({ type: type ?? 'despesa', description: '', category_id: '', amount_cents: 0, competence_date: localToday(), due_date: localToday(), payment_method_id: '', supplier: '', notes: '', attachment_url: '', recurrence: 'nenhuma', repeat: 12, installments: 1, paid_now: false, paid_at: localToday() })}>Nova {label}</Btn>}
      </div>
      {accounts && <p className="mb-3 text-xs text-smoke">Contas só são quitadas com pagamento registrado — o cadastro, por si só, não quita nada. Filtrando "em aberto" o período é ignorado e todos os vencimentos aparecem.</p>}
      {!data ? <Spinner /> : data.items.length === 0 ? <Empty title="Nenhum lançamento encontrado" text="Ajuste os filtros ou o período." /> : (
        <>
          <Table head={['', 'Descrição', 'Categoria', accounts ? 'Vencimento' : 'Competência', 'Valor', 'Pago', 'Status']}>
            {data.items.map((e: any) => (
              <tr key={e.id} className="cursor-pointer hover:bg-white/[0.02]" onClick={() => setDetail(e.id)}>
                <td><Badge tone={e.type === 'receita' ? 'ok' : 'danger'}>{e.type === 'receita' ? '+' : '−'}</Badge></td>
                <td><p>{e.description}</p><p className="text-xs text-smoke">{e.origin_type !== 'manual' && `${e.origin_type} · `}{e.supplier}{e.installment_total ? ` · parcela ${e.installment_no}/${e.installment_total}` : ''}{e.recurrence === 'mensal' ? ' · recorrente' : ''}</p></td>
                <td className="text-ash">{e.category_name}</td>
                <td className="whitespace-nowrap">{fmtDate(accounts ? e.due_date : e.competence_date)}{e.overdue && <span className="ml-1"><Badge tone="danger">Atrasada</Badge></span>}</td>
                <td className="tabular-nums">{brl(e.amount_cents)}</td>
                <td className="tabular-nums text-ash">{brl(e.paid_cents)}</td>
                <td><Badge tone={ENTRY_STATUS[e.status].tone}>{ENTRY_STATUS[e.status].label}</Badge></td>
              </tr>
            ))}
          </Table>
          <div className="mt-2 flex justify-end gap-4 text-xs text-ash">Total: <span className="text-bone">{brl(data.sums.amount)}</span> Pago/recebido: <span className="text-bone">{brl(data.sums.paid)}</span></div>
          <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(page) => setF({ ...f, page })} />
        </>
      )}
      {form && <EntryForm value={form} meta={meta.data} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
      {detail && <EntryDetail id={detail} meta={meta.data} onClose={() => setDetail(null)} onChanged={reload} />}
    </>
  );
}

function EntryForm({ value, meta, onClose, onSaved }: { value: any; meta: any; onClose: () => void; onSaved: () => void }) {
  const [e, setE] = useState(value);
  const { run, busy } = useAction();
  const editing = !!e.id;
  const set = (k: string, v: any) => setE((o: any) => ({ ...o, [k]: v }));
  const save = async () => {
    const body: any = {
      description: e.description, category_id: Number(e.category_id), amount_cents: e.amount_cents, competence_date: e.competence_date, due_date: e.due_date,
      payment_method_id: e.payment_method_id ? Number(e.payment_method_id) : null, supplier: e.supplier ?? '', notes: e.notes ?? '', attachment_url: e.attachment_url || null,
    };
    if (!editing) Object.assign(body, { type: e.type, recurrence: e.recurrence, repeat: Number(e.repeat), installments: Number(e.installments), paid_now: e.paid_now, paid_at: e.paid_at });
    if (await run(() => (editing ? api.put(`/api/admin/finance/entries/${e.id}`, body) : api.post('/api/admin/finance/entries', body)), 'Lançamento salvo.')) onSaved();
  };
  return (
    <Modal open onClose={onClose} wide title={editing ? 'Editar lançamento' : 'Novo lançamento'} footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn variant="primary" loading={busy} disabled={!e.description || !e.category_id || e.amount_cents <= 0} onClick={save}>Salvar</Btn></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        {!editing && <Field label="Tipo"><Select value={e.type} onChange={(x) => setE({ ...e, type: x.target.value, category_id: '' })}><option value="receita">Receita (a receber)</option><option value="despesa">Despesa (a pagar)</option></Select></Field>}
        <Field label="Descrição *" className={editing ? 'sm:col-span-3' : 'sm:col-span-2'}><Input value={e.description} onChange={(x) => set('description', x.target.value)} /></Field>
        <Field label="Categoria *"><Select value={e.category_id} onChange={(x) => set('category_id', x.target.value)}><option value="">Selecione…</option>{meta?.categories.filter((c: any) => c.type === e.type && c.active).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label={e.installments > 1 ? 'Valor total *' : 'Valor *'}><MoneyInput value={e.amount_cents} onChange={(v) => set('amount_cents', v ?? 0)} disabled={editing && e.origin_type !== 'manual'} /></Field>
        <Field label="Forma de pagamento"><Select value={e.payment_method_id ?? ''} onChange={(x) => set('payment_method_id', x.target.value)}><option value="">—</option>{meta?.methods.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Data de competência"><Input type="date" value={e.competence_date} onChange={(x) => set('competence_date', x.target.value)} /></Field>
        <Field label="Vencimento"><Input type="date" value={e.due_date} onChange={(x) => set('due_date', x.target.value)} /></Field>
        <Field label={e.type === 'despesa' ? 'Fornecedor' : 'Origem / pagador'}><Input value={e.supplier ?? ''} onChange={(x) => set('supplier', x.target.value)} /></Field>
        {!editing && (
          <div className="grid gap-3 rounded-md border border-white/10 p-3 sm:col-span-3 sm:grid-cols-3">
            <Field label="Parcelamento" hint="Divide o valor em parcelas mensais"><Input type="number" min={1} max={48} value={e.installments} onChange={(x) => setE({ ...e, installments: Number(x.target.value), recurrence: Number(x.target.value) > 1 ? 'nenhuma' : e.recurrence })} /></Field>
            <Field label="Recorrência"><Select value={e.recurrence} disabled={e.installments > 1} onChange={(x) => set('recurrence', x.target.value)}><option value="nenhuma">Não se repete</option><option value="mensal">Mensal</option></Select></Field>
            {e.recurrence === 'mensal' && <Field label="Repetir por (meses)"><Input type="number" min={1} max={36} value={e.repeat} onChange={(x) => set('repeat', x.target.value)} /></Field>}
            <div className="sm:col-span-3"><Toggle checked={e.paid_now} onChange={(v) => set('paid_now', v)} label={`Já ${e.type === 'receita' ? 'recebido' : 'pago'} (registrar pagamento da 1ª ocorrência)`} /></div>
            {e.paid_now && <Field label={`Data do ${e.type === 'receita' ? 'recebimento' : 'pagamento'}`}><Input type="date" value={e.paid_at} onChange={(x) => set('paid_at', x.target.value)} /></Field>}
          </div>
        )}
        <Field label="Observações" className="sm:col-span-2"><Textarea rows={3} value={e.notes ?? ''} onChange={(x) => set('notes', x.target.value)} /></Field>
        <div><ImageField label="Comprovante (imagem)" value={e.attachment_url ?? ''} onChange={(u) => set('attachment_url', u)} aspect="aspect-[4/3]" /></div>
      </div>
    </Modal>
  );
}

function EntryDetail({ id, meta, onClose, onChanged }: { id: number; meta: any; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const manage = can('finance.manage');
  const { data: e, reload } = useApi<any>(`/api/admin/finance/entries/${id}`);
  const [pay, setPay] = useState<any>(null);
  const [edit, setEdit] = useState(false);
  const { run, busy } = useAction();
  const confirm = useConfirm();
  const done = () => { reload(); onChanged(); };
  if (edit && e) return <EntryForm value={{ ...e, category_id: String(e.category_id), payment_method_id: e.payment_method_id ? String(e.payment_method_id) : '' }} meta={meta} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); done(); }} />;
  const open = e ? e.amount_cents - e.paid_cents : 0;
  return (
    <Modal open onClose={onClose} wide title={e?.description ?? 'Lançamento'}>
      {!e ? <Spinner /> : (
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap gap-2"><Badge tone={e.type === 'receita' ? 'ok' : 'danger'}>{e.type}</Badge><Badge tone={ENTRY_STATUS[e.status].tone}>{ENTRY_STATUS[e.status].label}</Badge><Badge>Origem: {e.origin_type}{e.origin_id ? ` #${e.origin_id}` : ''}</Badge>{e.reversal && <Badge tone="warn">{e.reversal_of_id ? 'Estorno de' : 'Estornado em'} #{e.reversal.id}</Badge>}</div>
          <dl className="grid gap-3 sm:grid-cols-4">
            <div><dt className="text-xs text-smoke">Valor</dt><dd className="text-lg">{brl(e.amount_cents)}</dd></div>
            <div><dt className="text-xs text-smoke">Pago/recebido</dt><dd className="text-lg">{brl(e.paid_cents)}</dd></div>
            <div><dt className="text-xs text-smoke">Em aberto</dt><dd className="text-lg">{brl(Math.max(0, open))}</dd></div>
            <div><dt className="text-xs text-smoke">Taxas</dt><dd className="text-lg">{brl(e.fee_cents)}</dd></div>
            <div><dt className="text-xs text-smoke">Categoria</dt><dd>{e.category_name}</dd></div>
            <div><dt className="text-xs text-smoke">Competência</dt><dd>{fmtDate(e.competence_date)}</dd></div>
            <div><dt className="text-xs text-smoke">Vencimento</dt><dd>{fmtDate(e.due_date)}</dd></div>
            <div><dt className="text-xs text-smoke">Fornecedor</dt><dd>{e.supplier || '—'}</dd></div>
            {e.notes && <div className="sm:col-span-4"><dt className="text-xs text-smoke">Observações</dt><dd>{e.notes}</dd></div>}
            {e.attachment_url && <div className="sm:col-span-4"><dt className="text-xs text-smoke">Comprovante</dt><dd><a className="text-accent" href={e.attachment_url} target="_blank" rel="noopener noreferrer">Abrir anexo</a></dd></div>}
          </dl>
          {manage && !['cancelado', 'estornado'].includes(e.status) && (
            <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-4">
              {open > 0 && <Btn variant="primary" onClick={() => setPay({ amount_cents: open, paid_at: localToday(), payment_method_id: e.payment_method_id ?? '', notes: '' })}>Registrar {e.type === 'receita' ? 'recebimento' : 'pagamento'}</Btn>}
              <Btn icon={<Pencil className="size-4" />} onClick={() => setEdit(true)}>Editar</Btn>
              {['manual', 'compra'].includes(e.origin_type) && <Btn variant="danger" onClick={async () => {
                const reason = await confirm({ title: 'Cancelar lançamento', reason: true, danger: true, text: e.paid_cents > 0 ? 'Já há pagamentos: será criado um estorno vinculado e o original fica registrado como estornado.' : 'O lançamento ficará como cancelado (o histórico é mantido).' });
                if (reason === false) return;
                if (await run(() => api.post(`/api/admin/finance/entries/${id}/cancel`, { reason }), 'Lançamento cancelado.')) done();
              }}>Cancelar / estornar</Btn>}
            </div>
          )}
          {pay && (
            <div className="grid gap-3 rounded-lg border border-white/10 p-4 sm:grid-cols-4">
              <Field label="Valor (parcial permitido)"><MoneyInput value={pay.amount_cents} onChange={(v) => setPay({ ...pay, amount_cents: v ?? 0 })} /></Field>
              <Field label="Data"><Input type="date" value={pay.paid_at} onChange={(x) => setPay({ ...pay, paid_at: x.target.value })} /></Field>
              <Field label="Forma"><Select value={pay.payment_method_id} onChange={(x) => setPay({ ...pay, payment_method_id: x.target.value })}><option value="">—</option>{meta?.methods.map((m: any) => <option key={m.id} value={m.id}>{m.name}{m.fee_pct ? ` (${m.fee_pct}%)` : ''}</option>)}</Select></Field>
              <Field label="Observação"><Input value={pay.notes} onChange={(x) => setPay({ ...pay, notes: x.target.value })} /></Field>
              <div className="flex justify-end gap-2 sm:col-span-4">
                <Btn onClick={() => setPay(null)}>Cancelar</Btn>
                <Btn variant="primary" loading={busy} disabled={pay.amount_cents <= 0} onClick={async () => {
                  if (await run(() => api.post(`/api/admin/finance/entries/${id}/payments`, { ...pay, payment_method_id: pay.payment_method_id ? Number(pay.payment_method_id) : null }), 'Pagamento registrado.')) { setPay(null); done(); }
                }}>Confirmar</Btn>
              </div>
            </div>
          )}
          <div>
            <p className="mb-1 text-xs uppercase tracking-wider text-smoke">Pagamentos registrados</p>
            {e.payments.length === 0 ? <p className="text-smoke">Nenhum pagamento — valor ainda não realizado.</p> : (
              <ul className="space-y-1">{e.payments.map((p: any) => (
                <li key={p.id} className="flex items-center justify-between gap-2"><span>{fmtDate(p.paid_at)} · {brl(p.amount_cents)}{p.fee_cents ? ` (taxa ${brl(p.fee_cents)})` : ''} · {p.method_name ?? '—'} <span className="text-xs text-smoke">{p.user_name}</span></span>
                  {manage && e.status !== 'estornado' && <Btn size="sm" variant="subtle" aria-label="Remover pagamento" onClick={async () => {
                    const reason = await confirm({ title: 'Remover este pagamento?', text: 'Use para corrigir lançamentos errados. A remoção fica registrada no histórico.', reason: true, danger: true });
                    if (reason === false) return;
                    if (await run(() => api.del(`/api/admin/finance/payments/${p.id}?reason=${encodeURIComponent(reason)}`), 'Pagamento removido.')) done();
                  }}><Trash2 className="size-3.5" /></Btn>}
                </li>
              ))}</ul>
            )}
          </div>
          {e.group.length > 1 && <div><p className="mb-1 text-xs uppercase tracking-wider text-smoke">Parcelas / recorrências</p><ul className="space-y-0.5 text-xs">{e.group.map((g: any) => <li key={g.id} className={g.id === e.id ? 'text-bone' : 'text-ash'}>{fmtDate(g.due_date)} · {brl(g.amount_cents)} · {ENTRY_STATUS[g.status].label}</li>)}</ul></div>}
          <div><p className="mb-1 text-xs uppercase tracking-wider text-smoke">Histórico de alterações</p>
            <ol className="space-y-1 border-l border-white/10 pl-4 text-xs">{e.events.map((ev: any) => <li key={ev.id}><span className="text-smoke">{fmtDateTime(ev.at)}</span> — {ev.action} {ev.user_name && `por ${ev.user_name}`} <span className="text-smoke">{ev.details}</span></li>)}</ol>
          </div>
        </div>
      )}
    </Modal>
  );
}

function CashFlow({ period }: { period: { from: string; to: string } }) {
  const [group, setGroup] = useState<'day' | 'month'>('day');
  const { data } = useApi<any>(`/api/admin/finance/cashflow${qs({ ...period, group })}`);
  if (!data) return <Spinner />;
  const diff = (a: number, b: number) => (b ? `${a >= b ? '▲' : '▼'} ${Math.abs(Math.round(((a - b) / Math.abs(b)) * 100))}% vs período anterior` : 'sem base anterior');
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Saldo inicial do período" value={brl(data.opening)} />
        <Stat label="Entradas recebidas (líquidas)" value={brl(data.inflow)} tone="ok" hint={diff(data.inflow, data.previous.inflow)} />
        <Stat label="Saídas pagas" value={brl(data.outflow)} tone="danger" hint={diff(data.outflow, data.previous.outflow)} />
        <Stat label="Saldo final calculado" value={brl(data.closing)} tone={data.closing >= 0 ? undefined : 'danger'} />
      </div>
      <Card title="Movimento realizado" actions={<Select className="!w-auto !py-1" value={group} onChange={(e) => setGroup(e.target.value as any)}><option value="day">Por dia</option><option value="month">Por mês</option></Select>}>
        <BarsChart data={data.series} x="bucket" money series={[{ key: 'inflow', name: 'Entradas' }, { key: 'outflow', name: 'Saídas' }]} />
        {data.series.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm"><thead className="text-left text-[0.68rem] uppercase text-smoke"><tr><th>Data</th><th>Entradas</th><th>Saídas</th><th>Líquido</th><th>Saldo</th></tr></thead>
              <tbody className="[&_td]:py-1">{data.series.map((s: any) => <tr key={s.bucket}><td>{s.bucket.length === 10 ? fmtDate(s.bucket) : s.bucket}</td><td className="text-ok">{brl(s.inflow)}</td><td className="text-danger">{brl(s.outflow)}</td><td>{brl(s.net)}</td><td>{brl(s.balance)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title="Projeção (separada do realizado)">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="A receber até o fim do período" value={brl(data.projection.inflow)} />
          <Stat label="A pagar até o fim do período" value={brl(data.projection.outflow)} />
          <Stat label="Saldo projetado" value={brl(data.projection.projected_closing)} hint="Saldo final + a receber − a pagar" />
          <Stat label="Agendamentos futuros" value={brl(data.projection.appointments_cents)} hint={`${data.projection.appointments_count} atendimento(s) — estimativa, não incluída no saldo`} />
        </div>
      </Card>
    </div>
  );
}

function Registries() {
  const { can } = useAuth();
  const manage = can('finance.manage');
  const { data, reload } = useApi<any>('/api/admin/finance/meta');
  const [m, setM] = useState<any>(null);
  const [cat, setCat] = useState<any>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const { run, busy } = useAction();
  if (!data) return <Spinner />;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Formas de pagamento e taxas" actions={manage && <Btn size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setM({ name: '', fee_pct: 0, fee_fixed_cents: 0, active: true })}>Nova</Btn>}>
        <p className="mb-3 text-xs text-smoke">A taxa é descontada automaticamente nos recebimentos, registrando o valor líquido.</p>
        <ul className="divide-y divide-white/[0.05] text-sm">
          {data.methods.map((x: any) => (
            <li key={x.id} className="flex items-center justify-between py-2"><span>{x.name} {!x.active && <Badge>Inativa</Badge>}</span><span className="flex items-center gap-3 text-ash">{x.fee_pct}% + {brl(x.fee_fixed_cents)}{manage && <Btn size="sm" variant="subtle" aria-label="Editar" onClick={() => setM({ ...x, active: !!x.active })}><Pencil className="size-3.5" /></Btn>}</span></li>
          ))}
        </ul>
      </Card>
      <div className="space-y-6">
        <Card title="Saldo inicial do caixa">
          <p className="mb-2 text-xs text-smoke">Base para o saldo calculado e o fluxo de caixa.</p>
          <div className="flex items-end gap-2">
            <Field label="Valor"><MoneyInput value={opening ?? data.openingBalanceCents} onChange={(v) => setOpening(v ?? 0)} disabled={!manage} /></Field>
            {manage && <Btn variant="primary" disabled={opening == null} loading={busy} onClick={async () => { if (await run(() => api.put('/api/admin/finance/opening-balance', { openingBalanceCents: opening }), 'Saldo inicial salvo.')) { setOpening(null); reload(); } }}>Salvar</Btn>}
          </div>
        </Card>
        <Card title="Categorias" actions={manage && <Btn size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setCat({ type: 'despesa', name: '' })}>Nova</Btn>}>
          {(['receita', 'despesa'] as const).map((t) => (
            <div key={t} className="mb-3">
              <p className="mb-1 text-xs uppercase text-smoke">{t === 'receita' ? 'Receitas' : 'Despesas'}</p>
              <div className="flex flex-wrap gap-1.5">{data.categories.filter((c: any) => c.type === t).map((c: any) => (
                <button key={c.id} disabled={!manage} onClick={() => setCat({ ...c, active: !!c.active })} className="rounded-full border border-white/10 px-2.5 py-1 text-xs hover:border-white/30">{c.name}{!c.active && ' (inativa)'}</button>
              ))}</div>
            </div>
          ))}
        </Card>
      </div>
      {m && (
        <Modal open onClose={() => setM(null)} title="Forma de pagamento" footer={<><Btn onClick={() => setM(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={async () => {
          const body = { name: m.name, fee_pct: Number(m.fee_pct), fee_fixed_cents: m.fee_fixed_cents, active: m.active };
          if (await run(() => (m.id ? api.put(`/api/admin/finance/payment-methods/${m.id}`, body) : api.post('/api/admin/finance/payment-methods', body)), 'Salvo.')) { setM(null); reload(); }
        }}>Salvar</Btn></>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nome" className="sm:col-span-3"><Input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} /></Field>
            <Field label="Taxa (%)"><Input type="number" min={0} max={30} step={0.01} value={m.fee_pct} onChange={(e) => setM({ ...m, fee_pct: e.target.value })} /></Field>
            <Field label="Taxa fixa"><MoneyInput value={m.fee_fixed_cents} onChange={(v) => setM({ ...m, fee_fixed_cents: v ?? 0 })} /></Field>
            <div className="flex items-end"><Toggle checked={m.active} onChange={(v) => setM({ ...m, active: v })} label="Ativa" /></div>
          </div>
        </Modal>
      )}
      {cat && (
        <Modal open onClose={() => setCat(null)} title="Categoria financeira" footer={<><Btn onClick={() => setCat(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={async () => {
          if (await run(() => (cat.id ? api.put(`/api/admin/finance/categories/${cat.id}`, { name: cat.name, active: cat.active }) : api.post('/api/admin/finance/categories', { type: cat.type, name: cat.name })), 'Salvo.')) { setCat(null); reload(); }
        }}>Salvar</Btn></>}>
          <div className="space-y-3">
            {!cat.id && <Field label="Tipo"><Select value={cat.type} onChange={(e) => setCat({ ...cat, type: e.target.value })}><option value="receita">Receita</option><option value="despesa">Despesa</option></Select></Field>}
            <Field label="Nome"><Input value={cat.name} onChange={(e) => setCat({ ...cat, name: e.target.value })} /></Field>
            {cat.id && <Toggle checked={cat.active} onChange={(v) => setCat({ ...cat, active: v })} label="Ativa" />}
          </div>
        </Modal>
      )}
    </div>
  );
}

function Reports({ period }: { period: { from: string; to: string } }) {
  const list = useApi<{ key: string; title: string }[]>('/api/admin/reports');
  const [key, setKey] = useState('receitas');
  const current = list.data?.find((r) => r.key === key) ? key : list.data?.[0]?.key;
  const { data } = useApi<any>(current ? `/api/admin/reports/${current}${qs(period)}` : null);
  if (!list.data) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Select className="!w-auto" value={current} onChange={(e) => setKey(e.target.value)}>{list.data.map((r) => <option key={r.key} value={r.key}>{r.title}</option>)}</Select>
        <a href={`/api/admin/reports/${current}${qs({ ...period, format: 'csv' })}`}><Btn icon={<Download className="size-4" />}>Exportar CSV</Btn></a>
        <Btn icon={<Printer className="size-4" />} onClick={() => window.print()}>Imprimir / salvar PDF</Btn>
      </div>
      {!data ? <Spinner /> : (
        <Card title={`${data.title} — ${fmtDate(data.from)} a ${fmtDate(data.to)}`}>
          {data.rows.length === 0 ? <p className="text-sm text-smoke">Sem dados no período.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-[0.68rem] uppercase tracking-wider text-smoke"><tr>{data.columns.map((c: any) => <th key={c.key} className="px-2 py-2">{c.label}</th>)}</tr></thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {data.rows.map((r: any, i: number) => <tr key={i}>{data.columns.map((c: any) => <td key={c.key} className="px-2 py-1.5 tabular-nums">{c.money ? brl(r[c.key]) : c.key === 'day' || c.key === 'due_date' ? fmtDate(r[c.key]) : r[c.key]}</td>)}</tr>)}
                </tbody>
                {Object.keys(data.totals).length > 0 && data.key !== 'resultado' && (
                  <tfoot className="border-t border-white/10 font-semibold"><tr>{data.columns.map((c: any, i: number) => <td key={c.key} className="px-2 py-2 tabular-nums">{i === 0 ? 'Total' : data.totals[c.key] != null ? (c.money ? brl(data.totals[c.key]) : data.totals[c.key]) : ''}</td>)}</tr></tfoot>
                )}
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
