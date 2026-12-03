'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { Users, UserX, PieChart as PieIcon, TrendingUp, ChevronDown, ChevronRight } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import { useFinCat } from '@/app/FinancialCategories/Context/FinCatContext';
import { getFinCatCustomers } from '@/app/FinancialCategories/Service/financial_categories_service';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import { exportSalesExcelTable } from '@/app/SalesAnalysis/Export/ExcelExport';
import { COLORS, Dim, f0, f2, pct1, compact } from '@/app/FinancialCategories/Utils/finCatCalc';
import { PAGE, PageHeader, SearchBox, Select, ExcelButton, Kpi, Panel, Badge, gpTone, ShareBar, TableCard, THEAD, THCELL, Pills, tooltipStyle } from '@/app/FinancialCategories/Components/ui';

interface C extends Dim { cats: Dim[]; area: string }
type Row = C & { gp: number; gpPct: number; share: number; topCat: string; catCount: number };
const FILTERS = [['all', 'All'], ['profit', 'Profitable'], ['loss', 'Loss-making'], ['low', 'Low margin < 10%']] as const;
const axis = { fill: '#64748B', fontSize: 12, fontWeight: 500 };

export default function CustomersTab() {
  const { userId, showCosts, filters, dataVersion } = useFinCat();
  const [search, setSearch] = useState('');
  const [flt, setFlt] = useState<(typeof FILTERS)[number][0]>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [sort, setSort] = useState<{ k: keyof Row; dir: 1 | -1 }>({ k: 'sales', dir: -1 });
  const PAGE_SIZE = 50;
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'top' | 'bottom' | 'table'>('top');
  const [area, setArea] = useState('all');

  const { data, isInitialLoading, error, reload, loading } = useSalesTabFetch({
    tabKey: 'fincat-customers', userId, filters, dataVersion,
    fetcher: () => getFinCatCustomers(userId, filters),
    initialData: null as C[] | null,
  });

  const rows = useMemo<Row[]>(() => {
    const list = data ?? [];
    const total = list.reduce((s, r) => s + Math.max(r.sales, 0), 0);
    return list.map(r => {
      const gp = showCosts ? r.sales - r.cost : 0;
      const top = [...r.cats].sort((a, b) => b.sales - a.sales)[0];
      return { ...r, gp, gpPct: r.sales ? (gp / r.sales) * 100 : 0, share: total ? (Math.max(r.sales, 0) / total) * 100 : 0, topCat: top?.name || '', catCount: r.cats.length };
    });
  }, [data, showCosts]);

  const visible = useMemo(() => {
    let r = rows;
    if (area !== 'all') r = r.filter(x => x.area === area);
    if (search.trim()) { const q = search.toLowerCase(); r = r.filter(x => x.name.toLowerCase().includes(q)); }
    if (flt === 'profit') r = r.filter(x => x.gp >= 0);
    if (flt === 'loss') r = r.filter(x => x.gp < 0);
    if (flt === 'low') r = r.filter(x => x.sales > 0 && x.gpPct >= 0 && x.gpPct < 10);
    return [...r].sort((a, b) => { const av: any = a[sort.k], bv: any = b[sort.k]; return (typeof av === 'string' ? av.localeCompare(bv) : av - bv) * sort.dir; });
  }, [rows, search, flt, sort, area]);
  const areas = useMemo(() => Array.from(new Set(rows.map(r => r.area).filter(Boolean))).sort(), [rows]);
  useEffect(() => { setPage(1); }, [search, flt, sort, area, data]);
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
    const bySales = [...rows].sort((a, b) => b.sales - a.sales);
    const loss = rows.filter(r => r.gp < 0);
    return { count: rows.length, loss: loss.length, lossAmt: loss.reduce((s, r) => s + r.gp, 0), top10: bySales.slice(0, 10).reduce((s, r) => s + r.share, 0), avgCats: rows.length ? rows.reduce((s, r) => s + r.catCount, 0) / rows.length : 0 };
  }, [rows]);
  const topGp = useMemo(() => [...rows].sort((a, b) => b.gp - a.gp).slice(0, 10).map(r => ({ name: r.name, GP: Math.round(r.gp) })), [rows]);
  const bottomGp = useMemo(() => [...rows].sort((a, b) => a.gp - b.gp).slice(0, 10).map(r => ({ name: r.name, GP: Math.round(r.gp) })), [rows]);

  const exportExcel = async () => {
    const headers = ['Customer', 'Area', 'Categories', 'Top Category', 'Net Sales', 'Share %', ...(showCosts ? ['GP', 'GP %'] : []), 'Paid Units', 'Free Units', 'Returns'];
    const out = visible.map(r => [r.name, r.area, r.catCount, r.topCat, r.sales, Number(r.share.toFixed(2)), ...(showCosts ? [r.gp, Number(r.gpPct.toFixed(2))] : []), r.paidUnits, r.freeUnits, r.returns]);
    await exportSalesExcelTable(headers, out, `financial_customers_${new Date().toISOString().split('T')[0]}.xlsx`, { sheetName: 'Customers', numericColumns: ['Net Sales', 'GP', 'Returns'] });
  };

  if (isInitialLoading) return <TabLoader />;
  if (error) return <TabFetchError message={error} onRetry={() => void reload()} isRetrying={loading} className="min-h-[360px]" />;
  if (!rows.length) return <NoData />;

  const th = (label: string, k: keyof Row, hide = false) => hide ? null : (
    <th className={THCELL} onClick={() => setSort(s => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }))}>{label}{sort.k === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</th>);
  const chart = (title: string, sub: string, d: { name: string; GP: number }[]) => (
    <Panel title={title} subtitle={sub}>
      <div style={{ height: Math.max(300, d.length * 36 + 40) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart layout="vertical" data={d} margin={{ top: 5, right: 40, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
            <XAxis type="number" tick={axis} tickFormatter={compact} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" width={Math.min(560, Math.max(200, Math.max(...d.map(x => x.name.length), 0) * 7 + 24))} tick={axis} interval={0} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => f0(Number(v))} />
            <Bar dataKey="GP" radius={[0, 4, 4, 0]} barSize={18}>{d.map((r, i) => <Cell key={i} fill={r.GP < 0 ? COLORS.red : COLORS.green} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>);

  return (
    <div className={PAGE}>
      <PageHeader title="Customers Profitability" subtitle="Who brings the sales — and who brings the profit — across the categories">
        <SearchBox value={search} onChange={setSearch} placeholder="Search customer..." />
        <Select value={area} onChange={setArea} minWidth={180} options={[{ value: 'all', label: 'All areas' }, ...areas.map(a => ({ value: a, label: a }))]} />
        <ExcelButton onClick={exportExcel} />
      </PageHeader>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Kpi label="Customers" value={f0(stats.count)} icon={Users} tone="slate" sub={`${stats.avgCats.toFixed(1)} categories each on average`} />
        {showCosts && <Kpi label="Loss-making" value={f0(stats.loss)} icon={UserX} tone="red" sub={`Total loss ${f0(stats.lossAmt)}`} />}
        <Kpi label="Top 10 Share" value={pct1(stats.top10)} icon={PieIcon} tone="indigo" sub="of net sales" />
        {showCosts && <Kpi dark label="Best Customer GP" value={f0(topGp[0]?.GP ?? 0)} icon={TrendingUp} sub={topGp[0]?.name} />}
      </div>

      <Pills items={(showCosts ? [['top', 'Top 10 Customers'], ['bottom', 'Bottom 10 Customers'], ['table', 'Table']] : [['table', 'Table']]) as any} value={showCosts ? view : 'table'} onChange={setView as any} equal />

      {showCosts && view === 'top' && chart('Top 10 Customers by Profit', 'Most profitable customers', topGp)}
      {showCosts && view === 'bottom' && chart('Bottom 10 Customers by Profit', 'Least profitable customers (losses first)', bottomGp)}

      {(view === 'table' || !showCosts) && (
<>
      {showCosts && <Pills items={FILTERS} value={flt} onChange={setFlt} />}

      <TableCard>
        <table className="w-full text-sm">
          <thead className={THEAD}><tr>
            <th className="w-8" />{th('Customer', 'name')}{th('Area', 'area')}{th('Cats', 'catCount')}{th('Top Category', 'topCat')}{th('Net Sales', 'sales')}{th('Share', 'share')}
            {th('GP', 'gp', !showCosts)}{th('GP %', 'gpPct', !showCosts)}{th('Free', 'freeUnits')}{th('Returns', 'returns')}
          </tr></thead>
          <tbody className="text-center divide-y divide-slate-50">
            {visible.length === 0 && <NoData isTable colSpan={11} title="NO CUSTOMERS FOUND" message="Try another search or filter." />}
            {pageRows.map(r => {
              const isOpen = open === r.name;
              return (
                <Fragment key={r.name}>
                  <tr className="hover:bg-slate-50/60 cursor-pointer" onClick={() => setOpen(isOpen ? null : r.name)}>
                    <td>{isOpen ? <ChevronDown className="w-4 h-4 text-[#D4AF37]" /> : <ChevronRight className="w-4 h-4 text-slate-300" />}</td>
                    <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td><td className="text-slate-500">{r.area}</td>
                    <td className="font-mono">{r.catCount}</td><td className="text-slate-600">{r.topCat}</td>
                    <td className="font-mono font-bold text-[#B8860B]">{f2(r.sales)}</td><td><ShareBar value={r.share} /></td>
                    {showCosts && <><td className={`font-mono font-bold ${r.gp < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{f2(r.gp)}</td><td><Badge tone={gpTone(r.gpPct)}>{pct1(r.gpPct)}</Badge></td></>}
                    <td className="font-mono">{f0(r.freeUnits)}</td><td className="font-mono">{f2(r.returns)}</td>
                  </tr>
                  {isOpen && (
                    <tr><td colSpan={11} className="bg-slate-50 p-4">
                      <table className="w-full text-xs">
                        <thead><tr className="text-slate-400 uppercase tracking-wider"><th className="py-2">Category</th><th>Net Sales</th>{showCosts && <><th>GP</th><th>GP %</th></>}<th>Paid</th><th>Free</th></tr></thead>
                        <tbody className="text-center divide-y divide-slate-100">
                          {[...r.cats].sort((a, b) => b.sales - a.sales).map(c => {
                            const gp = showCosts ? c.sales - c.cost : 0; const p = c.sales ? (gp / c.sales) * 100 : 0;
                            return (<tr key={c.name}><td className="py-2 font-bold text-slate-700">{c.name}</td><td className="font-mono">{f2(c.sales)}</td>
                              {showCosts && <><td className={`font-mono ${gp < 0 ? 'text-red-600' : ''}`}>{f2(gp)}</td><td><Badge tone={gpTone(p)}>{pct1(p)}</Badge></td></>}
                              <td className="font-mono">{f0(c.paidUnits)}</td><td className="font-mono">{f0(c.freeUnits)}</td></tr>);
                          })}
                        </tbody>
                      </table>
                    </td></tr>)}
                </Fragment>);
            })}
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
