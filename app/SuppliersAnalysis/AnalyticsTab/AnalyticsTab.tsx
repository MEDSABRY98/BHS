'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, FileSpreadsheet, FileText, Loader2, Search } from 'lucide-react';
import NoData from '../../Components/DataState/NoDataTab';
import { exportStyledExcel } from '../../Components/Export/ExcelExport';
import { useSuppliersData } from '../Context/SuppliersDataContext';
import { buildAnalytics, buildMonthly, changePercent, monthlyCards, round2, type AnalyticsRow } from './AnalyticsData';
import MonthlyChartModal from './MonthlyChartModal';
import { generateAllMonthlyChartsPdf } from './MonthlyChartPdf';

type SortKey = 'name' | 'term' | 'previous' | 'current' | 'difference' | 'percent';

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percentText = (p: number | null) => (p === null ? '—' : `${p > 0 ? '+' : ''}${p.toFixed(1)}%`);
const tone = (n: number | null) => (!n ? 'text-slate-400' : n > 0 ? 'text-emerald-600' : 'text-red-500');

export default function AnalyticsTab() {
  // all the lines: the years compared are fixed, so the sidebar date filter is not applied here
  const { suppliers, allTransactions } = useSuppliersData();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'name', desc: false });
  const [chartOf, setChartOf] = useState<{ id: string; name: string; term: AnalyticsRow['term'] } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const year = new Date().getFullYear();

  const all = useMemo(() => buildAnalytics(suppliers, allTransactions, year), [suppliers, allTransactions, year]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = all.filter((r) => !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
    return list.sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      const d = typeof x === 'string' ? x.localeCompare(String(y)) : (x ?? -Infinity) === (y ?? -Infinity) ? 0 : (x ?? -Infinity) < ((y as number | null) ?? -Infinity) ? -1 : 1;
      return sort.desc ? -d : d;
    });
  }, [all, search, sort]);

  const totals = useMemo(() => {
    const previous = round2(rows.reduce((s, r) => s + r.previous, 0));
    const current = round2(rows.reduce((s, r) => s + r.current, 0));
    return { previous, current, difference: round2(current - previous), percent: changePercent(previous, current) };
  }, [rows]);

  const columns: { key: SortKey; label: string }[] = [
    { key: 'name', label: 'Supplier Name' },
    { key: 'term', label: 'Payment Term' },
    { key: 'previous', label: `Purchases ${year - 1}` },
    { key: 'current', label: `Purchases ${year}` },
    { key: 'difference', label: 'Difference' },
    { key: 'percent', label: 'Change %' },
  ];

  const cards = [
    { label: `Purchases ${year - 1}`, value: money(totals.previous), color: 'text-slate-900' },
    { label: `Purchases ${year}`, value: money(totals.current), color: 'text-slate-900' },
    { label: 'Difference', value: money(totals.difference), color: tone(totals.difference) },
    { label: 'Change %', value: percentText(totals.percent), color: tone(totals.percent) },
  ];

  const toRow = (r: Pick<AnalyticsRow, 'previous' | 'current' | 'difference' | 'percent'>, name: string, term: string) => ({
    'Supplier Name': name,
    'Payment Term': term,
    [`Purchases ${year - 1}`]: r.previous,
    [`Purchases ${year}`]: r.current,
    Difference: r.difference,
    'Change %': percentText(r.percent),
  });

  const exportToExcel = async () => {
    if (!rows.length) return;
    await exportStyledExcel(
      [...rows.map((r) => toRow(r, r.name, `${r.term} Days`)), toRow(totals, 'GRAND TOTALS', '')],
      `Supplier Analytics ${year - 1} - ${year}`,
      { sheetName: 'Supplier Analytics', columnWidth: 22, numericColumns: [`Purchases ${year - 1}`, `Purchases ${year}`, 'Difference'] },
    );
  };

  // the suppliers on screen (same search and order), a page each
  const exportToPdf = async () => {
    if (!rows.length || pdfBusy) return;
    setPdfBusy(true);
    try {
      // let the spinner show before the pages are drawn
      await new Promise((resolve) => setTimeout(resolve, 50));
      await generateAllMonthlyChartsPdf(
        rows.map((r) => {
          const months = buildMonthly(allTransactions, r.id, year);
          return { name: r.name, term: r.term, year, months, cards: monthlyCards(months, year) };
        }),
      );
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Supplier Analytics</h2>
          <button type="button" onClick={() => void exportToExcel()} title="Export to Excel" className="flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 hover:bg-emerald-600 hover:text-white transition-all cursor-pointer">
            <FileSpreadsheet className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => void exportToPdf()} disabled={pdfBusy || !rows.length} title="Download PDF (a page for each supplier)" className="flex items-center justify-center w-9 h-9 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-600 hover:text-white transition-all cursor-pointer disabled:opacity-50 disabled:cursor-default">
            {pdfBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
          </button>
        </div>
        <div className="relative">
          <input type="text" placeholder="Search suppliers..." value={search} onChange={(e) => setSearch(e.target.value)} dir="auto" className="w-full sm:w-64 pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] transition-all" />
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 text-center">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">{c.label}</p>
            <p className={`mt-2 text-xl sm:text-2xl font-black tracking-tight ${c.color}`}>{c.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full table-fixed sm:min-w-[1000px] text-sm text-center">
            {/* fixed widths: sorting or searching must not move the columns */}
            <colgroup>
              {columns.map((c) => (
                <col key={c.key} className={c.key === 'name' ? 'w-[25%]' : 'w-[15%]'} />
              ))}
            </colgroup>
            <thead className="text-xs uppercase text-white font-bold tracking-[0.1em] bg-black">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className="px-3 py-5 cursor-pointer hover:text-[#D4AF37] transition-colors whitespace-nowrap" onClick={() => setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : c.key !== 'name' }))}>
                    <span className="inline-flex items-center justify-center gap-1">
                      {c.label}
                      {sort.key === c.key && (sort.desc ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!rows.length ? (
                <NoData isTable colSpan={columns.length} title="NO PURCHASES FOUND" message={all.length ? 'No suppliers match your search.' : `No invoices in ${year - 1} or ${year}.`} />
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                    <td className="px-3 py-4 font-bold text-slate-800 break-words" dir="auto">
                      <button type="button" onClick={() => setChartOf({ id: r.id, name: r.name, term: r.term })} className="font-bold hover:text-[#B8860B] hover:underline cursor-pointer" title="Monthly chart">
                        {r.name}
                      </button>
                    </td>
                    <td className="px-3 py-4 font-mono font-medium text-slate-500 whitespace-nowrap">{r.term} Days</td>
                    <td className="px-3 py-4 font-mono font-bold text-slate-500">{money(r.previous)}</td>
                    <td className="px-3 py-4 font-mono font-bold text-slate-900">{money(r.current)}</td>
                    <td className={`px-3 py-4 font-mono font-bold ${tone(r.difference)}`}>{money(r.difference)}</td>
                    <td className={`px-3 py-4 font-mono font-bold ${tone(r.percent)}`}>{percentText(r.percent)}</td>
                  </tr>
                ))
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="bg-slate-50/50 border-t border-slate-100">
                <tr className="font-black">
                  <td colSpan={2} className="px-3 py-5 uppercase tracking-widest text-[11px] text-slate-800">Grand Totals</td>
                  <td className="px-3 py-5 text-slate-600">{money(totals.previous)}</td>
                  <td className="px-3 py-5 text-slate-900">{money(totals.current)}</td>
                  <td className={`px-3 py-5 ${tone(totals.difference)}`}>{money(totals.difference)}</td>
                  <td className={`px-3 py-5 ${tone(totals.percent)}`}>{percentText(totals.percent)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {chartOf && <MonthlyChartModal supplier={chartOf} transactions={allTransactions} year={year} onClose={() => setChartOf(null)} />}
    </div>
  );
}
