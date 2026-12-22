'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, Wallet, TrendingUp, Percent, Gift, Undo2, Layers, Boxes } from 'lucide-react';
import { useFinSales } from '@/app/SalesAnalysis/Financial/Context/FinSalesContext';
import { getFinSalesEntityDetails } from '@/app/SalesAnalysis/Financial/Service/FinancialSalesService';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import TabLoader from '@/app/Components/Loading/TabLoader';
import { exportStyledExcelTable as exportSalesExcelTable } from '@/app/Components/Export/ExcelExport';
import { Dim, MonthAgg, buildDims, f0, f2, pct1 } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';
import { PAGE, Kpi, Badge, ExcelButton, Delta } from '@/app/SalesAnalysis/Financial/Components/FinSalesUi';
import type { EntityDetailsData, EntityKind, EntityTabDef } from './EntityDetailsTypes';

type Raw = { categories: Dim[]; products: Dim[]; customers: Dim[]; areas: Dim[]; reps: Dim[]; months: MonthAgg[] };

/** Shared frame of the salesperson / customer details: data, header, KPIs and the sub-tab bar. Each sub-tab is its own file. */
export default function EntityDetailsShell({ kind, name, label, onBack, tabs }: { kind: EntityKind; name: string; label: string; onBack: () => void; tabs: EntityTabDef[] }) {
  const { userId, showCosts, filters, dataVersion } = useFinSales();
  const { data, isInitialLoading, error, reload, loading } = useSalesTabFetch({
    tabKey: 'fincat-entity-' + kind, userId, filters, dataVersion, extraKey: name,
    fetcher: () => getFinSalesEntityDetails(userId, filters, kind, name),
    initialData: null as Raw | null,
  });
  const [tab, setTab] = useState(tabs[0].id);

  const d = useMemo<EntityDetailsData | null>(() => {
    if (!data) return null;
    const months = data.months.map((m, i, a) => {
      const gp = showCosts ? m.sales - m.cost : 0;
      const prev = i > 0 ? a[i - 1].sales : 0;
      return { ...m, gp, gpPct: m.sales ? (gp / m.sales) * 100 : 0, mom: prev ? ((m.sales - prev) / Math.abs(prev)) * 100 : (null as number | null) };
    });
    return { categories: buildDims(data.categories, showCosts), products: buildDims(data.products, showCosts), customers: buildDims(data.customers, showCosts), areas: buildDims(data.areas, showCosts), reps: buildDims(data.reps, showCosts), months };
  }, [data, showCosts]);

  const t = useMemo(() => {
    const cats = d?.categories || [];
    const sales = cats.reduce((s, c) => s + c.sales, 0), cost = cats.reduce((s, c) => s + c.cost, 0);
    const gp = showCosts ? sales - cost : 0;
    return { sales, gp, gpPct: sales ? (gp / sales) * 100 : 0, free: cats.reduce((s, c) => s + c.freeUnits, 0), returns: cats.reduce((s, c) => s + c.returns, 0) };
  }, [d, showCosts]);

  const exportExcel = async () => {
    if (!d) return;
    const headers = ['Category', 'ABC', 'Paid Units', 'Free Units', 'Net Sales', 'Share %', ...(showCosts ? ['GP', 'GP %'] : []), 'Returns'];
    const rows = d.categories.map(p => [p.name, p.abc, p.paidUnits, p.freeUnits, p.sales, Number(p.share.toFixed(2)), ...(showCosts ? [p.gp, Number(p.gpPct.toFixed(2))] : []), p.returns]);
    await exportSalesExcelTable(headers, rows, `${kind}_${name.replace(/[^\w]+/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`, { sheetName: 'Categories', numericColumns: ['Net Sales', 'GP', 'Returns'] });
  };

  const header = (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-4">
        <button onClick={onBack} className="h-11 w-11 flex items-center justify-center bg-white border border-slate-200 rounded-xl hover:border-[#D4AF37] hover:text-[#B8860B] transition-colors" title="Back"><ArrowLeft className="w-5 h-5" /></button>
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">{name}</h2>
          <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2"><Badge tone="neutral">{label}</Badge></div>
        </div>
      </div>
      <ExcelButton onClick={exportExcel} />
    </div>
  );

  if (isInitialLoading) return <TabLoader />;
  if (error) return <TabFetchError message={error} onRetry={() => void reload()} isRetrying={loading} className="min-h-[360px]" />;
  if (!d || !d.months.length) return <div className={PAGE}>{header}<NoData /></div>;

  const lastM = d.months[d.months.length - 1], prevM = d.months[d.months.length - 2];
  const Active = (tabs.find(x => x.id === tab) || tabs[0]).Component;

  return (
    <div className={PAGE}>
      {header}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Kpi label="Net Sales" value={f0(t.sales)} icon={Wallet} tone="emerald" sub={`${d.categories.length} categories`} badge={prevM && lastM ? <Delta value={prevM.sales ? ((lastM.sales - prevM.sales) / Math.abs(prevM.sales)) * 100 : null} /> : undefined} />
        {showCosts && <Kpi label="Gross Profit" value={f0(t.gp)} icon={TrendingUp} tone="indigo" sub="all periods in the filter" />}
        {showCosts && <Kpi dark label="Gross Margin" value={pct1(t.gpPct)} icon={Percent} sub="overall" />}
        <Kpi label="Returns" value={f2(t.returns)} icon={Undo2} tone="red" sub={t.sales ? `${pct1((t.returns / Math.max(t.sales + t.returns, 1)) * 100)} of gross sales` : ''} />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        <Kpi label="Free Units" value={f0(t.free)} icon={Gift} tone="amber" sub="free goods" />
        <Kpi label="Categories" value={String(d.categories.length)} icon={Layers} tone="slate" sub={`Top: ${d.categories[0]?.name || '-'}`} />
        <Kpi label="Products" value={String(d.products.length)} icon={Boxes} tone="slate" sub={`${d.products.filter(p => p.abc === 'A').length} class A`} />
        <Kpi label="Customers" value={String(d.customers.length)} icon={Wallet} tone="sky" sub={`${d.areas.length} areas`} />
      </div>

      <div className="flex gap-1 bg-slate-100 rounded-xl p-1">
        {tabs.map(x => (
          <button key={x.id} onClick={() => setTab(x.id)} className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${tab === x.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{x.label}</button>
        ))}
      </div>

      <Active name={name} d={d} showCosts={showCosts} />
    </div>
  );
}
