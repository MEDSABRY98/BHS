'use client';

import { useMemo, useState } from 'react';
import { Wallet, TrendingUp, Percent, AlertOctagon, Layers, PackageMinus } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell, LabelList } from 'recharts';
import { useFinSales } from '@/app/SalesAnalysis/Financial/Context/FinSalesContext';
import { COLORS, f0, pct1, compact, totalsOf, monthlyTotals, monthLabel, GROUP_ORDER } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';
import { buildInsights } from '@/app/SalesAnalysis/Financial/Utils/FinSalesInsightsBuilder';
import { PAGE, PageHeader, Kpi, Panel, Pills, Delta, InsightGrid, Badge, gpTone, tooltipStyle } from '@/app/SalesAnalysis/Financial/Components/FinSalesUi';

const GROUP_COLORS: Record<string, string> = { 'Food FMCG': '#0F172A', 'Non-Food FMCG': '#D4AF37', Water: '#0EA5E9', 'Al Hashi': '#10B981', Other: '#94A3B8' };
// value on top of each bar: compact number (or % for GP %), nothing for empty months
const barLabel = (metric: string) => (v: any) => {
  const n = Number(v);
  if (!n) return '';
  return metric === 'gpPct' ? `${n.toFixed(1)}%` : compact(n);
};
const axis = { fill: '#64748B', fontSize: 12, fontWeight: 500 };

export default function OverviewTab() {
  const { cats, showCosts } = useFinSales();
  const t = useMemo(() => totalsOf(cats), [cats]);
  const months = useMemo(() => monthlyTotals(cats), [cats]);
  const insights = useMemo(() => buildInsights(cats, showCosts), [cats, showCosts]);

  const last = months[months.length - 1], prev = months[months.length - 2];
  const mom = (a?: number, b?: number) => (a != null && b != null && b !== 0 ? ((a - b) / Math.abs(b)) * 100 : null);

  const groups = useMemo(() => GROUP_ORDER.map(g => {
    const rs = cats.filter(c => c.group === g);
    const sales = rs.reduce((a, r) => a + r.sales, 0), gp = rs.reduce((a, r) => a + r.gp, 0);
    const top = [...rs].sort((a, b) => b.sales - a.sales)[0];
    return { g, count: rs.length, sales, gp, gpPct: sales ? (gp / sales) * 100 : 0, share: t.sales ? (sales / t.sales) * 100 : 0, gpShare: t.gp ? (gp / t.gp) * 100 : 0, top: top?.name || '', topShare: sales && top ? (top.sales / sales) * 100 : 0 };
  }).filter(x => x.count > 0), [cats, t.sales, t.gp]);

  const [metric, setMetric] = useState<'sales' | 'gp' | 'gpPct'>('sales');
  const curYear = new Date().getFullYear(), prevYear = curYear - 1;
  const yoy = useMemo(() => {
    const byM = new Map(months.map(m => [m.m, m]));
    const val = (y: number, mo: number) => {
      const m = byM.get(`${y}-${String(mo).padStart(2, '0')}`);
      if (!m) return 0;
      return metric === 'sales' ? m.sales : metric === 'gp' ? m.gp : Number(m.gpPct.toFixed(1));
    };
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return names.map((n, i) => ({ month: n, [String(prevYear)]: Math.round(val(prevYear, i + 1) * 10) / 10, [String(curYear)]: Math.round(val(curYear, i + 1) * 10) / 10 }));
  }, [months, metric, curYear, prevYear]);
  const yoyTotals = useMemo(() => {
    const sum = (y: number) => months.filter(m => m.m.startsWith(`${y}-`)).reduce((a, m) => ({ sales: a.sales + m.sales, gp: a.gp + m.gp }), { sales: 0, gp: 0 });
    const c = sum(curYear), p = sum(prevYear);
    const key = metric === 'gp' ? 'gp' : 'sales';
    return metric === 'gpPct' ? null : (p[key] ? ((c[key] - p[key]) / Math.abs(p[key])) * 100 : null);
  }, [months, metric, curYear, prevYear]);

  return (
    <div className={PAGE}>
      <PageHeader title="Financial Sales Overview" subtitle="Net sales, gross profit and leakage across all product categories" />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Kpi label="Net Sales" value={f0(t.sales)} icon={Wallet} tone="emerald" sub={prev ? `vs ${monthLabel(prev.m)}` : `${cats.length} categories`}
          badge={prev && last ? <Delta value={mom(last.sales, prev.sales)} /> : undefined} />
        {showCosts && <Kpi label="Gross Profit" value={f0(t.gp)} icon={TrendingUp} tone="indigo" sub={prev ? `vs ${monthLabel(prev.m)}` : 'all periods'}
          badge={prev && last ? <Delta value={mom(last.gp, prev.gp)} /> : undefined} />}
        {showCosts && <Kpi label="Leakage" value={f0(t.freeCost + t.returns)} icon={AlertOctagon} tone="red"
          sub={`Free goods ${f0(t.freeCost)} · Returns ${f0(t.returns)}`} />}
        {showCosts
          ? <Kpi dark label="Gross Margin" value={pct1(t.gpPct)} icon={Percent} sub={prev && last ? 'vs previous month' : 'overall'}
              badge={prev && last ? <span className={`px-2 py-0.5 rounded-full ${last.gpPct - prev.gpPct >= 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>{last.gpPct - prev.gpPct >= 0 ? '+' : ''}{(last.gpPct - prev.gpPct).toFixed(1)} pts</span> : undefined} />
          : <>
              <Kpi label="Returns" value={f0(t.returns)} icon={PackageMinus} tone="red" sub={pct1(t.returnRate) + ' of gross sales'} />
              <Kpi dark label="Paid Units" value={f0(t.paid)} icon={Layers} sub={`${f0(t.free)} free units`} />
            </>}
      </div>

      <Panel title="Monthly Performance" subtitle={`${prevYear} vs ${curYear}, January to December`}
        right={<div className="flex items-center gap-3">{yoyTotals != null && <Delta value={yoyTotals} />}
          <Pills items={(showCosts ? [['sales', 'Net Sales'], ['gp', 'Gross Profit'], ['gpPct', 'GP %']] : [['sales', 'Net Sales']]) as any} value={showCosts ? metric : 'sales'} onChange={setMetric as any} /></div>}>
        <div className="h-96">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={yoy} margin={{ top: 22, right: 10, left: -10, bottom: 0 }} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={axis} dy={10} />
              <YAxis axisLine={false} tickLine={false} tick={axis} tickFormatter={v => metric === 'gpPct' ? `${v}%` : compact(v)} />
              <Tooltip cursor={{ fill: '#F1F5F9' }} contentStyle={tooltipStyle} formatter={(v: any) => metric === 'gpPct' ? `${v}%` : f0(Number(v))} />
              <Legend iconType="circle" wrapperStyle={{ paddingTop: 16 }} />
              <Bar dataKey={String(prevYear)} fill={COLORS.soft} radius={[4, 4, 0, 0]} maxBarSize={32}>
                <LabelList dataKey={String(prevYear)} position="top" formatter={barLabel(metric)} style={{ fill: '#94A3B8', fontSize: 10, fontWeight: 700 }} />
              </Bar>
              <Bar dataKey={String(curYear)} fill={metric === 'sales' ? COLORS.ink : metric === 'gp' ? COLORS.green : COLORS.gold} radius={[4, 4, 0, 0]} maxBarSize={32}>
                <LabelList dataKey={String(curYear)} position="top" formatter={barLabel(metric)} style={{ fill: '#0F172A', fontSize: 10, fontWeight: 800 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel title="Section Mix" subtitle="Share of net sales and profit by section">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-10 items-center">
          <div className="lg:col-span-2 h-96 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={groups} dataKey="sales" nameKey="g" innerRadius={105} outerRadius={165} paddingAngle={3} stroke="none"
                  label={(p: any) => `${pct1(p.share)}`} labelLine={false}>
                  {groups.map(g => <Cell key={g.g} fill={GROUP_COLORS[g.g] || COLORS.slate} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} formatter={(v: any, _n: any, p: any) => [`${f0(Number(v))} (${pct1(p?.payload?.share)})`, p?.payload?.g]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <div className="text-xs font-bold uppercase tracking-widest text-slate-400">Net Sales</div>
              <div className="text-3xl font-black font-mono text-slate-900">{compact(t.sales)}</div>
              <div className="text-sm font-semibold text-slate-400">{groups.length} sections</div>
            </div>
          </div>
          <div className="lg:col-span-3 space-y-4">
            {groups.map(g => (
              <div key={g.g} className="rounded-2xl border border-slate-100 bg-slate-50/60 p-5">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3 text-lg font-black text-slate-900"><span className="w-4 h-4 rounded-full" style={{ background: GROUP_COLORS[g.g] }} />{g.g}
                    <span className="text-sm font-semibold text-slate-400">{g.count} categories</span></div>
                  <div className="text-2xl font-black font-mono text-slate-900">{pct1(g.share)}</div>
                </div>
                <div className="h-2.5 bg-slate-200 rounded-full overflow-hidden mb-4"><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, g.share))}%`, background: GROUP_COLORS[g.g] }} /></div>
                <div className={`grid ${showCosts ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-2'} gap-4 text-sm`}>
                  <div><div className="text-xs font-bold uppercase text-slate-400">Net Sales</div><div className="text-base font-black font-mono text-[#B8860B]">{f0(g.sales)}</div></div>
                  {showCosts && <div><div className="text-xs font-bold uppercase text-slate-400">Gross Profit</div><div className={`text-base font-black font-mono ${g.gp < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{f0(g.gp)}</div></div>}
                  {showCosts && <div><div className="text-xs font-bold uppercase text-slate-400">Margin / GP Share</div><div className="flex items-center gap-2"><Badge tone={gpTone(g.gpPct)}>{pct1(g.gpPct)}</Badge><span className="font-mono font-bold text-slate-600">{pct1(g.gpShare)}</span></div></div>}
                  <div><div className="text-xs font-bold uppercase text-slate-400">Top Category</div><div className="text-base font-bold text-slate-800 truncate" title={g.top}>{g.top} <span className="font-mono text-slate-400 text-sm">{pct1(g.topShare)}</span></div></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Panel>

      <div className="pt-2"><h3 className="text-xl font-black text-slate-900 tracking-tight mb-4">Key Insights</h3><InsightGrid items={insights} /></div>
    </div>
  );
}
