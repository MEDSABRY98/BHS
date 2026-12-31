'use client';

// The saved forms of one form: search, date range, download, edit (admin), delete (admin).

import { Fragment, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, FileSpreadsheet, Loader2, Pencil, Search, Trash2, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import NoData from '@/app/Components/DataState/NoDataTab';
import ConfirmDialog from '@/app/Components/Dialog/ConfirmDialog';
import { deleteFormRecord } from './FormsArchiveService';
import { formatAmount, formatDate } from './FormsUtils';
import type { FormRecord } from './FormsArchiveTypes';

interface FormArchiveListProps {
  formId: string;
  records: FormRecord[];
  admin: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onEdit: (r: FormRecord) => void;
  onDeleted: (id: string) => void;
  onDownload?: (r: FormRecord) => Promise<void>;
  downloadLabel?: string;
  onDownloadExcel?: (r: FormRecord) => Promise<void>;
  /** show the Title column (default true) */
  showTitle?: boolean;
  /** group the rows (newest group first): returns the group's sort key and heading */
  groupBy?: (r: FormRecord) => { key: string; label: string; noun?: string; hideSum?: boolean; asc?: boolean } | null;
  /** extra buttons in the Actions column of each row */
  renderRowActions?: (r: FormRecord) => React.ReactNode;
  /** a total row under the Amount column (the rows shown) */
  showTotal?: boolean;
  /** given = the rows can be ticked; these buttons appear in the header while something is ticked */
  renderSelectionActions?: (selected: FormRecord[]) => React.ReactNode;
  /** header slot next to the page title, for the selection buttons */
  selectionEl?: HTMLElement | null;
}

const savedAt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
};

export default function FormArchiveList({ formId, records, admin, canEdit, canDelete, onEdit, onDeleted, onDownload, downloadLabel = 'Download PDF', onDownloadExcel, showTitle = true, groupBy, renderRowActions, showTotal = false, renderSelectionActions, selectionEl }: FormArchiveListProps) {
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FormRecord | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      const d = r.DOC_DATE || r.CREATED_AT.slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      if (!q) return true;
      return r.REF_NO.toLowerCase().includes(q) || r.TITLE.toLowerCase().includes(q) || (r.CREATED_BY_NAME || '').toLowerCase().includes(q) || (r.AMOUNT !== null && formatAmount(r.AMOUNT).includes(q));
    });
  }, [records, search, dateFrom, dateTo]);
  // rows in display order, with a heading row before each group
  const display = useMemo(() => {
    if (!groupBy) return rows.map((r) => ({ r, head: null as string | null, sum: 0, n: 0, noun: 'payment', hideSum: false }));
    const groups = new Map<string, { label: string; noun: string; hideSum: boolean; rows: FormRecord[] }>();
    let asc = false; // A→Z when the form asks (e.g. by supplier); otherwise the newest key first (e.g. months)
    for (const r of rows) {
      const g = groupBy(r) || { key: '', label: 'No period' };
      if (g.asc) asc = true;
      if (!groups.has(g.key)) groups.set(g.key, { label: g.label, noun: g.noun || 'payment', hideSum: !!g.hideSum, rows: [] });
      groups.get(g.key)!.rows.push(r);
    }
    const out: { r: FormRecord; head: string | null; sum: number; n: number; noun: string; hideSum: boolean }[] = [];
    for (const key of asc ? Array.from(groups.keys()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : Array.from(groups.keys()).sort().reverse()) {
      const g = groups.get(key)!;
      g.rows.forEach((r, i) => out.push({ r, head: i === 0 ? g.label : null, sum: g.rows.reduce((t, x) => t + (Number(x.AMOUNT) || 0), 0), n: g.rows.length, noun: g.noun, hideSum: g.hideSum }));
    }
    return out;
  }, [rows, groupBy]);
  const hasAmount = records.some((r) => r.AMOUNT !== null);
  const selectable = !!renderSelectionActions;
  const cols = 4 + (showTitle ? 1 : 0) + (hasAmount ? 1 : 0) + (admin ? 1 : 0) + (selectable ? 1 : 0);
  // ticked rows stay ticked while searching
  const selected = records.filter((r) => ticked.has(r.ID));
  const allTicked = rows.length > 0 && rows.every((r) => ticked.has(r.ID));
  const sumOf = (list: FormRecord[]) => list.reduce((t, r) => t + (Number(r.AMOUNT) || 0), 0);
  const tick = (ids: string[], on: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  const download = async (r: FormRecord) => {
    if (!onDownload) return;
    setBusy(`dl-${r.ID}`);
    try {
      await onDownload(r);
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the file');
    } finally {
      setBusy(null);
    }
  };

  const downloadExcel = async (r: FormRecord) => {
    if (!onDownloadExcel) return;
    setBusy(`xl-${r.ID}`);
    try {
      await onDownloadExcel(r);
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the Excel file');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(`del-${deleteTarget.ID}`);
    try {
      await deleteFormRecord(formId, deleteTarget.ID);
      onDeleted(deleteTarget.ID);
      toast.success(`${deleteTarget.REF_NO} deleted`);
      setDeleteTarget(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not delete');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      {selectionEl && selected.length > 0 &&
        createPortal(
          <>
            {renderSelectionActions?.(selected)}
            <button type="button" onClick={() => setTicked(new Set())} className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-500 hover:bg-slate-50 flex items-center gap-1.5" title="Clear the selection">
              <X className="w-4 h-4" /> {selected.length} · {formatAmount(sumOf(selected))}
            </button>
          </>,
          selectionEl,
        )}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search number, title, amount…" dir="auto" className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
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

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-black text-[11px] font-black uppercase tracking-[0.15em] text-white text-center border-b-2 border-[#C4A052]">
                {selectable && (
                  <th className="py-4 px-3 w-12">
                    <input type="checkbox" checked={allTicked} onChange={(e) => tick(rows.map((r) => r.ID), e.target.checked)} disabled={!rows.length} className="w-4 h-4 align-middle accent-[#C4A052] cursor-pointer" aria-label="Select all" title="Select all" />
                  </th>
                )}
                <th className="py-4 px-3 w-12">#</th>
                <th className="py-4 px-3">Number</th>
                <th className="py-4 px-3">Date</th>
                {showTitle && <th className="py-4 px-3">Title</th>}
                {hasAmount && <th className="py-4 px-3">Amount (AED)</th>}
                {admin && <th className="py-4 px-3">Saved By</th>}
                <th className="py-4 px-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {display.map(({ r, head, sum, n, noun, hideSum }, i) => (
                <Fragment key={r.ID}>
                {head !== null && (
                  <tr className="bg-[#F5F7FB]">
                    <td colSpan={cols} className="py-2.5 px-4 text-left text-xs font-black uppercase tracking-[0.15em] text-[#182E56] border-y border-slate-200">
                      {head} <span className="ml-2 font-bold normal-case tracking-normal text-slate-400">{n} {noun}{n === 1 ? '' : 's'}{hasAmount && !hideSum ? ` · ${formatAmount(sum)}` : ''}</span>
                    </td>
                  </tr>
                )}
                <tr className={`text-center align-middle ${ticked.has(r.ID) ? 'bg-[#C4A052]/10' : 'hover:bg-slate-50/60'}`}>
                  {selectable && (
                    <td className="py-3 px-3">
                      <input type="checkbox" checked={ticked.has(r.ID)} onChange={(e) => tick([r.ID], e.target.checked)} className="w-4 h-4 align-middle accent-[#C4A052] cursor-pointer" aria-label={`Select ${r.REF_NO}`} />
                    </td>
                  )}
                  <td className="py-3 px-3 text-xs font-bold text-slate-400 tabular-nums">{i + 1}</td>
                  <td className="py-3 px-3 font-black text-slate-900 whitespace-nowrap">{r.REF_NO}</td>
                  <td className="py-3 px-3 tabular-nums whitespace-nowrap">{r.DOC_DATE ? formatDate(r.DOC_DATE) : '-'}</td>
                  {showTitle && <td className="py-3 px-3 text-slate-700 max-w-[380px] truncate" dir="auto" title={r.TITLE}>{r.TITLE || '-'}</td>}
                  {hasAmount && <td className="py-3 px-3 font-bold tabular-nums">{r.AMOUNT !== null ? formatAmount(r.AMOUNT) : '-'}</td>}
                  {admin && (
                    <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                      <span className="font-bold text-slate-700">{r.CREATED_BY_NAME || '-'}</span>
                      <span className="block text-[11px] text-slate-400">{savedAt(r.CREATED_AT)}</span>
                    </td>
                  )}
                  <td className="py-3 px-3">
                    <div className="flex items-center justify-center gap-1">
                      {renderRowActions?.(r)}
                      {onDownload && (
                        <button onClick={() => void download(r)} disabled={!!busy} className="w-9 h-9 flex items-center justify-center rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-50" title={downloadLabel}>
                          {busy === `dl-${r.ID}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                        </button>
                      )}
                      {onDownloadExcel && (
                        <button onClick={() => void downloadExcel(r)} disabled={!!busy} className="w-9 h-9 flex items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 disabled:opacity-50" title="Download Excel (lines)">
                          {busy === `xl-${r.ID}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
                        </button>
                      )}
                      {canEdit && (
                        <button onClick={() => onEdit(r)} className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-black hover:bg-slate-100" title="Edit">
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button onClick={() => setDeleteTarget(r)} className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" title="Delete">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                </Fragment>
              ))}
              {!rows.length && <NoData isTable colSpan={cols} title={records.length ? 'NO MATCHING FORMS' : 'NO SAVED FORMS YET'} />}
            </tbody>
            {showTotal && hasAmount && rows.length > 0 && (
              <tfoot>
                <tr className="bg-[#182E56] text-white text-center">
                  <td colSpan={3 + (showTitle ? 1 : 0) + (selectable ? 1 : 0)} className="py-3 px-3 text-[10px] font-black uppercase tracking-[0.18em] text-[#C4A052]">Total · {rows.length}</td>
                  <td className="py-3 px-3 font-black tabular-nums whitespace-nowrap">{formatAmount(sumOf(rows))}</td>
                  <td colSpan={1 + (admin ? 1 : 0)} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete ${deleteTarget?.REF_NO || ''}?`}
        message={deleteTarget ? <>{deleteTarget.TITLE}<br />This can&apos;t be undone.</> : null}
        busy={busy === `del-${deleteTarget?.ID}`}
        onConfirm={() => void remove()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
