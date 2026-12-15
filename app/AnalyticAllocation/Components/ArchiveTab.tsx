'use client';

import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Loader2, Pencil, Search, Trash2, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import NoData from '@/app/Components/DataState/NoDataTab';
import ConfirmDialog from '@/app/Components/Dialog/ConfirmDialog';
import AllocationDetails from './AllocationDetails';
import { deleteAllocation } from '../Service/AnalyticService';
import { exportAllocationExcel, exportAllocationPdf } from '../Utils/AnalyticExport';
import { shortId, formatAmount, formatDate, round2, type Allocation } from '../Utils/AnalyticTypes';

interface ArchiveTabProps {
  allocations: Allocation[];
  admin: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onEdit: (a: Allocation) => void;
  onDeleted: (id: string) => void;
}

export default function ArchiveTab({ allocations, admin, canEdit, canDelete, onEdit, onDeleted }: ArchiveTabProps) {
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Allocation | null>(null);
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<string | null>(null); // id of the allocation opened by its title

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allocations.filter((a) => {
      if (dateFrom && a.ALLOC_DATE < dateFrom) return false;
      if (dateTo && a.ALLOC_DATE > dateTo) return false;
      if (!q) return true;
      return (
        a.TITLE.toLowerCase().includes(q) ||
        a.NOTES.toLowerCase().includes(q) ||
        formatAmount(a.AMOUNT).includes(q) ||
        a.PEOPLE.some((p) => p.NAME.toLowerCase().includes(q)) ||
        a.LINES.some((l) => l.ACCOUNT.toLowerCase().includes(q) || (l.PROJECT || '').toLowerCase().includes(q))
      );
    });
  }, [allocations, search, dateFrom, dateTo]);
  const total = round2(rows.reduce((s, a) => s + a.AMOUNT, 0));
  // grouped by the month of the allocation date, the latest month first (inside a month the list order stays)
  const months = useMemo(() => {
    const map = new Map<string, Allocation[]>();
    for (const a of rows) {
      const key = a.ALLOC_DATE.slice(0, 7);
      map.set(key, [...(map.get(key) || []), a]);
    }
    return Array.from(map.entries())
      .sort((x, y) => y[0].localeCompare(x[0]))
      .map(([key, list]) => {
        const [y, m] = key.split('-').map(Number);
        const label = y && m ? new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'No date';
        return { key, label, list, total: round2(list.reduce((s, a) => s + a.AMOUNT, 0)) };
      });
  }, [rows]);

  // 50 allocations a page, in the order of the months above (a month can continue on the next page)
  const PAGE_SIZE = 50;
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  useEffect(() => setPage(1), [search, dateFrom, dateTo]);
  const pageMonths = useMemo(() => {
    const from = (currentPage - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE;
    let seen = 0;
    const out: { key: string; label: string; count: number; total: number; list: Allocation[] }[] = [];
    for (const mo of months) {
      const part = mo.list.slice(Math.max(0, from - seen), Math.max(0, to - seen));
      seen += mo.list.length;
      if (part.length) out.push({ key: mo.key, label: mo.label, count: mo.list.length, total: mo.total, list: part });
    }
    return out;
  }, [months, currentPage]);

  const run = async (a: Allocation, kind: 'pdf' | 'excel') => {
    setBusy(`${kind}-${a.ID}`);
    try {
      await (kind === 'pdf' ? exportAllocationPdf(a) : exportAllocationExcel(a));
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the file');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(`del-${deleteTarget.ID}`);
    try {
      await deleteAllocation(deleteTarget.ID);
      onDeleted(deleteTarget.ID);
      toast.success('Allocation deleted');
      setDeleteTarget(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not delete');
    } finally {
      setBusy(null);
    }
  };

  const opened = viewing ? allocations.find((a) => a.ID === viewing) : null;
  if (opened) return <AllocationDetails allocation={opened} onBack={() => setViewing(null)} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Archive</h1>
        <span className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-white border border-slate-100 shadow-sm text-sm font-bold text-slate-700">
          <span className="text-slate-400 mr-1">{rows.length} ·</span>AED {formatAmount(total)}
        </span>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, person, account, amount…" dir="auto" className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
        </div>
        <div className="flex items-center gap-2">
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-11 px-3 rounded-xl border border-slate-200 text-sm" title="From date" />
          <span className="text-slate-300">—</span>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-11 px-3 rounded-xl border border-slate-200 text-sm" title="To date" />
        </div>
        {(search || dateFrom || dateTo) && (
          <button onClick={() => { setSearch(''); setDateFrom(''); setDateTo(''); }} className="h-11 px-4 rounded-xl border border-slate-200 text-sm font-bold text-slate-500 hover:bg-slate-50 flex items-center gap-1.5">
            <X className="w-4 h-4" /> Clear
          </button>
        )}
      </div>

      <div className="space-y-6">
        {pageMonths.map((mo) => (
          <section key={mo.key} className="space-y-3">
            <div className="flex items-center justify-between gap-3 px-1">
              <h2 className="text-lg font-black text-slate-900 tracking-tight">{mo.label}</h2>
              <span className="text-xs font-bold text-slate-500">
                <span className="text-slate-400 mr-1">{mo.count} ·</span>AED {formatAmount(mo.total)}
              </span>
            </div>
        {mo.list.map((a) => {
          return (
            <div key={a.ID} className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1 text-left">
                  <div className="min-w-0">
                    <button type="button" onClick={() => setViewing(a.ID)} className="block max-w-full text-left font-black text-slate-900 truncate hover:text-[#B8932F] hover:underline underline-offset-4" dir="auto" title="Open the details">
                      {a.TITLE}
                    </button>
                    <p className="text-xs font-semibold text-slate-400">
                      #{shortId(a.ID)} · {formatDate(a.ALLOC_DATE)} · {a.PEOPLE.length} people · {new Set(a.LINES.map((l) => l.ACCOUNT)).size} accounts
                      {admin && a.CREATED_BY_NAME ? ` · ${a.CREATED_BY_NAME}` : ''}
                    </p>
                    {a.NOTES && <p className="text-xs text-slate-500 truncate mt-0.5" dir="auto">{a.NOTES}</p>}
                  </div>
                </div>
                <span className="font-black text-lg text-slate-900 tabular-nums md:mr-3">AED {formatAmount(a.AMOUNT)}</span>
                <div className="flex items-center gap-1">
                  <button onClick={() => void run(a, 'excel')} disabled={!!busy} className="w-9 h-9 flex items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 disabled:opacity-50" title="Excel">
                    {busy === `excel-${a.ID}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
                  </button>
                  <button onClick={() => void run(a, 'pdf')} disabled={!!busy} className="w-9 h-9 flex items-center justify-center rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-50" title="PDF">
                    {busy === `pdf-${a.ID}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                  </button>
                  {canEdit && (
                    <button onClick={() => onEdit(a)} className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-black hover:bg-slate-100" title="Edit">
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                  {canDelete && (
                    <button onClick={() => setDeleteTarget(a)} className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" title="Delete">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

            </div>
          );
        })}
          </section>
        ))}
        {!rows.length && <NoData title={allocations.length ? 'NO MATCHING ALLOCATIONS' : 'NO SAVED ALLOCATIONS YET'} />}
      </div>

      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl border border-gray-100 bg-gray-50/50">
          <div className="text-xs font-bold text-gray-500">
            Showing <span className="text-black font-black">{(currentPage - 1) * PAGE_SIZE + 1}</span> to{' '}
            <span className="text-black font-black">{Math.min(currentPage * PAGE_SIZE, rows.length)}</span> of <span className="text-black font-black">{rows.length}</span> allocations
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setPage(Math.max(currentPage - 1, 1))} disabled={currentPage === 1} className="px-4 py-2 bg-white border border-gray-100 hover:bg-gray-50 text-xs font-black uppercase tracking-wider rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed text-black shadow-sm">
              Previous
            </button>
            <div className="flex items-center gap-1">
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((n) => n === 1 || n === totalPages || (n >= currentPage - 1 && n <= currentPage + 1))
                .map((n, i, arr) => (
                  <div key={n} className="flex items-center gap-1">
                    {i > 0 && n - arr[i - 1] > 1 && <span className="px-1 text-gray-400 text-xs font-bold">...</span>}
                    <button
                      onClick={() => setPage(n)}
                      className={`w-9 h-9 rounded-xl text-xs font-black transition-all ${currentPage === n ? 'bg-black text-[#D4AF37] shadow-lg shadow-black/10' : 'bg-white hover:bg-gray-50 text-gray-500 border border-gray-100 shadow-sm'}`}
                    >
                      {n}
                    </button>
                  </div>
                ))}
            </div>
            <button onClick={() => setPage(Math.min(currentPage + 1, totalPages))} disabled={currentPage === totalPages} className="px-4 py-2 bg-white border border-gray-100 hover:bg-gray-50 text-xs font-black uppercase tracking-wider rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed text-black shadow-sm">
              Next
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete "${deleteTarget?.TITLE || ''}"?`}
        message={deleteTarget ? <>AED {formatAmount(deleteTarget.AMOUNT)} · {formatDate(deleteTarget.ALLOC_DATE)}<br />This can&apos;t be undone.</> : null}
        busy={busy === `del-${deleteTarget?.ID}`}
        onConfirm={() => void remove()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
