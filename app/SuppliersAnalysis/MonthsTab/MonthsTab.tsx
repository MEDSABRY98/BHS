'use client';

// Suppliers Analysis → Months: one card per month (the open amount of that month); a card opens
// the suppliers of that month with their open amount and PDF / Excel download.

import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, FilePlus2, FileSpreadsheet, FileText, Loader2, Search } from 'lucide-react';
import NoData from '../../Components/DataState/NoDataTab';
import { toast } from '../../Components/Notification';
import CreateAllDialog from './CreateAllDialog';
import { useSuppliersData } from '../Context/SuppliersDataContext';
import { buildSupplierStatement } from '../SuppliersTab/Statement/StatementData';
import { generateSupplierStatementPDF } from '../SuppliersTab/Statement/StatementPdf';
import { generateSupplierStatementExcel } from '../SuppliersTab/Statement/StatementExcel';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (key: string) => (key === 'none' ? 'No Date' : `${MONTHS[Number(key.slice(5, 7)) - 1] || key} ${key.slice(0, 4)}`);
const money = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;
const tone = (v: number) => (v > 0 ? 'text-red-500' : v < 0 ? 'text-emerald-500' : 'text-slate-400');

interface MonthData {
  key: string;
  total: number;
  suppliers: { id: string; name: string; amount: number }[];
}

export default function MonthsTab() {
  const { suppliers, transactions } = useSuppliersData();
  const [open, setOpen] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [monthPdfBusy, setMonthPdfBusy] = useState(false);
  // the supplier whose clearance + payment + credit note are being created
  const [creating, setCreating] = useState<MonthData['suppliers'][number] | null>(null);

  // open amount per month per supplier = sum of the residual amounts of that month's entries
  const months = useMemo<MonthData[]>(() => {
    const nameOf: Record<string, string> = {};
    suppliers.forEach((s) => (nameOf[s['SUPPLIER ID']] = s['SUPPLIER NAME'] || s['SUPPLIER ID']));
    const map = new Map<string, Map<string, number>>();
    transactions.forEach((t) => {
      const id = t['SUPPLIER ID'];
      const residual = Number(t['RESIDUAL AMOUNT']) || 0;
      if (!id || residual === 0) return;
      const d = t.DATE ? String(t.DATE).split('T')[0] : '';
      const key = /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : 'none';
      if (!map.has(key)) map.set(key, new Map());
      const m = map.get(key)!;
      m.set(id, (m.get(id) || 0) + residual);
    });
    return Array.from(map.entries())
      .map(([key, m]) => {
        const list = Array.from(m.entries())
          .map(([id, amount]) => ({ id, name: nameOf[id] || id, amount: round2(amount) }))
          .filter((x) => Math.abs(x.amount) >= 0.01)
          .sort((a, b) => a.name.localeCompare(b.name));
        return { key, total: round2(list.reduce((s, x) => s + x.amount, 0)), suppliers: list };
      })
      .filter((x) => x.suppliers.length)
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [suppliers, transactions]);

  const current = open ? months.find((m) => m.key === open) : null;
  const rows = useMemo(() => {
    if (!current) return [];
    const q = search.trim().toLowerCase();
    return q ? current.suppliers.filter((s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)) : current.suppliers;
  }, [current, search]);
  const rowsTotal = round2(rows.reduce((s, r) => s + r.amount, 0));

  // one supplier's open items of this month, as PDF or Excel
  const exportSupplier = async (kind: 'pdf' | 'xl', id: string, name: string) => {
    if (!current || current.key === 'none' || rowBusy) return;
    setRowBusy(`${kind}-${id}`);
    try {
      const list = buildSupplierStatement(id, transactions, 'open', current.key.slice(0, 4), current.key.slice(5, 7));
      if (!list.length) {
        toast.warning(`No open items for ${name} in ${monthName(current.key)}.`);
        return;
      }
      if (kind === 'xl') await generateSupplierStatementExcel(name, list);
      else await generateSupplierStatementPDF(name, list);
    } catch {
      toast.error('Could not create the file');
    } finally {
      setRowBusy(null);
    }
  };

  // the table on screen (after the search) as one PDF
  const exportMonthPdf = async () => {
    if (!current || !rows.length || monthPdfBusy) return;
    setMonthPdfBusy(true);
    try {
      const { generateMonthsPdf } = await import('./MonthsPdf');
      await generateMonthsPdf(rows, monthName(current.key));
    } catch {
      toast.error('Could not create the PDF');
    } finally {
      setMonthPdfBusy(false);
    }
  };

  if (!months.length) return <NoData title="NO DATA FOUND" message="No open amounts for any month." />;

  // one month: the suppliers table
  if (current) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => { setOpen(null); setSearch(''); }} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 flex items-center justify-center" title="Back to months" aria-label="Back">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">{monthName(current.key)}</h2>
              <p className="text-xs font-bold text-slate-400">
                {rows.length} suppliers · Total {money(rowsTotal)}
              </p>
            </div>
            <button type="button" title="PDF" onClick={() => void exportMonthPdf()} disabled={monthPdfBusy || !rows.length} className="flex items-center justify-center w-10 h-10 rounded-xl bg-red-50 text-red-500 border border-red-200 hover:bg-red-500 hover:text-white transition-all disabled:opacity-50 cursor-pointer">
              {monthPdfBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search supplier..." className="h-10 w-56 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 placeholder:text-slate-300 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
          <div>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-black text-xs font-black uppercase tracking-[0.12em] text-white text-center border-b-2 border-[#C4A052]">
                  <th className="py-3.5 px-4 w-16">#</th>
                  <th className="py-3.5 px-4">Supplier</th>
                  <th className="py-3.5 px-4 w-64">Open Amount</th>
                  <th className="py-3.5 px-4 w-48">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {rows.map((r, i) => (
                  <tr key={r.id} className="text-center hover:bg-slate-50/60">
                    <td className="py-3 px-4 text-xs font-black text-slate-400">{i + 1}</td>
                    <td className="py-3 px-4 font-bold text-slate-800" dir="auto">
                      {r.name}
                    </td>
                    <td className={`py-3 px-4 font-mono font-bold tabular-nums ${tone(r.amount)}`}>{money(r.amount)}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-2">
                        {/* only when we owe the supplier for this month (open amount below zero) */}
                        <button type="button" title="Clearance + Payment + Credit Note" onClick={() => setCreating(r)} disabled={r.amount >= 0 || current.key === 'none'} className="flex items-center justify-center w-9 h-9 rounded-xl bg-[#C4A052]/10 text-[#8a6d2f] border border-[#C4A052]/40 hover:bg-[#182E56] hover:text-[#C4A052] transition-all disabled:opacity-30 cursor-pointer disabled:cursor-default">
                          <FilePlus2 className="w-4 h-4" />
                        </button>
                        <button type="button" title="Excel" onClick={() => void exportSupplier('xl', r.id, r.name)} disabled={!!rowBusy || current.key === 'none'} className="flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 hover:bg-emerald-600 hover:text-white transition-all disabled:opacity-50 cursor-pointer">
                          {rowBusy === `xl-${r.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
                        </button>
                        <button type="button" title="PDF" onClick={() => void exportSupplier('pdf', r.id, r.name)} disabled={!!rowBusy || current.key === 'none'} className="flex items-center justify-center w-9 h-9 rounded-xl bg-red-50 text-red-500 border border-red-200 hover:bg-red-500 hover:text-white transition-all disabled:opacity-50 cursor-pointer">
                          {rowBusy === `pdf-${r.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-sm font-bold text-slate-400">
                      No suppliers match the search
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-slate-50/50 border-t border-slate-100">
                <tr className="text-center">
                  <td colSpan={2} className="py-4 px-4" />
                  <td className={`py-4 px-4 font-black text-[15px] tabular-nums ${rowsTotal === 0 ? 'text-slate-800' : tone(rowsTotal)}`}>{money(rowsTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {creating && (
          <CreateAllDialog supplierId={creating.id} supplierName={creating.name} monthKey={current.key} monthLabel={monthName(current.key)} amount={-creating.amount} onClose={() => setCreating(null)} />
        )}
      </div>
    );
  }

  // the months: a card each
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Months</h2>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {months.map((m) => {
          const [year, month] = m.key === 'none' ? ['', ''] : [m.key.slice(0, 4), MONTHS[Number(m.key.slice(5, 7)) - 1]];
          return (
            <button key={m.key} type="button" onClick={() => setOpen(m.key)} className="group flex flex-col text-center bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-lg hover:border-[#C4A052] cursor-pointer">
              <div className="flex items-center justify-between gap-2 px-5 py-3.5 bg-black border-b-2 border-[#C4A052]">
                <span className="flex items-center gap-2 min-w-0">
                  <CalendarDays className="w-4 h-4 text-[#C4A052] shrink-0" />
                  <span className="text-base font-black text-white tracking-tight truncate">{month || monthName(m.key)}</span>
                </span>
                {year && <span className="text-xs font-black text-[#C4A052] tracking-widest">{year}</span>}
              </div>
              <div className="px-5 py-6">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Open amount</p>
                <p className={`mt-1.5 text-2xl font-black tabular-nums ${tone(m.total)}`}>{money(m.total)}</p>
              </div>
              <div className="mt-auto flex items-center justify-between gap-2 px-5 py-3 bg-slate-50/70 border-t border-slate-100">
                <span className="text-xs font-bold text-slate-500">{m.suppliers.length} suppliers</span>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-[#C4A052] group-hover:translate-x-1 transition-all" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
