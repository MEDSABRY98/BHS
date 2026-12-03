'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, Wallet, TrendingUp, Percent, Package, Gift, Undo2, Users, Boxes } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useFinCat } from '@/app/FinancialCategories/Context/FinCatContext';
import { getFinCatDetails } from '@/app/FinancialCategories/Service/financial_categories_service';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import TabLoader from '@/app/Components/Loading/TabLoader';
import { exportSalesExcelTable } from '@/app/SalesAnalysis/Export/ExcelExport';
import { Cat, COLORS, Dim, DimRow, MonthAgg, buildDims, f0, f2, pct1, compact, monthLabel } from '@/app/FinancialCategories/Utils/finCatCalc';
import { PAGE, Kpi, Panel, Pills, Badge, gpTone, ShareBar, TableCard, THEAD, ExcelButton, InsightGrid, InsightItem, Delta, tooltipStyle } from '@/app/FinancialCategories/Components/ui';

const axis = { fill: '#64748B', fontSize: 12, fontWeight: 500 };

function DimTable({ title, rows, label, showCosts, limit = 15, withAbc = false }: { title: string; rows: DimRow[]; label: string; showCosts: boolean; limit?: number; withAbc?: boolean }) {
  return (
    <Panel title={title} subtitle={rows.length > limit ? `Top ${limit} of ${rows.length}` : `${rows.length} rows`}>
      <TableCard>
        <table className="w-full text-sm">
          <thead className={THEAD}><tr>
            <th className="px-4 py-3">{label}</th>{withAbc && <th>ABC</th>}<th>Paid</th><th>Free</th><th>Net Sales</th><th>Share</th>{showCosts && <><th>GP</th><th>GP %</th></>}<th>Returns</th>
          </tr></thead>
          <tbody className="text-center divide-y divide-slate-50">
            {rows.length === 0 && <NoData isTable colSpan={9} />}
            {rows.slice(0, limit).map(r => (
              <tr key={r.name} className="hover:bg-slate-50/60">
                <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                {withAbc && <td><Badge tone={r.abc === 'A' ? 'good' : r.abc === 'B' ? 'warn' : 'neutral'}>{r.abc}</Badge></td>}
                <td className="font-mono text-slate-600">{f0(r.paidUnits)}</td><td className="font-mono text-slate-600">{f0(r.freeUnits)}</td>
                <td className="font-mono font-bold text-[#B8860B]">{f2(r.sales)}</td><td><ShareBar value={r.share} /></td>
                {showCosts && <><td className={`font-mono font-bold ${r.gp < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{f2(r.gp)}</td><td><Badge tone={gpTone(r.gpPct)}>{pct1(r.gpPct)}</Badge></td></>}
                <td className="font-mono text-slate-600">{f2(r.returns)}</td>
              </tr>))}
          </tbody>
        </table>
      </TableCard>
    </Panel>
  );
}

export default function CategoryDetailsView({ cat, onBack }: { cat: Cat; onBack: () => void }) {
  const { userId, showCosts, filters, dataVersion } = useFinCat();
  const { data, isInitialLoading, error, reload, loading } = useSalesTabFetch({
    tabKey: 'fincat-details', userId, filters, dataVersion, extraKey: cat.key,
    fetcher: () => getFinCatDetails(userId, filters, cat.key),
    initialData: null as { customers: Dim[]; areas: Dim[]; reps: Dim[]; products: Dim[]; months: MonthAgg[] } | null,
  });

  const d = useMemo(() => {
    if (!data) return null;
    const months = data.months.map((m, i, a) => {
      const gp = showCosts ? m.sales - m.cost : 0;
      const prev = i > 0 ? a[i - 1].sales : 0;
      return { ...m, gp, gpPct: m.sales ? (gp / m.sales) * 100 : 0, mom: prev ? ((m.sales - prev) / Math.abs(prev)) * 100 : null as number | null };
    });
    return { products: buildDims(data.products, showCosts), customers: buildDims(data.customers, showCosts), areas: buildDims(data.areas, showCosts), reps: buildDims(data.reps, showCosts), months };
  }, [data, showCosts]);

  const insights = useMemo<InsightItem[]>(() => {
    const out: InsightItem[] = [];
    if (!d) return out;
    const top = d.products[0];
    if (top) out.push({ tone: 'info', title: 'Top product', text: `${top.name} — ${pct1(top.share)} of the category sales.` });
    out.push({ tone: 'info', title: 'ABC', text: `${d.products.filter(p => p.abc === 'A').length} of ${d.products.length} products produce 80% of the category sales.` });
    const top5 = d.customers.slice(0, 5).reduce((s, c) => s + c.share, 0);
    out.push({ tone: top5 > 70 ? 'bad' : 'info', title: 'Customer concentration', text: `Top 5 customers account for ${pct1(top5)} of sales.` });
    if (showCosts) {
      const neg = d.products.filter(p => p.gp < 0);
      if (neg.length) out.push({ tone: 'bad', title: 'Below cost', text: `${neg.length} product(s) sell below cost (total ${f0(neg.reduce((s, p) => s + p.gp, 0))}): ${neg.slice(0, 3).map(p => p.name).join(', ')}${neg.length > 3 ? '…' : ''}.` });
      const negC = d.customers.filter(c => c.gp < 0);
      if (negC.length) out.push({ tone: 'bad', title: 'Loss-making customers', text: `${negC.length} customer(s) lose ${f0(Math.abs(negC.reduce((s, c) => s + c.gp, 0)))} in this category.` });
      const best = [...d.products].filter(p => p.sales > 0).sort((x, y) => y.gp - x.gp)[0];
      if (best) out.push({ tone: 'good', title: 'Most profitable product', text: `${best.name}: GP ${f0(best.gp)} (${pct1(best.gpPct)}).` });
      const bm = [...d.months].filter(m => m.sales > 0).sort((x, y) => y.gpPct - x.gpPct);
      if (bm.length > 1) out.push({ tone: 'info', title: 'Margin by month', text: `Best ${monthLabel(bm[0].m)} (${pct1(bm[0].gpPct)}), weakest ${monthLabel(bm[bm.length - 1].m)} (${pct1(bm[bm.length - 1].gpPct)}).` });
    }
    if (cat.free > 0) out.push({ tone: 'bad', title: 'Free goods', text: `${f0(cat.free)} free units (${pct1(cat.freeRate)} of paid units) cost ${f0(cat.freeCost)}.` });
    return out;
  }, [d, showCosts, cat]);

  const exportExcel = async () => {
    if (!d) return;
    const headers = ['Product', 'ABC', 'Paid Units', 'Free Units', 'Net Sales', 'Share %', ...(showCosts ? ['GP', 'GP %'] : []), 'Returns'];
    const rows = d.products.map(p => [p.name, p.abc, p.paidUnits, p.freeUnits, p.sales, Number(p.share.toFixed(2)), ...(showCosts ? [p.gp, Number(p.gpPct.toFixed(2))] : []), p.returns]);
    await exportSalesExcelTable(headers, rows, `category_${cat.name.replace(/[^\w]+/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`, { sheetName: 'Products', numericColumns: ['Net Sales', 'GP', 'Returns'] });
  };

  const header = (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-4">
        <button onClick={onBack} className="h-11 w-11 flex items-center justify-center bg-white border border-slate-200 rounded-xl hover:border-[#D4AF37] hover:text-[#B8860B] transition-colors" title="Back"><ArrowLeft className="w-5 h-5" /></button>
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">{cat.name}</h2>
          <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2"><Badge tone="neutral">{cat.group}</Badge>{cat.key}</div>
        </div>
      </div>
      <ExcelButton onClick={exportExcel} />
    </div>
  );

  const [tab, setTab] = useState<'trend' | 'products' | 'customers' | 'areas' | 'reps' | 'insights'>('trend');
  const [metric, setMetric] = useState<'sales' | 'gp' | 'gpPct'>('sales');
  const curYear = new Date().getFullYear(), prevYear = curYear - 1;
  const yoy = useMemo(() => {
    const byM = new Map((d?.months || []).map(m => [m.m, m]));
    const val = (y: number, mo: number) => {
      const m = byM.get(`${y}-${String(mo).padStart(2, '0')}`);
      if (!m) return 0;
      return metric === 'sales' ? m.sales : metric === 'gp' ? m.gp : Number(m.gpPct.toFixed(1));
    };
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return names.map((n, i) => ({ month: n, [String(prevYear)]: Math.round(val(prevYear, i + 1) * 10) / 10, [String(curYear)]: Math.round(val(curYear, i + 1) * 10) / 10 }));
  }, [d, metric, curYear, prevYear]);

  if (isInitialLoading) return <TabLoader />;
  if (error) return <TabFetchError message={error} onRetry={() => void reload()} isRetrying={loading} className="min-h-[360px]" />;
  if (!d || !d.months.length) return <div className={PAGE}>{header}<NoData /></div>;

  const lastM = d.months[d.months.length - 1], prevM = d.months[d.months.length - 2];

  return (
    <div className={PAGE}>
      {header}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Kpi label="Net Sales" value={f0(cat.sales)} icon={Wallet} tone="emerald" sub={`${pct1(cat.salesShare)} of all sales`} badge={prevM && lastM ? <Delta value={prevM.sales ? ((lastM.sales - prevM.sales) / Math.abs(prevM.sales)) * 100 : null} /> : undefined} />
        {showCosts && <Kpi label="Gross Profit" value={f0(cat.gp)} icon={TrendingUp} tone="indigo" sub={`${pct1(cat.gpShare)} of all profit · rank #${cat.rank}`} />}
        {showCosts && <Kpi label="Avg Price / Unit Cost" value={`${f2(cat.avgPrice)} / ${f2(cat.unitCost)}`} icon={Package} tone="amber" sub={`GP per unit ${f2(cat.gpUnit)}`} />}
        {showCosts ? <Kpi dark label="Gross Margin" value={pct1(cat.gpPct)} icon={Percent} sub={`Before free goods ${pct1(cat.gpPctBeforeFree)}`} />
          : <Kpi dark label="Paid Units" value={f0(cat.paid)} icon={Package} sub={`Avg price ${f2(cat.avgPrice)}`} />}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        <Kpi label="Free Units" value={f0(cat.free)} icon={Gift} tone="amber" sub={`${pct1(cat.freeRate)} of paid units`} />
        <Kpi label="Returns" value={f0(cat.returns)} icon={Undo2} tone="red" sub={`${pct1(cat.returnRate)} of gross sales`} />
        <Kpi label="Customers" value={String(d.customers.length)} icon={Users} tone="sky" sub={`${d.areas.length} areas`} />
        <Kpi label="Products" value={String(d.products.length)} icon={Boxes} tone="slate" sub={`${d.products.filter(p => p.abc === 'A').length} class A`} />
      </div>

      <div className="flex gap-1 bg-slate-100 rounded-xl p-1">
        {([['trend', 'Monthly Trend'], ['products', 'Products'], ['customers', 'Customers'], ['areas', 'Areas'], ['reps', 'Sales Reps'], ['insights', 'Key Insights']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${tab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{label}</button>
        ))}
      </div>

      {tab === 'trend' && (
      <Panel title="Monthly Trend" subtitle={`${prevYear} vs ${curYear}, January to December`}
        right={<Pills items={(showCosts ? [['sales', 'Net Sales'], ['gp', 'Gross Profit'], ['gpPct', 'GP %']] : [['sales', 'Net Sales']]) as any} value={showCosts ? metric : 'sales'} onChange={setMetric as any} />}>
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={yoy} margin={{ top: 10, right: 10, left: -10, bottom: 0 }} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={axis} dy={10} />
              <YAxis axisLine={false} tickLine={false} tick={axis} tickFormatter={v => metric === 'gpPct' ? `${v}%` : compact(v)} />
              <Tooltip cursor={{ fill: '#F1F5F9' }} contentStyle={tooltipStyle} formatter={(v: any) => metric === 'gpPct' ? `${v}%` : f0(Number(v))} />
              <Legend iconType="circle" wrapperStyle={{ paddingTop: 16 }} />
              <Bar dataKey={String(prevYear)} fill={COLORS.soft} radius={[4, 4, 0, 0]} maxBarSize={32} />
              <Bar dataKey={String(curYear)} fill={metric === 'sales' ? COLORS.ink : metric === 'gp' ? COLORS.green : COLORS.gold} radius={[4, 4, 0, 0]} maxBarSize={32} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-4"><TableCard>
          <table className="w-full text-sm">
            <thead className={THEAD}><tr><th className="px-4 py-3">Month</th><th>Paid</th><th>Free</th><th>Net Sales</th><th>vs Prev</th>{showCosts && <><th>GP</th><th>GP %</th></>}<th>Returns</th></tr></thead>
            <tbody className="text-center divide-y divide-slate-50">
              {d.months.map(m => (
                <tr key={m.m} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-bold text-slate-800">{monthLabel(m.m)}</td><td className="font-mono">{f0(m.paid)}</td><td className="font-mono">{f0(m.free)}</td>
                  <td className="font-mono font-bold text-[#B8860B]">{f2(m.sales)}</td>
                  <td>{m.mom == null ? <span className="text-slate-300">—</span> : <Delta value={m.mom} />}</td>
                  {showCosts && <><td className={`font-mono ${m.gp < 0 ? 'text-red-600' : ''}`}>{f2(m.gp)}</td><td><Badge tone={gpTone(m.gpPct)}>{pct1(m.gpPct)}</Badge></td></>}
                  <td className="font-mono">{f2(m.returns)}</td>
                </tr>))}
            </tbody>
          </table>
        </TableCard></div>
      </Panel>
      )}
      {tab === 'products' && <DimTable title="Products (ABC analysis)" rows={d.products} label="Product" showCosts={showCosts} limit={40} withAbc />}
      {tab === 'customers' && <DimTable title="Customers" rows={d.customers} label="Customer" showCosts={showCosts} />}
      {tab === 'areas' && <DimTable title="Areas" rows={d.areas} label="Area" showCosts={showCosts} limit={10} />}
      {tab === 'reps' && <DimTable title="Sales Reps" rows={d.reps} label="Sales Rep" showCosts={showCosts} limit={10} />}
      {tab === 'insights' && <div className="pt-2"><h3 className="text-xl font-black text-slate-900 tracking-tight mb-4">Key Insights</h3><InsightGrid items={insights} /></div>}
    </div>
  );
}
