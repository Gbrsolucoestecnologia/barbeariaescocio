import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { brl } from '../lib/format';

/** Paleta categórica validada (OKLCH/CVD) para a superfície escura #111113 — ordem fixa. */
export const SERIES = ['#3d7fe0', '#c9821c', '#8c6be0'];

const axis = { stroke: 'transparent', tick: { fill: '#8a8780', fontSize: 11 }, tickLine: false };
const shortDay = (d: string) => (d.length === 10 ? `${d.slice(8)}/${d.slice(5, 7)}` : d.length === 7 ? `${d.slice(5)}/${d.slice(2, 4)}` : d);

function TooltipBox({ active, payload, label, money }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-white/10 bg-[#18181b] px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-medium text-bone">{shortDay(String(label))}</p>
      {payload.map((p: any) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-ash">
          <span className="size-2 rounded-sm" style={{ background: p.color }} />
          {p.name}: <span className="tabular-nums text-bone">{money ? brl(p.value) : p.value}</span>
        </p>
      ))}
    </div>
  );
}

export interface SeriesDef { key: string; name: string }

export function BarsChart({ data, x, series, money, stacked, height = 240 }: { data: any[]; x: string; series: SeriesDef[]; money?: boolean; stacked?: boolean; height?: number }) {
  if (!data.length) return <p className="py-16 text-center text-sm text-smoke">Sem registros no período.</p>;
  return (
    <div style={{ height }} role="img" aria-label={`Gráfico: ${series.map((s) => s.name).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={2} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="rgba(255,255,255,.06)" />
          <XAxis dataKey={x} {...axis} tickFormatter={shortDay} minTickGap={12} />
          <YAxis {...axis} width={money ? 64 : 32} allowDecimals={false} tickFormatter={(v) => (money ? (v / 100).toLocaleString('pt-BR', { notation: 'compact' }) : v)} />
          <Tooltip cursor={{ fill: 'rgba(255,255,255,.04)' }} content={<TooltipBox money={money} />} />
          {series.length > 1 && <Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 11, color: '#a6a29a' }} />}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={SERIES[i]} stackId={stacked ? 'a' : undefined} maxBarSize={28}
              radius={stacked ? (i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]) : [4, 4, 0, 0]} stroke="#111113" strokeWidth={stacked ? 1 : 0} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LinesChart({ data, x, series, money, height = 240 }: { data: any[]; x: string; series: SeriesDef[]; money?: boolean; height?: number }) {
  if (!data.length) return <p className="py-16 text-center text-sm text-smoke">Sem registros no período.</p>;
  return (
    <div style={{ height }} role="img" aria-label={`Gráfico de linhas: ${series.map((s) => s.name).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="rgba(255,255,255,.06)" />
          <XAxis dataKey={x} {...axis} tickFormatter={shortDay} minTickGap={12} />
          <YAxis {...axis} width={money ? 64 : 32} tickFormatter={(v) => (money ? (v / 100).toLocaleString('pt-BR', { notation: 'compact' }) : v)} />
          <Tooltip cursor={{ stroke: 'rgba(255,255,255,.2)' }} content={<TooltipBox money={money} />} />
          {series.length > 1 && <Legend iconType="plainline" iconSize={12} wrapperStyle={{ fontSize: 11, color: '#a6a29a' }} />}
          {series.map((s, i) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={SERIES[i]} strokeWidth={2} dot={data.length < 20 ? { r: 4, strokeWidth: 2, stroke: '#111113' } : false} activeDot={{ r: 5, stroke: '#111113', strokeWidth: 2 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
