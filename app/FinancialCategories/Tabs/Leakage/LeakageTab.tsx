'use client';

import { useEffect, useMemo, useState } from 'react';
import { Gift, Undo2, Flame, Scissors } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import { useFinCat } from '@/app/FinancialCategories/Context/FinCatContext';
import { COLORS, Cat, GROUP_ORDER, f0, f2, pct1, compact, totalsOf } from '@/app/FinancialCategories/Utils/FinCatCalculations';
import { PAGE, PageHeader, Kpi, Panel, Badge, TableCard, THEAD, THCELL, ExcelButton, SearchBox, Select, Pills, tooltipStyle } from '@/app/FinancialCategories/Components/FinCatUi';
import NoData from '@/app/Components/DataState/NoDataTab';
import { exportSalesExcelTable } from '@/app/SalesAnalysis/Export/ExcelExport';

const axis = { fill: '#64748B', fontSize: 12, fontWeight: 500 };

export default function LeakageTab() {
  const { cats, showCosts } = useFinCat();
  const t = useMemo(() => totalsOf(cats), [cats]);
  const PAGE_SIZE = 50;
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'free' | 'returns' | 'table'>(showCosts ? 'free' : 'returns');
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('all');
  const [sort, setSort] = useState<{ k: keyof Cat | 'erosion'; dir: 1 | -1 }>({ k: 'freeCost', dir: -1 });

  const rows = useMemo(() => cats.map(c => ({ ...c, erosion: c.gpPctBeforeFree - c.gpPct }))
    .filter(c => (group === 'all' || c.group === group) && (!search.trim() || c.name.toLowerCase().includes(search.toLowerCase())))
    .sort((a, b) => { const av: any = (a as any)[sort.k], bv: any = (b as any)[sort.k]; return (typeof av === 'string' ? av.localeCompare(bv) : av - bv) * sort.dir; }), [cats, sort, group, search]);
  useEffect(() => { setPage(1); }, [search, group, sort]);
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const curPage = Math.min(page, totalPages);
  const pageRows = rows.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);
  const pageNumbers = useMemo(() => {
    const out: (number | '…')[] = [];
    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || Math.abs(i - curPage) <= 2) out.push(i);
      else if (out[out.length - 1] !== '…') out.push('…');
    }
    return out;
  }, [totalPages, curPage]);

  const freeChart = useMemo(() => [...cats].filter(c => c.freeCost > 0).sort((a, b) => b.freeCost - a.freeCost).map(c => ({ name: c.name, 'Free-goods cost': Math.round(c.freeCost) })), [cats]);
  const retChart = useMemo(() => [...cats].filter(c => c.returns > 0).sort((a, b) => b.returnRate - a.returnRate).map(c => ({ name: c.name, 'Return rate': Number(c.returnRate.toFixed(1)) })), [cats]);
  const worstErosion = [...rows].sort((a, b) => b.erosion - a.erosion)[0];

  const exportExcel = async () => {
    const headers = ['Category', 'Free Units', 'Free % of Paid', ...(showCosts ? ['Free-goods Cost', 'GP % before free', 'GP %'] : []), 'Returns', 'Return Rate %'];
    const out = rows.map(r => [r.name, r.free, Number(r.freeRate.toFixed(2)), ...(showCosts ? [r.freeCost, Number(r.gpPctBeforeFree.toFixed(2)), Number(r.gpPct.toFixed(2))] : []), r.returns, Number(r.returnRate.toFixed(2))]);
    await exportSalesExcelTable(headers, out, `financial_leakage_${new Date().toISOString().split('T')[0]}.xlsx`, { sheetName: 'Leakage', numericColumns: ['Free-goods Cost', 'Returns'] });
  };

  const th = (label: string, k: keyof Cat | 'erosion', hide = false) => hide ? null : (
    <th className={THCELL} onClick={() => setSort(s => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }))}>{label}{sort.k === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</th>);

  const bars = (title: string, sub: string, data: any[], key: string, color: string, isPct = false) => (
    <Panel title={title} subtitle={sub}>
      {data.length === 0 ? <div className="text-sm text-slate-300 font-semibold py-10 text-center">Nothing to show</div> : (
        <div style={{ height: Math.max(280, data.length * 38 + 40) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart layout="vertical" data={data} margin={{ top: 5, right: 50, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
              <XAxis type="number" tick={axis} tickFormatter={v => isPct ? `${v}%` : compact(v)} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" width={Math.min(560, Math.max(200, Math.max(...data.map((x: any) => String(x.name).length), 0) * 7 + 24))} tick={axis} interval={0} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => isPct ? `${v}%` : f0(Number(v))} />
              <Bar dataKey={key} radius={[0, 4, 4, 0]} barSize={18}>{data.map((_, i) => <Cell key={i} fill={color} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>)}
    </Panel>);

  return (
    <div className={PAGE}>
      <PageHeader title="Free Goods & Returns" subtitle="Where margin leaks: products given away and goods sent back">
        {view === 'table' && <SearchBox value={search} onChange={setSearch} placeholder="Search category..." />}
        {view === 'table' && <Select value={group} onChange={setGroup} minWidth={170} options={[{ value: 'all', label: 'All sections' }, ...GROUP_ORDER.filter(g => cats.some(c => c.group === g)).map(g => ({ value: g, label: g }))]} />}
        <ExcelButton onClick={exportExcel} />
      </PageHeader>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Kpi label="Free Units" value={f0(t.free)} icon={Gift} tone="amber" sub={`${pct1(t.paid ? (t.free / t.paid) * 100 : 0)} of paid units`} />
        {showCosts && <Kpi label="Free-goods Cost" value={f0(t.freeCost)} icon={Flame} tone="red" sub={`${pct1(t.sales ? (t.freeCost / t.sales) * 100 : 0)} of net sales`} />}
        <Kpi label="Returns" value={f0(t.returns)} icon={Undo2} tone="sky" sub={`${pct1(t.returnRate)} of gross sales`} />
        {showCosts && <Kpi dark label="Worst Margin Erosion" value={worstErosion ? `${worstErosion.erosion.toFixed(1)} pts` : '0'} icon={Scissors} sub={worstErosion?.name} />}
      </div>

      <Pills items={(showCosts ? [['free', 'Free-goods Cost'], ['returns', 'Return Rate'], ['table', 'Table']] : [['returns', 'Return Rate'], ['table', 'Table']]) as any} value={view} onChange={setView as any} equal />

      {showCosts && view === 'free' && bars('Free-goods Cost by Category', 'What was given away, valued at cost', freeChart, 'Free-goods cost', COLORS.amber)}
      {view === 'returns' && bars('Return Rate by Category', 'Returns as % of gross sales', retChart, 'Return rate', COLORS.red, true)}

      {view === 'table' && (
<>
      <TableCard>
        <table className="w-full text-sm">
          <thead className={THEAD}><tr>
            {th('Category', 'name')}{th('Free Units', 'free')}{th('Free % of Paid', 'freeRate')}{th('Free-goods Cost', 'freeCost', !showCosts)}
            {th('GP % before free', 'gpPctBeforeFree', !showCosts)}{th('GP %', 'gpPct', !showCosts)}{th('Returns', 'returns')}{th('Return Rate', 'returnRate')}
          </tr></thead>
          <tbody className="text-center divide-y divide-slate-50">
            {pageRows.length === 0 && <NoData isTable colSpan={9} title="NO CATEGORIES FOUND" message="Try another search or section." />}
            {pageRows.map(r => (
              <tr key={r.key} className="hover:bg-slate-50/60">
                <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                <td className="font-mono">{f0(r.free)}</td><td className="font-mono">{pct1(r.freeRate)}</td>
                {showCosts && <>
                  <td className="font-mono font-bold text-amber-600">{f2(r.freeCost)}</td>
                  <td className="font-mono">{pct1(r.gpPctBeforeFree)}</td><td className="font-mono">{pct1(r.gpPct)}</td>
                </>}
                <td className="font-mono">{f0(r.returns)}</td>
                <td><Badge tone={r.returnRate > 5 ? 'bad' : r.returnRate > 2 ? 'warn' : 'neutral'}>{pct1(r.returnRate)}</Badge></td>
              </tr>))}
          </tbody>
        </table>
      </TableCard>
      {rows.length > PAGE_SIZE && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-sm text-slate-500 font-medium">Showing {(curPage - 1) * PAGE_SIZE + 1}–{Math.min(curPage * PAGE_SIZE, rows.length)} of {rows.length}</div>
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
