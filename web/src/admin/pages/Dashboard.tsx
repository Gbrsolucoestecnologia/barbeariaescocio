import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { qs } from '../../lib/api';
import { APPT_STATUS, brl, fmtDate, monthBounds, localToday } from '../../lib/format';
import { useAuth } from '../auth';
import { BarsChart, LinesChart } from '../charts';
import { Badge, Card, PageHeader, PeriodFilter, Spinner, Stat, useApi } from '../ui';

export default function Dashboard() {
  const { me } = useAuth();
  const init = monthBounds(localToday());
  const [period, setPeriod] = useState(init);
  const { data, error } = useApi<any>(`/api/admin/dashboard${qs(period)}`);

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`Olá, ${me?.name.split(' ')[0]}. Indicadores calculados a partir dos registros do sistema.`} />
      <div className="mb-6"><PeriodFilter from={period.from} to={period.to} onChange={(from, to) => setPeriod({ from, to })} /></div>
      {error && <p className="text-danger">{error}</p>}
      {!data ? <Spinner /> : (
        <div className="space-y-6">
          {data.appointments && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <Stat label="Agendamentos hoje" value={data.appointments.today} hint={`${data.appointments.todayPending} a atender`} />
                <Stat label="Aguardando confirmação" value={data.appointments.awaiting} tone={data.appointments.awaiting ? 'warn' : undefined} />
                <Stat label="Concluídos no período" value={data.appointments.completed} tone="ok" />
                <Stat label="Cancelamentos/faltas" value={data.appointments.cancelled} tone={data.appointments.cancelled ? 'danger' : undefined} />
                <Stat label="Escopo" value={data.appointments.scope === 'all' ? 'Todos' : 'Minha agenda'} />
              </div>
              <div className="grid gap-6 lg:grid-cols-3">
                <Card title="Agendamentos por dia" className="lg:col-span-2">
                  <BarsChart data={data.appointments.series} x="day" stacked series={[{ key: 'completed', name: 'Concluídos' }, { key: 'scheduled', name: 'Agendados' }, { key: 'cancelled', name: 'Cancelados/faltas' }]} />
                </Card>
                <Card title="Próximos atendimentos" actions={<Link to="/admin/agenda" className="text-xs text-accent">Ver agenda</Link>}>
                  {data.appointments.upcoming.length === 0 ? <p className="text-sm text-smoke">Nenhum atendimento futuro.</p> : (
                    <ul className="space-y-2.5">
                      {data.appointments.upcoming.map((a: any) => (
                        <li key={a.id} className="flex items-start justify-between gap-2 text-sm">
                          <div className="min-w-0">
                            <p className="truncate text-bone">{a.client_name}</p>
                            <p className="truncate text-xs text-ash">{a.service_name} · {a.professional_name}</p>
                          </div>
                          <div className="text-right">
                            <p className="tabular-nums text-bone">{fmtDate(a.date).slice(0, 5)} {a.start}</p>
                            <Badge tone={APPT_STATUS[a.status].tone}>{APPT_STATUS[a.status].label}</Badge>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
              {data.appointments.topServices.length > 0 && (
                <Card title="Serviços mais agendados no período">
                  <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    {data.appointments.topServices.map((s: any, i: number) => (
                      <li key={s.name} className="rounded-md bg-white/[0.03] px-3 py-2 text-sm"><span className="text-smoke">{i + 1}.</span> {s.name} <span className="float-right tabular-nums text-ash">{s.n}</span></li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}

          {data.finance && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <Stat label="Faturamento (competência)" value={brl(data.finance.billed_cents)} hint="Inclui valores ainda não recebidos" />
                <Stat label="Recebido (líquido)" value={brl(data.finance.received_cents)} tone="ok" hint={`Bruto ${brl(data.finance.received_gross_cents)}`} />
                <Stat label="Despesas do período" value={brl(data.finance.expenses_cents)} hint={`Pagas: ${brl(data.finance.expenses_paid_cents)}`} />
                <Stat label="Despesas pagas" value={brl(data.finance.expenses_paid_cents)} tone={data.finance.expenses_paid_cents ? 'danger' : undefined} />
                <Stat label="Resultado de caixa" value={brl(data.finance.result_cents)} tone={data.finance.result_cents >= 0 ? 'ok' : 'danger'} />
              </div>
              <Card title="Receitas recebidas × despesas pagas" actions={<Link to="/admin/financeiro" className="text-xs text-accent">Financeiro</Link>}>
                <BarsChart data={data.finance.series} x="day" money series={[{ key: 'income', name: 'Receitas' }, { key: 'expense', name: 'Despesas' }]} />
              </Card>
            </>
          )}

          {data.store && (
            <div className="grid gap-6 lg:grid-cols-3">
              <Card title="Vendas (pedidos pagos)" className="lg:col-span-2" actions={<Link to="/admin/pedidos" className="text-xs text-accent">{data.store.pendingOrders} pedido(s) em andamento</Link>}>
                <LinesChart data={data.store.series} x="day" money series={[{ key: 'paid_cents', name: 'Vendas pagas' }]} />
              </Card>
              <div className="space-y-6">
                <Card title="Produtos mais vendidos">
                  {data.store.topProducts.length === 0 ? <p className="text-sm text-smoke">Sem vendas pagas no período.</p> : (
                    <ul className="space-y-1.5 text-sm">{data.store.topProducts.map((p: any) => <li key={p.name} className="flex justify-between gap-2"><span className="truncate">{p.name}</span><span className="tabular-nums text-ash">{p.qty} un</span></li>)}</ul>
                  )}
                </Card>
                <Card title={<span className="flex items-center gap-2"><AlertTriangle className="size-4 text-warn" /> Estoque baixo</span>}>
                  {data.store.lowStock.length === 0 ? <p className="text-sm text-smoke">Nenhum produto com estoque baixo.</p> : (
                    <ul className="space-y-1.5 text-sm">{data.store.lowStock.map((p: any) => <li key={p.id} className="flex justify-between gap-2"><span className="truncate">{p.name}</span><Badge tone={p.stock === 0 ? 'danger' : 'warn'}>{p.stock} un</Badge></li>)}</ul>
                  )}
                  <p className="mt-3 text-xs text-smoke">{data.store.awaitingPayment} pedido(s) aguardando pagamento.</p>
                </Card>
              </div>
            </div>
          )}
          {!data.appointments && !data.finance && !data.store && <p className="text-ash">Seu perfil não possui indicadores para exibir.</p>}
        </div>
      )}
    </>
  );
}
