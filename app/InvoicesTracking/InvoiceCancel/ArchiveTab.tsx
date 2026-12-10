'use client';

// Invoice Cancel → Archive: every cancellation form that was saved (web_INVOICE_CANCELLATIONS), newest first.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, FileX2, Loader2, Pencil, Search, Trash2 } from 'lucide-react';
import { useInvoicesTrackingData } from '../Context/InvoicesTrackingDataContext';
import { deleteInvoiceCancellation, listInvoiceCancellations, type CancelArchiveRow } from '../Service/invoice_cancel_service';
import { usePermissions } from '../Hooks/usePermissions';
import { ConfirmModal } from '../Components/ConfirmModal';
import EditCancelModal, { type EditableCancelForm } from './EditCancelModal';
import { generateCancelInvoicePDF } from '@/app/InvoicesTracking/Pdf/CancelInvoicePdf';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import TabLoader from '@/app/Components/Loading/TabLoader';
import { toast } from '@/app/Components/Notification';

interface CancelForm {
  formId: string;
  createdAt: string;
  createdById: string;
  reason: string;
  notes: string;
  lines: { id: string; invoiceId: string; customerId: string; customerName: string; amount: number }[];
  total: number;
}

const PAGE_SIZE = 20;
const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export default function InvoiceCancelArchiveTab() {
  const { customers, users } = useInvoicesTrackingData();
  const [rows, setRows] = useState<CancelArchiveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const { canEdit, canDelete } = usePermissions();
  const [busyId, setBusyId] = useState('');
  const [editing, setEditing] = useState<EditableCancelForm | null>(null);
  const [deleting, setDeleting] = useState<CancelForm | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await listInvoiceCancellations();
    if (res.ok) setRows(res.rows);
    else setError(res.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const customerName = useCallback(
    (id: string | null) => {
      const key = String(id ?? '').trim().toUpperCase();
      if (!key) return '-';
      const c = customers.find((x) => String(x['CUSTOMER ID'] ?? '').trim().toUpperCase() === key);
      return c?.['CUSTOMER NAME'] || c?.['CUSTOMER SUB NAME'] || String(id);
    },
    [customers],
  );
  const userName = useCallback(
    (id: string) => users.find((u) => String(u.ID) === String(id))?.NAME || id || '-',
    [users],
  );

  const forms = useMemo<CancelForm[]>(() => {
    const map = new Map<string, CancelForm>();
    for (const r of rows) {
      let f = map.get(r.FORM_ID);
      if (!f) {
        f = { formId: r.FORM_ID, createdAt: r.CREATED_AT, createdById: r.CREATED_BY_ID || '', reason: r.REASON || '', notes: r.NOTES || '', lines: [], total: 0 };
        map.set(r.FORM_ID, f);
      }
      f.lines.push({ id: r.ID, invoiceId: r.INVOICE_ID, customerId: r.CUSTOMER_ID || '', customerName: customerName(r.CUSTOMER_ID), amount: r.AMOUNT });
      f.total += r.AMOUNT;
    }
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [rows, customerName]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return forms;
    return forms.filter(
      (f) =>
        f.formId.toLowerCase().includes(q) ||
        f.reason.toLowerCase().includes(q) ||
        f.notes.toLowerCase().includes(q) ||
        userName(f.createdById).toLowerCase().includes(q) ||
        f.lines.some((l) => l.invoiceId.toLowerCase().includes(q) || l.customerName.toLowerCase().includes(q)),
    );
  }, [forms, search, userName]);

  useEffect(() => setPage(1), [search]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const view = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const confirmDelete = async () => {
    if (!deleting) return;
    setIsDeleting(true);
    const res = await deleteInvoiceCancellation(deleting.formId);
    setIsDeleting(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`${deleting.formId} deleted.`);
    setDeleting(null);
    void load();
  };

  const downloadPdf = async (f: CancelForm) => {
    setBusyId(f.formId);
    try {
      await generateCancelInvoicePDF({
        formId: f.formId,
        invoices: f.lines.map((l) => ({ invoiceId: l.invoiceId, customerName: l.customerName, amount: l.amount })),
        cancelDate: f.createdAt,
        notes: f.notes || undefined,
        reason: f.reason || undefined,
        printedBy: userName(f.createdById) || undefined,
        action: 'download',
      });
    } catch (err) {
      console.error('Archive PDF failed:', err);
      toast.error('Failed to generate the PDF.');
    } finally {
      setBusyId('');
    }
  };

  if (loading && rows.length === 0 && !error) return <TabLoader className="min-h-[400px]" />;

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h1 className="text-4xl font-normal text-black tracking-tighter flex items-center gap-3">
          <FileX2 className="w-9 h-9 text-red-500" />
          Cancellation Archive
        </h1>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-3 bg-white h-11 px-4 rounded-xl border border-slate-200 shadow-sm w-full md:w-96 focus-within:border-[#D4AF37] focus-within:ring-4 focus-within:ring-[#D4AF37]/10 transition-all">
            <Search className="w-5 h-5 text-gray-400 shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search form no., invoice, customer..."
              className="flex-1 min-w-0 bg-transparent outline-none text-sm font-medium text-slate-900 placeholder:text-slate-300"
            />
          </div>
        </div>
      </div>

      {error ? (
        <TabFetchError message={error} onRetry={() => void load()} isRetrying={loading} className="min-h-[40vh]" />
      ) : filtered.length === 0 ? (
        <NoData title={forms.length === 0 ? 'NO CANCELLATION FORMS FOUND' : 'NO FORMS MATCH THE SEARCH'} />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_1px_3px_rgba(15,23,42,0.05)] overflow-hidden">
          <table className="w-full text-sm text-center">
            <thead>
              <tr className="bg-slate-900 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#D4AF37] ">
                <th className="px-5 py-3.5 text-center">Form No.</th>
                <th className="px-5 py-3.5 text-center">Date</th>
                <th className="px-5 py-3.5 text-center">Created By</th>
                <th className="px-5 py-3.5 text-center">Invoices</th>
                <th className="px-5 py-3.5 text-center">Total (AED)</th>
                <th className="px-5 py-3.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {view.map((f) => (
                <tr key={f.formId} className="hover:bg-slate-50/60 transition-colors">
                  <td className="px-5 py-3.5">
                    <span className="inline-block px-2 py-1 rounded-md bg-slate-100 text-slate-800 font-mono text-xs font-semibold">{f.formId}</span>
                  </td>
                  <td className="px-5 py-3.5 text-slate-500 whitespace-nowrap">{fmtDate(f.createdAt)}</td>
                  <td className="px-5 py-3.5 text-slate-700 font-medium">{userName(f.createdById)}</td>
                  <td className="px-5 py-3.5 text-center">
                    <span className="inline-flex min-w-[28px] justify-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold tabular-nums">{f.lines.length}</span>
                  </td>
                  <td className="px-5 py-3.5 text-center font-semibold text-red-600 tabular-nums">{money(f.total)}</td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => void downloadPdf(f)}
                        disabled={busyId === f.formId}
                        className="w-8 h-8 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors flex items-center justify-center disabled:opacity-50"
                        title="Download PDF"
                      >
                        {busyId === f.formId ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setEditing({ formId: f.formId, reason: f.reason, notes: f.notes, lines: f.lines })}
                          className="w-8 h-8 rounded-lg text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition-colors flex items-center justify-center"
                          title="Edit"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleting(f)}
                          className="w-8 h-8 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors flex items-center justify-center"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {pages > 1 && (
            <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100">
              <span className="text-xs text-slate-400">{filtered.length} forms · page {page} of {pages}</span>
              <div className="flex gap-2">
                <button type="button" disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="w-9 h-9 border border-slate-200 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-50 disabled:opacity-30"><ChevronLeft className="w-5 h-5" /></button>
                <button type="button" disabled={page === pages} onClick={() => setPage((p) => p + 1)} className="w-9 h-9 border border-slate-200 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-50 disabled:opacity-30"><ChevronRight className="w-5 h-5" /></button>
              </div>
            </div>
          )}
        </div>
      )}

      {editing && (
        <EditCancelModal
          form={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
      <ConfirmModal
        isOpen={!!deleting}
        isLoading={isDeleting}
        title="Delete form?"
        message={deleting ? `${deleting.formId} and its ${deleting.lines.length} invoice(s) will be removed from the archive. This can't be undone.` : ''}
        confirmLabel="Yes, Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
