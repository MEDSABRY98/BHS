'use client';

import { useEffect, useMemo, useState } from 'react';
import { Boxes, TrendingDown, Award, Gift } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import { useFinCat } from '@/app/FinancialCategories/Context/FinCatContext';
import { getFinCatProducts } from '@/app/FinancialCategories/Service/FinancialCategoriesService';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import { exportSalesExcelTable } from '@/app/SalesAnalysis/Export/ExcelExport';
import { COLORS, f0, f2, pct1, compact } from '@/app/FinancialCategories/Utils/FinCatCalculations';
import { PAGE, PageHeader, SearchBox, Select, ExcelButton, Kpi, Panel, Badge, gpTone, TableCard, THEAD, THCELL, Pills, tooltipStyle } from '@/app/FinancialCategories/Components/FinCatUi';

interface P { name: string; category: string; categoryName: string; group: string; sales: number; cost: number; paidUnits: number; freeUnits: number; returns: number; freeCost: number; customers: number }
type Row = P & { gp: number; gpPct: number; abc: 'A' | 'B' | 'C'; unitPrice: number; flag: string };
const FILTERS = [['all', 'All'], ['A', 'Class A'], ['loss', 'Loss-making'], ['low', 'Low margin < 10%'], ['free', 'Has free goods']] as const;
const axis = { fill: '#64748B', fontSize: 12, fontWeight: 500 };

export default function ProductsTab() {
  const { userId, showCosts, filters, dataVersion, cats } = useFinCat();
  const [search, setSearch] = useState('');
  const [catKey, setCatKey] = useState('all');
  const [flt, setFlt] = useState<(typeof FILTERS)[number][0]>('all');
  const [sort, setSort] = useState<{ k: keyof Row; dir: 1 | -1 }>({ k: 'sales', dir: -1 });
  const PAGE_SIZE = 50;
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'top' | 'bottom' | 'table'>('top');

  const { data, isInitialLoading, error, reload, loading } = useSalesTabFetch({
    tabKey: 'fincat-products', userId, filters, dataVersion,
    fetcher: () => getFinCatProducts(userId, filters),
    initialData: null as P[] | null,
  });

  const rows = useMemo<Row[]>(() => {
    const list = data ?? [];
    const total = list.reduce((s, r) => s + Math.max(r.sales, 0), 0);
    let run = 0;
    const abcMap = new Map<string, 'A' | 'B' | 'C'>();
    [...list].sort((a, b) => b.sales - a.sales).forEach(r => { run += Math.max(r.sales, 0); const c = total ? (run / total) * 100 : 100; abcMap.set(r.category + '||' + r.name, c <= 80 ? 'A' : c <= 95 ? 'B' : 'C'); });
    return list.map(r => {
      const gp = showCosts ? r.sales - r.cost : 0;
      const gpPct = r.sales ? (gp / r.sales) * 100 : 0;
      return { ...r, gp, gpPct, abc: abcMap.get(r.category + '||' + r.name) || 'C', unitPrice: r.paidUnits ? r.sales / r.paidUnits : 0,
        flag: showCosts && gp < 0 ? 'Negative GP' : showCosts && r.sales > 0 && gpPct < 10 ? 'Low margin' : r.freeUnits > 0 ? 'Has free units' : '' };
    });
  }, [data, showCosts]);

  const visible = useMemo(() => {
    let r = rows;
    if (catKey !== 'all') r = r.filter(x => x.category === catKey);
    if (search.trim()) { const q = search.toLowerCase(); r = r.filter(x => x.name.toLowerCase().includes(q) || x.categoryName.toLowerCase().includes(q)); }
    if (flt === 'A') r = r.filter(x => x.abc === 'A');
    if (flt === 'loss') r = r.filter(x => x.gp < 0);
    if (flt === 'low') r = r.filter(x => x.sales > 0 && x.gpPct >= 0 && x.gpPct < 10);
    if (flt === 'free') r = r.filter(x => x.freeUnits > 0);
    return [...r].sort((a, b) => { const av: any = a[sort.k], bv: any = b[sort.k]; return (typeof av === 'string' ? av.localeCompare(bv) : av - bv) * sort.dir; });
  }, [rows, catKey, search, flt, sort]);

  useEffect(() => { setPage(1); }, [search, catKey, flt, sort, data]);
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const curPage = Math.min(page, totalPages);
  const pageRows = visible.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);
  const pageNumbers = useMemo(() => {
    const out: (number | '…')[] = [];
    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || Math.abs(i - curPage) <= 2) out.push(i);
      else if (out[out.length - 1] !== '…') out.push('…');
    }
    return out;
  }, [totalPages, curPage]);

  const stats = useMemo(() => {
    const loss = rows.filter(r => r.gp < 0);
    return { count: rows.length, loss: loss.length, lossAmt: loss.reduce((s, r) => s + r.gp, 0), a: rows.filter(r => r.abc === 'A').length, free: rows.filter(r => r.freeUnits > 0).length, freeCost: rows.reduce((s, r) => s + r.freeCost, 0) };
  }, [rows]);

  const top = useMemo(() => [...rows].sort((a, b) => b.gp - a.gp).slice(0, 10).map(r => ({ name: r.name, GP: Math.round(r.gp) })), [rows]);
  const bottom = useMemo(() => [...rows].sort((a, b) => a.gp - b.gp).slice(0, 10).map(r => ({ name: r.name, GP: Math.round(r.gp) })), [rows]);

  const exportExcel = async () => {
    const headers = ['Product', 'Category', 'Group', 'ABC', 'Paid Units', 'Free Units', 'Avg Price', 'Net Sales', ...(showCosts ? ['GP', 'GP %', 'Free Cost', 'Flag'] : []), 'Returns', 'Customers'];
    const out = visible.map(r => [r.name, r.categoryName, r.group, r.abc, r.paidUnits, r.freeUnits, Number(r.unitPrice.toFixed(2)), r.sales, ...(showCosts ? [r.gp, Number(r.gpPct.toFixed(2)), r.freeCost, r.flag] : []), r.returns, r.customers]);
    await exportSalesExcelTable(headers, out, `financial_products_${new Date().toISOString().split('T')[0]}.xlsx`, { sheetName: 'Products', numericColumns: ['Net Sales', 'GP', 'Free Cost', 'Returns'] });
  };

  if (isInitialLoading) return <TabLoader />;
  if (error) return <TabFetchError message={error} onRetry={() => void reload()} isRetrying={loading} className="min-h-[360px]" />;
  if (!rows.length) return <NoData />;

  const th = (label: string, k: keyof Row, hide = false) => hide ? null : (
    <th className={THCELL} onClick={() => setSort(s => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }))}>{label}{sort.k === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</th>);
  const barChart = (title: string, sub: string, d: { name: string; GP: number }[]) => (
    <Panel title={title} subtitle={sub}>
      <div style={{ height: Math.max(300, d.length * 36 + 40) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart layout="vertical" data={d} margin={{ top: 5, right: 40, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
            <XAxis type="number" tick={axis} tickFormatter={compact} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" width={Math.min(560, Math.max(200, Math.max(...d.map(x => x.name.length), 0) * 7 + 24))} tick={{ ...axis, fontSize: 12 }} interval={0} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => f0(Number(v))} />
            <Bar dataKey="GP" radius={[0, 4, 4, 0]} barSize={18}>{d.map((r, i) => <Cell key={i} fill={r.GP < 0 ? COLORS.red : COLORS.green} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>);

  return (
    <div className={PAGE}>
      <PageHeader title="Products Financials" subtitle="Every product across all categories — ABC class, margin and red flags">
        <SearchBox value={search} onChange={setSearch} placeholder="Search product..." />
        <Select value={catKey} onChange={setCatKey} minWidth={220}
          options={[{ value: 'all', label: 'All categories' }, ...[...cats].sort((a, b) => a.name.localeCompare(b.name)).map(c => ({ value: c.key, label: c.name }))]} />
        <ExcelButton onClick={exportExcel} />
      </PageHeader>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Kpi label="Products" value={f0(stats.count)} icon={Boxes} tone="slate" sub={`${stats.a} are class A`} />
        {showCosts && <Kpi label="Loss-making" value={f0(stats.loss)} icon={TrendingDown} tone="red" sub={`Total loss ${f0(stats.lossAmt)}`} />}
        {showCosts && <Kpi label="Best Product GP" value={f0(top[0]?.GP ?? 0)} icon={Award} tone="emerald" sub={top[0]?.name} />}
        <Kpi dark label="With Free Goods" value={f0(stats.free)} icon={Gift} sub={showCosts ? `Cost ${f0(stats.freeCost)}` : 'products'} />
      </div>

      <Pills items={(showCosts ? [['top', 'Top 10 Products'], ['bottom', 'Bottom 10 Products'], ['table', 'Table']] : [['table', 'Table']]) as any} value={showCosts ? view : 'table'} onChange={setView as any} equal />

      {showCosts && view === 'top' && barChart('Top 10 Products by Profit', 'Highest gross profit', top)}
      {showCosts && view === 'bottom' && barChart('Bottom 10 Products by Profit', 'Lowest gross profit (losses first)', bottom)}

      {(view === 'table' || !showCosts) && (
<>
      <Pills items={FILTERS} value={flt} onChange={setFlt} />

      <TableCard>
        <table className="w-full text-sm">
          <thead className={THEAD}><tr>
            {th('Product', 'name')}{th('Category', 'categoryName')}{th('Customers', 'customers')}{th('ABC', 'abc')}{th('Paid', 'paidUnits')}{th('Free', 'freeUnits')}{th('Avg Price', 'unitPrice')}
            {th('Net Sales', 'sales')}{th('GP', 'gp', !showCosts)}{th('GP %', 'gpPct', !showCosts)}{th('Free Cost', 'freeCost', !showCosts)}
          </tr></thead>
          <tbody className="text-center divide-y divide-slate-50">
            {pageRows.length === 0 && <NoData isTable colSpan={11} title="NO PRODUCTS FOUND" message="Try another search, category or filter." />}
            {pageRows.map(r => (
              <tr key={r.category + r.name} className="hover:bg-slate-50/60">
                <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                <td className="text-slate-500">{r.categoryName}</td>
                <td className="font-mono">{r.customers}</td>
                <td><Badge tone={r.abc === 'A' ? 'good' : r.abc === 'B' ? 'warn' : 'neutral'}>{r.abc}</Badge></td>
                <td className="font-mono">{f0(r.paidUnits)}</td><td className="font-mono">{f0(r.freeUnits)}</td><td className="font-mono">{f2(r.unitPrice)}</td>
                <td className="font-mono font-bold text-[#B8860B]">{f2(r.sales)}</td>
                {showCosts && <><td className={`font-mono font-bold ${r.gp < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{f2(r.gp)}</td><td><Badge tone={gpTone(r.gpPct)}>{pct1(r.gpPct)}</Badge></td><td className="font-mono text-slate-500">{f2(r.freeCost)}</td></>}
              </tr>))}
          </tbody>
        </table>
      </TableCard>
      {visible.length > PAGE_SIZE && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-sm text-slate-500 font-medium">Showing {(curPage - 1) * PAGE_SIZE + 1}–{Math.min(curPage * PAGE_SIZE, visible.length)} of {visible.length}</div>
          <div className="flex items-center gap-1">
            <button disabled={curPage === 1} onClick={() => setPage(curPage - 1)} className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm font-bold text-slate-600 disabled:opacity-40 hover:border-[#D4AF37]">Prev</button>
            {pageNumbers.map((n, i) => n === '…'
              ? <span key={'e' + i} className="px-2 text-slate-400">…</span>
              : <button key={n} onClick={() => setPage(n)} className={`min-w-[38px] px-3 py-2 rounded-lg text-sm font-bold border ${n === curPage ? 'bg-slate-900 text-[#D4AF37] border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-[#D4AF37]'}`}>{n}</button>)}
            <button disabled={curPage === totalPages} onClick={() => setPage(curPage + 1)} className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm font-bold text-slate-600 disabled:opacity-40 hover:border-[#D4AF37]">Next</button>
          </div>
        </div>
      )}
</>
      )}
    </div>
  );
}
