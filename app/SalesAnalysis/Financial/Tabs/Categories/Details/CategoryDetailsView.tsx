'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, Wallet, TrendingUp, Percent, Package, Gift, Undo2, Users, Boxes } from 'lucide-react';
import { useFinSales } from '@/app/SalesAnalysis/Financial/Context/FinSalesContext';
import { getFinSalesDetails } from '@/app/SalesAnalysis/Financial/Service/FinancialSalesService';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import TabLoader from '@/app/Components/Loading/TabLoader';
import { exportStyledExcelTable as exportSalesExcelTable } from '@/app/Components/Export/ExcelExport';
import { Cat, Dim, MonthAgg, buildDims, f0, f2, pct1 } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';
import { PAGE, Kpi, Badge, ExcelButton, Delta } from '@/app/SalesAnalysis/Financial/Components/FinSalesUi';
import MonthlyTrendTab from './MonthlyTrendTab';
import CategoryProductsTab from './CategoryProductsTab';
import CategoryCustomersTab from './CategoryCustomersTab';
import CategoryAreasTab from './CategoryAreasTab';
import CategorySalesRepsTab from './CategorySalesRepsTab';
import KeyInsightsTab from './KeyInsightsTab';

export default function CategoryDetailsView({ cat, onBack }: { cat: Cat; onBack: () => void }) {
  const { userId, showCosts, filters, dataVersion } = useFinSales();
  const { data, isInitialLoading, error, reload, loading } = useSalesTabFetch({
    tabKey: 'fincat-details', userId, filters, dataVersion, extraKey: cat.key,
    fetcher: () => getFinSalesDetails(userId, filters, cat.key),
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

      {tab === 'trend' && <MonthlyTrendTab cat={cat} d={d} showCosts={showCosts} />}
      {tab === 'products' && <CategoryProductsTab cat={cat} d={d} showCosts={showCosts} />}
      {tab === 'customers' && <CategoryCustomersTab cat={cat} d={d} showCosts={showCosts} />}
      {tab === 'areas' && <CategoryAreasTab cat={cat} d={d} showCosts={showCosts} />}
      {tab === 'reps' && <CategorySalesRepsTab cat={cat} d={d} showCosts={showCosts} />}
      {tab === 'insights' && <KeyInsightsTab cat={cat} d={d} showCosts={showCosts} />}
    </div>
  );
}
