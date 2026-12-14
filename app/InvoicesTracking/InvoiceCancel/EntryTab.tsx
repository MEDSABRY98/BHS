// Invoice Cancel → Entry: build the cancellation form (invoices, each with its own reason, + notes), save it and download the PDF.

'use client';

import { Fragment, useState, useEffect, useRef, useCallback } from 'react';
import { useInvoicesTrackingData } from '../Context/InvoicesTrackingDataContext';
import {
  FileX2,
  Plus,
  Download,
  Loader2,
  XCircle,
  Pencil,
  Check,
  X,
  Search,
  StickyNote,
} from 'lucide-react';
import SearchSelect from '../Components/DropDownList';
import TabLoader from '@/app/Components/Loading/TabLoader';
import { toast } from '@/app/Components/Notification';
import {
  generateCancelInvoicePDF,
  pickCancelSignatures,
  CancelInvoicePdfRow,
} from '@/app/InvoicesTracking/Pdf/CancelInvoicePdf';
import { saveInvoiceCancellation } from '../Service/invoice_cancel_service';

function getCurrentUserName(): string {
  if (typeof window === 'undefined') return '';
  try {
    const stored = localStorage.getItem('currentUser');
    if (!stored) return '';
    const user = JSON.parse(stored);
    return String(user.NAME || user.name || '').trim();
  } catch {
    return '';
  }
}

interface CancelFormEntry {
  tempId: string;
  invoiceId: string;
  customerId: string;
  customerName: string;
  amount: number;
  reason: string;
  orderDate?: string;
}

interface OrderSuggestion {
  ORDER_ID: string;
  INVOICE_ID: string;
  AMOUNT: string | number;
  ORDER_DATE?: string;
  CREATED_AT?: string;
  CUSTOMER_ID?: string;
  bhs_CUSTOMERS?: { 'CUSTOMER NAME'?: string };
}

export default function InvoiceCancelEntryTab() {
  const { customers, orders, loading: isLoading } = useInvoicesTrackingData();
  const [entries, setEntries] = useState<CancelFormEntry[]>([]);
  const [notes, setNotes] = useState('');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const [formCustomerId, setFormCustomerId] = useState('');
  const [formInvoiceId, setFormInvoiceId] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formReason, setFormReason] = useState(''); // kept after adding, so the same reason can be used for the next invoice

  const [invoiceSuggestions, setInvoiceSuggestions] = useState<OrderSuggestion[]>([]);
  const [isSearchingInvoices, setIsSearchingInvoices] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  // the form saved last (same invoices + notes = same form, printing then downloading saves it once)
  const savedRef = useRef<{ key: string; formId: string } | null>(null);
  const invoiceSearchRef = useRef<HTMLDivElement>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (invoiceSearchRef.current && !invoiceSearchRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const customerOptions = customers.map((c) => ({
    id: c['CUSTOMER ID'],
    label: c['CUSTOMER NAME'] || c['CUSTOMER SUB NAME'] || '-',
  }));

  const getCustomerName = (customerId: string) => {
    const match = customers.find((c) => c['CUSTOMER ID'] === customerId);
    return match?.['CUSTOMER NAME'] || match?.['CUSTOMER SUB NAME'] || '';
  };

  const searchInvoices = useCallback(
    (query: string, customerId: string) => {
      const trimmed = query.trim().toLowerCase();
      if (trimmed.length < 2) {
        setInvoiceSuggestions([]);
        return;
      }

      setIsSearchingInvoices(true);
      try {
        const matches = orders
          .filter((order: any) => {
            const invoiceId = String(order.INVOICE_ID || '').toLowerCase();
            if (!invoiceId.includes(trimmed)) return false;
            if (customerId && String(order.CUSTOMER_ID || '') !== customerId) return false;
            return true;
          })
          .sort((a: any, b: any) =>
            String(b.ORDER_DATE || b.CREATED_AT || '').localeCompare(
              String(a.ORDER_DATE || a.CREATED_AT || ''),
            ),
          )
          .slice(0, 15)
          .map((order: any) => ({
            ORDER_ID: order.ORDER_ID,
            INVOICE_ID: order.INVOICE_ID,
            AMOUNT: order.AMOUNT,
            ORDER_DATE: order.ORDER_DATE,
            CREATED_AT: order.CREATED_AT,
            CUSTOMER_ID: order.CUSTOMER_ID,
            bhs_CUSTOMERS: order.bhs_CUSTOMERS,
          }));

        setInvoiceSuggestions(matches);
        setShowSuggestions(true);
      } catch (err) {
        console.error('Invoice search failed:', err);
        setInvoiceSuggestions([]);
      } finally {
        setIsSearchingInvoices(false);
      }
    },
    [orders],
  );

  const handleInvoiceInputChange = (value: string) => {
    setFormInvoiceId(value);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      searchInvoices(value, formCustomerId);
    }, 300);
  };

  const applySuggestion = (order: OrderSuggestion) => {
    setFormInvoiceId(order.INVOICE_ID || '');
    setFormAmount(String(parseFloat(String(order.AMOUNT)) || ''));
    if (order.CUSTOMER_ID) {
      setFormCustomerId(order.CUSTOMER_ID);
    }
    setShowSuggestions(false);
    setInvoiceSuggestions([]);
  };

  const resetForm = () => {
    setFormCustomerId('');
    setFormInvoiceId('');
    setFormAmount('');
    setInvoiceSuggestions([]);
    setShowSuggestions(false);
  };

  const addEntry = () => {
    const invoiceId = formInvoiceId.trim();
    const customerName = getCustomerName(formCustomerId);
    const amount = parseFloat(formAmount);
    const reason = formReason.replace(/\s+/g, ' ').trim();

    if (!customerName) {
      toast.error('Please select a customer.');
      return;
    }
    if (!invoiceId) {
      toast.error('Please enter an invoice number.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Please enter a valid amount.');
      return;
    }
    if (!reason) {
      toast.error('Please write the reason for cancelling this invoice.');
      return;
    }
    if (entries.some((e) => e.invoiceId.toLowerCase() === invoiceId.toLowerCase())) {
      toast.error('This invoice is already in the list.');
      return;
    }

    setEntries((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        invoiceId,
        customerId: formCustomerId,
        customerName,
        amount,
        reason,
      },
    ]);
    resetForm();
  };

  // edit a row in its place
  const [editingId, setEditingId] = useState('');
  const [draft, setDraft] = useState({ invoiceId: '', amount: '', reason: '' });

  const startEdit = (entry: CancelFormEntry) => {
    setEditingId(entry.tempId);
    setDraft({ invoiceId: entry.invoiceId, amount: String(entry.amount), reason: entry.reason });
  };

  const saveEdit = () => {
    const invoiceId = draft.invoiceId.trim();
    const amount = parseFloat(draft.amount);
    const reason = draft.reason.replace(/\s+/g, ' ').trim();
    if (!invoiceId) {
      toast.error('Please enter an invoice number.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Please enter a valid amount.');
      return;
    }
    if (!reason) {
      toast.error('Please write the reason for cancelling this invoice.');
      return;
    }
    if (entries.some((e) => e.tempId !== editingId && e.invoiceId.toLowerCase() === invoiceId.toLowerCase())) {
      toast.error('This invoice is already in the list.');
      return;
    }
    setEntries((prev) => prev.map((e) => (e.tempId === editingId ? { ...e, invoiceId, amount, reason } : e)));
    setEditingId('');
  };

  const removeEntry = (tempId: string) => {
    if (tempId === editingId) setEditingId('');
    setEntries((prev) => prev.filter((e) => e.tempId !== tempId));
  };

  const buildPdfRows = (): CancelInvoicePdfRow[] =>
    entries.map((e) => ({
      invoiceId: e.invoiceId,
      customerName: e.customerName,
      amount: e.amount,
      orderDate: e.orderDate,
      reason: e.reason,
    }));

  const handleCancelFormPdf = async () => {
    if (editingId) {
      toast.error('Finish editing the row first (save or cancel it).');
      return;
    }
    const rows = buildPdfRows();
    if (rows.length === 0) {
      toast.error('Add at least one invoice to the cancellation form.');
      return;
    }

    // who signs — asked before saving, so cancelling the window saves nothing
    const signers = await pickCancelSignatures(getCurrentUserName());
    if (!signers) return;

    setIsGeneratingPdf(true);
    try {
      // every cancellation form is kept in the database before the PDF is made
      const key = JSON.stringify([entries.map((e) => [e.invoiceId, e.customerId, e.amount, e.reason]), notes.trim()]);
      let formId = savedRef.current?.key === key ? savedRef.current.formId : '';
      if (!formId) {
        const saved = await saveInvoiceCancellation(
          entries.map((e) => ({ invoiceId: e.invoiceId, customerId: e.customerId, customerName: e.customerName, amount: e.amount, reason: e.reason })),
          notes.trim() || undefined,
        );
        if (!saved.ok) {
          toast.error(saved.error);
          return;
        }
        formId = saved.formId;
        savedRef.current = { key, formId };
      }
      await generateCancelInvoicePDF({
        formId,
        invoices: rows,
        cancelDate: new Date().toISOString(),
        notes: notes.trim() || undefined,
        printedBy: getCurrentUserName() || undefined,
        action: 'download',
        signers,
      });
      // saved and downloaded: start a clean form
      setEntries([]);
      setEditingId('');
      setFormReason('');
      setNotes('');
      resetForm();
      savedRef.current = null;
      toast.success(`${formId} saved.`);
    } catch (err) {
      console.error('Error generating cancel form PDF:', err);
      toast.error('Failed to generate cancellation form.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const totalAmount = entries.reduce((sum, e) => sum + e.amount, 0);

  if (isLoading) {
    return <TabLoader className="min-h-[400px]" />;
  }

  return (
    <div className="space-y-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h1 className="text-4xl font-normal text-black tracking-tighter flex items-center gap-3">
          <FileX2 className="w-9 h-9 text-red-500" />
          Cancellation Entry
        </h1>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => handleCancelFormPdf()}
            disabled={isGeneratingPdf || entries.length === 0}
            title="Save & Download PDF"
            className="px-5 h-11 bg-slate-900 text-[#D4AF37] rounded-xl font-semibold text-sm shadow-sm hover:bg-black hover:shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-40 disabled:hover:shadow-sm"
          >
            {isGeneratingPdf ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
            Save &amp; Download
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-6">
        <h2 className="text-sm font-semibold text-slate-900 mb-5">Add invoice</h2>
        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr_0.8fr_auto] gap-4 items-end">
          <div className="min-w-0">
            <SearchSelect
              label="Customer"
              options={customerOptions}
              value={formCustomerId}
              onChange={(val) => {
                setFormCustomerId(val);
                if (formInvoiceId.trim().length >= 2) {
                  searchInvoices(formInvoiceId, val);
                }
              }}
              placeholder="Search customer..."
              isLoading={isLoading}
            />
          </div>

          <div className="min-w-0 relative" ref={invoiceSearchRef}>
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2 mb-2 block">
              Invoice No.
            </label>
            <div className="relative">
              <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={formInvoiceId}
                onChange={(e) => handleInvoiceInputChange(e.target.value)}
                onFocus={() => {
                  if (invoiceSuggestions.length > 0) setShowSuggestions(true);
                }}
                placeholder="Search or type invoice no."
                className="w-full pl-12 pr-6 h-[68px] bg-white border-2 border-gray-50 rounded-[1.5rem] focus:outline-none focus:border-black/10 focus:ring-4 focus:ring-black/5 transition-all text-sm font-black text-black placeholder:text-gray-300 placeholder:font-bold"
              />
              {isSearchingInvoices && (
                <Loader2 className="absolute right-5 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-gray-400" />
              )}
            </div>

            {showSuggestions && invoiceSuggestions.length > 0 && (
              <div className="absolute top-[calc(100%+8px)] left-0 right-0 bg-white border border-gray-100 rounded-[1.5rem] shadow-[0_20px_50px_rgba(0,0,0,0.12)] z-[200] overflow-hidden max-h-[280px] overflow-y-auto">
                {invoiceSuggestions.map((order) => {
                  const name =
                    order.bhs_CUSTOMERS?.['CUSTOMER NAME'] ||
                    getCustomerName(order.CUSTOMER_ID || '') ||
                    'Unknown';
                  return (
                    <button
                      key={order.ORDER_ID}
                      type="button"
                      onClick={() => applySuggestion(order)}
                      className="w-full text-left px-5 py-4 hover:bg-gray-50 border-b border-gray-50 last:border-0 transition-colors"
                    >
                      <div className="font-black text-sm text-black">{order.INVOICE_ID || '-'}</div>
                      <div className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
                        {name} · AED {parseFloat(String(order.AMOUNT)).toLocaleString()}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="min-w-0">
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2 mb-2 block">
              Amount (AED)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={formAmount}
              onChange={(e) => setFormAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-6 h-[68px] bg-amber-50/30 border border-[#D4AF37]/20 rounded-[1.5rem] focus:outline-none focus:ring-4 focus:ring-[#D4AF37]/10 focus:bg-white focus:border-[#D4AF37] transition-all text-sm font-black text-black"
            />
          </div>

          <button
            type="button"
            onClick={addEntry}
            className="w-[68px] h-[68px] bg-[#D4AF37] text-black rounded-2xl font-black shadow-md shadow-[#D4AF37]/25 hover:brightness-95 active:scale-95 transition-all flex items-center justify-center"
            title="Add invoice"
          >
            <Plus className="w-6 h-6" />
          </button>
        </div>
        <div className="mt-4">
          <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2 mb-2 block">
            Reason for cancellation <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={formReason}
            onChange={(e) => setFormReason(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addEntry()}
            dir="auto"
            placeholder="Why is this invoice being cancelled?"
            className="w-full px-6 h-[56px] bg-gray-50/50 border-2 border-gray-50 rounded-[1.5rem] focus:outline-none focus:border-black/10 focus:bg-white transition-all text-sm font-medium text-black placeholder:text-gray-300"
          />
        </div>
      </div>

      {entries.length > 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Invoices to cancel <span className="ml-1.5 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-xs font-semibold">{entries.length}</span>
            </h3>
            <div className="text-sm text-slate-500">
              Total <span className="ml-1 font-semibold text-red-600 tabular-nums">AED {totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-100">
            <table className="w-full text-sm text-center">
              <thead>
                <tr className="bg-slate-900 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#D4AF37]">
                  <th className="px-5 py-3 text-center w-12">#</th>
                  <th className="px-5 py-3 text-center">Invoice No.</th>
                  <th className="px-5 py-3 text-center">Customer</th>
                  <th className="px-5 py-3 text-center">Amount</th>
                  <th className="px-5 py-3 w-24" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((entry, index) => {
                  const isEditing = editingId === entry.tempId;
                  const cellInput = 'w-full max-w-[200px] px-3 py-1.5 bg-white border border-[#D4AF37]/50 rounded-lg text-center text-sm font-semibold text-slate-900 focus:outline-none focus:ring-4 focus:ring-[#D4AF37]/10';
                  return (
                    <Fragment key={entry.tempId}>
                    <tr className={`transition-colors ${isEditing ? 'bg-amber-50/40' : 'hover:bg-slate-50/60'}`}>
                      <td className="px-5 py-3.5 text-slate-400 tabular-nums">{index + 1}</td>
                      <td className="px-5 py-3.5">
                        {isEditing ? (
                          <input
                            autoFocus
                            value={draft.invoiceId}
                            onChange={(e) => setDraft((d) => ({ ...d, invoiceId: e.target.value }))}
                            onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditingId(''); }}
                            className={cellInput}
                          />
                        ) : (
                          <span className="inline-block px-2 py-1 rounded-md bg-slate-100 text-slate-800 font-mono text-xs font-semibold">{entry.invoiceId}</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-slate-700 font-medium">{entry.customerName}</td>
                      <td className="px-5 py-3.5 text-center font-semibold text-slate-900 tabular-nums">
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={draft.amount}
                            onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
                            onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditingId(''); }}
                            className={cellInput}
                          />
                        ) : (
                          <>
                            {entry.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-slate-400 font-normal text-xs">AED</span>
                          </>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {isEditing ? (
                            <>
                              <button type="button" onClick={saveEdit} className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors" title="Save">
                                <Check className="w-4 h-4" />
                              </button>
                              <button type="button" onClick={() => setEditingId('')} className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors" title="Cancel">
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button type="button" onClick={() => startEdit(entry)} className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition-colors" title="Edit">
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button type="button" onClick={() => removeEntry(entry.tempId)} className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors" title="Remove">
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    <tr className={isEditing ? 'bg-amber-50/40' : ''}>
                      <td />
                      <td colSpan={4} className="px-5 pb-3.5 pt-0 text-left" dir="auto">
                        {isEditing ? (
                          <input
                            value={draft.reason}
                            onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))}
                            onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditingId(''); }}
                            dir="auto"
                            placeholder="Reason"
                            className="w-full px-3 py-1.5 bg-white border border-[#D4AF37]/50 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-4 focus:ring-[#D4AF37]/10"
                          />
                        ) : (
                          <span className="text-xs text-slate-500"><span className="font-bold uppercase tracking-wider text-red-500 text-[10px] mr-1.5">Reason</span>{entry.reason}</span>
                        )}
                      </td>
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        null
      )}

      <div className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-6">
        <div className="flex items-center gap-2 mb-4">
          <StickyNote className="w-5 h-5 text-gray-400" />
          <h2 className="text-sm font-semibold text-slate-900">Notes</h2>
        </div>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
          placeholder="Optional notes to appear on the cancellation form..."
          className="w-full px-6 py-4 bg-gray-50/50 border-2 border-gray-50 rounded-[1.5rem] focus:outline-none focus:border-black/10 focus:bg-white transition-all text-sm font-medium text-black placeholder:text-gray-300 resize-y min-h-[100px]"
        />
      </div>
    </div>
  );
}
