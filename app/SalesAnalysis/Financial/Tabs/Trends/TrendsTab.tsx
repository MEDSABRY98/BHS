'use client';

import { Fragment, useMemo, useState } from 'react';
import { ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useFinSales } from '@/app/SalesAnalysis/Financial/Context/FinSalesContext';
import { COLORS, f0, pct1, compact, monthlyTotals, monthLabel, groupIndex } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';
import { PAGE, PageHeader, Panel, Pills, Delta, Badge, TableCard, THEAD, tooltipStyle, CARD } from '@/app/SalesAnalysis/Financial/Components/FinSalesUi';

type Metric = 'sales' | 'gp' | 'gpPct' | 'units';
const METRICS = [['sales', 'Net Sales'], ['gp', 'Gross Profit'], ['gpPct', 'GP %'], ['units', 'Units']] as const;
const axis = { fill: '#64748B', fontSize: 12, fontWeight: 500 };

function cellValue(m: { sales: number; cost: number; paid: number }, metric: Metric) {
  if (metric === 'sales') return m.sales;
  if (metric === 'gp') return m.sales - m.cost;
  if (metric === 'units') return m.paid;
  return m.sales ? ((m.sales - m.cost) / m.sales) * 100 : 0;
}

export default function TrendsTab() {
  const { cats, showCosts } = useFinSales();
  const [metric, setMetric] = useState<Metric>('sales');
  // always the current calendar month + the two before it
  const monthKeys = useMemo(() => {
    const now = new Date();
    return [2, 1, 0].map(back => {
      const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
  }, []);
  const months = useMemo(() => {
    const all = new Map(monthlyTotals(cats).map(m => [m.m, m]));
    return monthKeys.map(k => all.get(k) ?? { m: k, sales: 0, cost: 0, paid: 0, free: 0, returns: 0, freeCost: 0, gp: 0, gpPct: 0 });
  }, [cats, monthKeys]);
  const avail = METRICS.filter(([id]) => showCosts || id === 'sales' || id === 'units');
  const eff: Metric = avail.some(([id]) => id === metric) ? metric : 'sales';

  const rows = useMemo(() => [...cats].sort((a, b) => groupIndex(a.group) - groupIndex(b.group) || a.name.localeCompare(b.name)).map(c => {
    const byM = new Map(c.monthly.map(m => [m.m, m]));
    const vals = monthKeys.map(k => { const m = byM.get(k); return m ? cellValue(m, eff) : null; });
    return { cat: c, vals };
  }), [cats, monthKeys, eff]);

  const [lo, hi] = useMemo(() => {
    const all = rows.flatMap(r => r.vals).filter((v): v is number => v != null);
    return [Math.min(0, ...all), Math.max(1, ...all)];
  }, [rows]);

  const shade = (v: number | null) => {
    if (v == null) return { background: '#F8FAFC', color: '#CBD5E1' };
    if (eff === 'gpPct' || eff === 'gp') {
      if (v < 0) { const a = Math.min(1, Math.abs(v) / (Math.abs(lo) || 1)); return { background: `rgba(239,68,68,${0.12 + a * 0.55})`, color: '#7F1D1D' }; }
      const a = hi ? Math.min(1, v / hi) : 0; return { background: `rgba(16,185,129,${0.08 + a * 0.55})`, color: '#064E3B' };
    }
    const a = hi ? Math.min(1, v / hi) : 0; return { background: `rgba(212,175,55,${0.08 + a * 0.6})`, color: '#422006' };
  };
  const fmt = (v: number | null) => v == null ? '—' : eff === 'gpPct' ? pct1(v) : f0(v);

  const chart = months.map(m => ({ month: monthLabel(m.m), Sales: Math.round(m.sales), ...(showCosts ? { 'GP %': Number(m.gpPct.toFixed(1)) } : {}) }));
  const growth = useMemo(() => cats.map(c => {
    const a = c.monthly.find(m => m.m === monthKeys[1]), b = c.monthly.find(m => m.m === monthKeys[2]);
    return { c, d: a && b && a.sales ? ((b.sales - a.sales) / Math.abs(a.sales)) * 100 : null, dg: showCosts && a && b ? (b.sales - b.cost) - (a.sales - a.cost) : null };
  }).filter(x => x.d != null).sort((x, y) => (y.d as number) - (x.d as number)), [cats, showCosts, monthKeys]);
  const lastLbl = `${monthLabel(monthKeys[1])} → ${monthLabel(monthKeys[2])}`;

  return (
    <div className={PAGE}>
      <PageHeader title="Trends & Heatmap" subtitle="How every category moved month by month" />

      <Panel title="Total Trend" subtitle={`Last 3 months · ${monthLabel(monthKeys[0])} – ${monthLabel(monthKeys[2])}`}>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chart} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={axis} dy={10} />
              <YAxis yAxisId="l" axisLine={false} tickLine={false} tick={axis} tickFormatter={compact} />
              {showCosts && <YAxis yAxisId="r" orientation="right" axisLine={false} tickLine={false} tick={axis} tickFormatter={v => `${v}%`} />}
              <Tooltip contentStyle={tooltipStyle} formatter={(v: any, n: any) => [n === 'GP %' ? `${v}%` : f0(Number(v)), n]} />
              <Legend iconType="circle" />
              <Bar yAxisId="l" dataKey="Sales" fill={COLORS.ink} radius={[4, 4, 0, 0]} maxBarSize={40} />
              {showCosts && <Line yAxisId="r" dataKey="GP %" stroke={COLORS.gold} strokeWidth={3} dot={{ r: 4, fill: COLORS.gold }} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel title="Category × Month Heatmap" subtitle="Darker = stronger. Red = negative." right={<Pills items={avail as any} value={eff} onChange={setMetric as any} />}>
        <TableCard>
          <table className="w-full text-sm text-center">
            <thead className={THEAD}><tr><th className="px-4 py-3">Category</th>{monthKeys.map(k => <th key={k}>{monthLabel(k)}</th>)}</tr></thead>
            <tbody>
              {rows.map(({ cat, vals }, i) => (
                <Fragment key={cat.key}>
                  {(i === 0 || rows[i - 1].cat.group !== cat.group) && (
                    <tr><td colSpan={monthKeys.length + 1} className="px-4 py-2 text-center text-xs font-black uppercase tracking-[0.15em] text-[#B8860B] bg-slate-50 border-y border-slate-200">{cat.group}</td></tr>
                  )}
                  <tr className="border-b border-white">
                    <td className="px-4 py-2 text-center font-bold text-slate-800 whitespace-nowrap bg-white">{cat.name}</td>
                    {vals.map((v, j) => <td key={j} className="text-center font-mono text-xs px-3 py-2 border-l border-white" style={shade(v)}>{fmt(v)}</td>)}
                  </tr>
                </Fragment>))}
            </tbody>
          </table>
        </TableCard>
      </Panel>

      {growth.length > 0 && (
        <Panel title="Latest Movement" subtitle={`Net sales change per category, ${lastLbl}`}>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {growth.map(({ c, d, dg }) => (
              <div key={c.key} className={`${CARD} p-4 flex items-center justify-between`}>
                <div><div className="font-bold text-slate-800">{c.name}</div>{dg != null && <div className="text-xs text-slate-400 font-mono">GP {dg >= 0 ? '+' : ''}{f0(dg)}</div>}</div>
                <Delta value={d} />
              </div>))}
          </div>
        </Panel>
      )}
      {!showCosts && <Badge tone="neutral">Cost metrics are hidden for your account</Badge>}
    </div>
  );
}
