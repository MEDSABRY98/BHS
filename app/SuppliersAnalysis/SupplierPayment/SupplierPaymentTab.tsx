'use client';

// Supplier Payment (cheque or bank transfer): fill the form, download the PDF and save it to the archive.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Banknote, CalendarDays, FilePlus2, Landmark, Loader2, RotateCcw } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '@/app/Forms/Shared/FormShell';
import { formatAmount, round2, uaeToday } from '@/app/Forms/Shared/FormsUtils';
import { CURRENCIES, amountWordsIn } from '@/app/Forms/Shared/FormsCurrency';
import type { FormTabId, FormEditorContext, FormRecord } from '@/app/Forms/Shared/FormsArchiveTypes';
import { PAYMENT_METHODS, SUPPLIER_PAYMENT_FORM_ID, type PaymentMethod, type SupplierPayment } from './SupplierPaymentTypes';
import { checkPaymentDuplicate, getSupplierOpenValue, listPaymentSuppliers, type PaymentSupplier } from './Service/SupplierPaymentService';
import NiceSelect from '@/app/Reports/Scheduled/Components/NiceSelect';
import { DEFAULT_BODY } from '@/app/CreditNotes/Utils/CreditNoteTypes';
import { listCreditNotes, saveCreditNote } from '@/app/CreditNotes/Service/CreditNoteService';

export default function SupplierPaymentTab({ tab, onTab }: { tab?: FormTabId; onTab?: (tab: FormTabId) => void }) {
  return (
    <FormShell<SupplierPayment>
      embedded
      embeddedTab={tab}
      onEmbeddedTabChange={onTab}
      formId={SUPPLIER_PAYMENT_FORM_ID}
      title="Supplier Payment"
      icon={Banknote}
      maxWidth="max-w-[1280px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <SupplierPaymentForm ctx={ctx} />}
      archiveGroupBy={(r) => {
        const p = String(r.DATA?.PERIOD_FROM || '');
        return /^\d{4}-\d{2}/.test(p) ? { key: p.slice(0, 7), label: `${MONTHS[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}` } : null;
      }}
      archiveRowActions={(r) => <CreditNoteButton record={r} />}
      onDownload={async (r) => {
        const { generateSupplierPaymentPdf } = await import('./SupplierPaymentPdf');
        await generateSupplierPaymentPdf(r.DATA);
      }}
    />
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** English description of the credit note: "Supplier Payment # <supplier> - <Month> <Year>" */
const creditNoteDescription = (d: SupplierPayment) => {
  const p = String(d.PERIOD_FROM || '');
  return `Supplier Payment # ${d.SUPPLIER_NAME} - ${MONTHS[Number(p.slice(5, 7)) - 1] || ''} ${p.slice(0, 4)}`.replace(/\s+/g, ' ').trim();
};

/** Archive row button: creates the Credit Note for this payment, saves it in Credit Notes and downloads its PDF */
function CreditNoteButton({ record }: { record: FormRecord<SupplierPayment> }) {
  const [busy, setBusy] = useState(false);
  const d = record.DATA;
  const run = async () => {
    const description = creditNoteDescription(d);
    if (!(Number(d.AMOUNT) > 0)) return toast.error('This payment has no amount');
    setBusy(true);
    try {
      // best effort: warn if a credit note with this description already exists
      try {
        const existing = await listCreditNotes();
        const dup = existing.find((n) => n.LINES.some((l) => l.description === description));
        if (dup && !window.confirm(`${dup.ID} already exists for "${description}". Create another credit note?`)) return;
      } catch {
        // no access to the list: continue
      }
      const saved = await saveCreditNote({
        NOTE_DATE: uaeToday(),
        BODY_TEXT: DEFAULT_BODY,
        LINES: [{ description, amount: Number(d.AMOUNT) }],
        CURRENCY: d.CURRENCY || 'AED',
      });
      toast.success(`Credit note ${saved.ID} created`);
      const { generateCreditNotePdf } = await import('@/app/CreditNotes/Utils/CreditNotePdf');
      await generateCreditNotePdf(saved);
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the credit note');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={() => void run()} disabled={busy} className="w-9 h-9 flex items-center justify-center rounded-lg text-[#C4A052] hover:bg-amber-50 disabled:opacity-50" title="Create Credit Note (saves it and downloads the PDF)">
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FilePlus2 className="w-4 h-4" />}
    </button>
  );
}

/** the proposed cheque due date falls on this day of the month that follows the end of the payment term */
const DUE_DAY_OF_MONTH = 10;

const parseAmount = (v: string) => round2(Number(String(v).replace(/,/g, '')) || 0);

/** Live thousands separators while typing: "5305.5" → "5,305.5" (max 2 decimals). */
function formatTyping(raw: string): string {
  let v = raw.replace(/[^\d.]/g, '');
  const dot = v.indexOf('.');
  if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  const [int, dec] = v.split('.');
  const intFmt = (int.replace(/^0+(?=\d)/, '') || (dec !== undefined ? '0' : '')).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dec !== undefined ? `${intFmt}.${dec}` : intFmt;
}

const field =
  'w-full rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 placeholder:text-slate-300 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052] transition-all';
const labelCls = 'block text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-2';

function SupplierPaymentForm({ ctx }: { ctx: FormEditorContext<SupplierPayment> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA; // a saved form opened for edit
  const [date, setDate] = useState(init?.DATE || uaeToday());
  const [supplier, setSupplier] = useState(init?.SUPPLIER_NAME || '');
  const [suppliers, setSuppliers] = useState<PaymentSupplier[] | null>(null);
  const [month, setMonth] = useState(init?.PERIOD_FROM ? init.PERIOD_FROM.slice(5, 7) : '');
  const [year, setYear] = useState(init?.PERIOD_FROM ? init.PERIOD_FROM.slice(0, 4) : '');
  const [currency, setCurrency] = useState(init?.CURRENCY || 'AED');
  const [amount, setAmount] = useState(init?.AMOUNT ? formatAmount(init.AMOUNT) : '');
  const [paymentTerm, setPaymentTerm] = useState(init?.PAYMENT_TERM || '');
  const [method, setMethod] = useState<PaymentMethod>(init?.METHOD || 'cheque');
  const [dueDate, setDueDate] = useState(init?.DUE_DATE || '');
  const [notes, setNotes] = useState(init?.NOTES || '');
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [openValue, setOpenValue] = useState<number | null>(null); // from Suppliers Analysis (open value)
  const [openLoading, setOpenLoading] = useState(false);
  const [dupMsg, setDupMsg] = useState('');
  const [dueTouched, setDueTouched] = useState(!!init?.DUE_DATE); // true once the user picks the date himself (or a saved one is opened)

  // suppliers dropdown (Data Base → Suppliers)
  useEffect(() => {
    listPaymentSuppliers()
      .then(setSuppliers)
      .catch((e: any) => {
        setSuppliers([]);
        toast.error(e?.message || 'Could not load the suppliers');
      });
  }, []);

  /** picking a supplier fills its payment term (can still be changed) */
  const pickSupplier = (name: string) => {
    setSupplier(name);
    clearErr('supplier');
    const s = suppliers?.find((x) => x.name === name);
    setPaymentTerm(s && s.paymentTerm > 0 ? `${s.paymentTerm} days` : '');
  };

  const supplierId = suppliers?.find((x) => x.name === supplier)?.id || init?.SUPPLIER_ID || '';
  const periodFrom = month && /^(19|20)\d{2}$/.test(year) ? `${year}-${month}-01` : '';

  // cheque due date = the 10th of the month after (end of the payment month + payment term days) (until the user picks his own date)
  useEffect(() => {
    if (dueTouched || !periodFrom) return;
    const days = parseInt(String(paymentTerm).replace(/[^\d]/g, ''), 10);
    if (!Number.isFinite(days)) return;
    const d = new Date(Date.UTC(Number(year), Number(month), 0)); // last day of the month
    d.setUTCDate(d.getUTCDate() + days); // end of the payment term
    setDueDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, DUE_DAY_OF_MONTH)).toISOString().slice(0, 10)); // the 10th of the following month
    clearErr('dueDate');
  }, [periodFrom, paymentTerm, dueTouched]);

  // amount due = the supplier's open value in Suppliers Analysis for the chosen month (still editable)
  useEffect(() => {
    setOpenValue(null);
    if (!supplierId || !periodFrom) return;
    let live = true;
    setOpenLoading(true);
    getSupplierOpenValue(supplierId, periodFrom)
      .then((v) => {
        if (!live) return;
        setOpenValue(v);
        if (!ctx.editing) {
          setAmount(v > 0 ? formatAmount(v) : '');
          if (v > 0) clearErr('amount');
        }
      })
      .catch((e: any) => live && toast.error(e?.message || 'Could not load the open value'))
      .finally(() => live && setOpenLoading(false));
    return () => {
      live = false;
    };
  }, [supplierId, periodFrom]);

  // one form per supplier per month: warn as soon as supplier + month are chosen (the save re-checks on the server)
  useEffect(() => {
    setDupMsg('');
    if (!supplier || !periodFrom) return;
    let live = true;
    checkPaymentDuplicate(supplierId, supplier, periodFrom, ctx.editing?.ID)
      .then((r) => live && setDupMsg(r.exists ? r.message || 'A form already exists for this supplier and month.' : ''))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [supplier, supplierId, periodFrom, ctx.editing?.ID]);

  const value = parseAmount(amount);
  const isCheque = method === 'cheque';
  const clearErr = (k: string) => setErrors((p) => ({ ...p, [k]: false }));
  const err = (k: string) => (errors[k] ? '!border-red-400 !bg-red-50/40' : '');

  const reset = () => {
    setDate(uaeToday());
    setSupplier('');
    setMonth('');
    setYear('');
    setAmount('');
    setCurrency('AED');
    setPaymentTerm('');
    setMethod('cheque');
    setDueDate('');
    setDueTouched(false);
    setNotes('');
    setErrors({});
    setOpenValue(null);
    setDupMsg('');
  };

  /** the filled form, or null (fields highlighted) */
  const read = (): SupplierPayment | null => {
    const errs: Record<string, boolean> = {};
    if (!date) errs.date = true;
    if (!supplier.trim()) errs.supplier = true;
    if (!month) errs.month = true;
    if (!/^(19|20)\d{2}$/.test(year)) errs.year = true;
    if (!(value > 0)) errs.amount = true;
    if (isCheque && !dueDate) errs.dueDate = true;
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error('Fill the highlighted fields');
      return null;
    }
    if (dupMsg) {
      toast.error(dupMsg);
      return null;
    }
    return {
      DATE: date,
      SUPPLIER_NAME: supplier.trim(),
      SUPPLIER_ID: supplierId || undefined,
      PERIOD_FROM: `${year}-${month}-01`,
      PERIOD_TO: `${year}-${month}-${String(new Date(Number(year), Number(month), 0).getDate()).padStart(2, '0')}`,
      AMOUNT: value,
      CURRENCY: currency,
      PAYMENT_TERM: paymentTerm.trim(),
      METHOD: method,
      DUE_DATE: isCheque ? dueDate : null,
      NOTES: notes.trim(),
    };
  };

  // Save (shell header button)
  useEffect(() => {
    ctx.registerSave(() => {
      const f = read();
      return (
        f && {
          TITLE: `${f.SUPPLIER_NAME} · ${MONTHS[Number(month) - 1]} ${year}`,
          DOC_DATE: f.DATE,
          AMOUNT: f.AMOUNT,
          DATA: f,
          afterSave: async () => {
            const { generateSupplierPaymentPdf } = await import('./SupplierPaymentPdf');
            await generateSupplierPaymentPdf(f);
          },
        }
      );
    });
  });

  return (
    <div className="space-y-4">
      {actionsEl &&
        createPortal(
          <>
            <button
              type="button"
              onClick={reset}
              className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 flex items-center justify-center disabled:opacity-40"
              title="Clear"
              aria-label="Clear"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </>,
          actionsEl,
        )}

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="h-1.5 bg-[#182E56]" />
        <div className="h-[2px] bg-[#C4A052]" />

        <div className="p-5 sm:p-7 space-y-6">
          {/* Date / Payment method / Currency */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className={`rounded-2xl bg-[#F5F7FB] border border-slate-100 px-4 py-3 block cursor-pointer focus-within:border-[#C4A052] focus-within:ring-4 focus-within:ring-[#C4A052]/15 transition-all ${err('date')}`}>
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 flex items-center gap-1.5">
                <CalendarDays className="w-3 h-3" /> Date
              </span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full bg-transparent text-base font-black text-slate-900 focus:outline-none" />
            </label>
            <div className="rounded-2xl bg-[#F5F7FB] border border-slate-100 px-4 py-3">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Payment Method</p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {PAYMENT_METHODS.map((m) => {
                  const sel = method === m.id;
                  const Icon = m.id === 'cheque' ? Banknote : Landmark;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setMethod(m.id);
                        clearErr('dueDate');
                      }}
                      className={`h-8 rounded-lg text-xs font-black inline-flex items-center justify-center gap-1.5 transition-all ${
                        sel ? 'bg-[#182E56] text-[#C4A052]' : 'bg-white text-slate-500 border border-slate-200 hover:text-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="rounded-2xl bg-[#F5F7FB] border border-slate-100 px-4 py-3">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Currency</p>
              <div className="mt-1.5">
                <NiceSelect value={currency} onChange={setCurrency} options={CURRENCIES.map((c) => ({ value: c.code, label: c.name, hint: c.code }))} />
              </div>
            </div>
          </div>

          {/* Supplier · Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className={labelCls}>Supplier Name *</label>
              <div className={errors.supplier ? 'rounded-xl ring-2 ring-red-300' : ''}>
                <NiceSelect
                  value={supplier}
                  onChange={pickSupplier}
                  disabled={!suppliers}
                  searchPlaceholder="Search supplier..."
                  options={[
                    ...(!suppliers ? [{ value: '', label: 'Loading suppliers...' }] : !supplier ? [{ value: '', label: 'Choose a supplier' }] : []),
                    ...(suppliers || []).map((s) => ({ value: s.name, label: s.name, hint: s.paymentTerm ? `${s.paymentTerm} days` : undefined })),
                  ]}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Amount ({currency}) *</label>
              <input
                value={amount}
                onChange={(e) => {
                  setAmount(formatTyping(e.target.value));
                  clearErr('amount');
                }}
                onBlur={() => amount && setAmount(value ? formatAmount(value) : '')}
                inputMode="decimal"
                placeholder="0.00"
                className={`${field} h-12 px-4 text-center text-lg font-black ${err('amount')}`}
              />
            </div>
          </div>
          {value > 0 && <p className="-mt-3 text-xs font-semibold italic text-slate-400">{amountWordsIn(value, currency)}</p>}
          {supplier && (
            <p className="-mt-3 text-xs font-semibold text-slate-500">
              {openLoading
                ? 'Loading open value from Suppliers Analysis...'
                : openValue === null
                  ? null
                  : openValue > 0
                    ? `Open value in Suppliers Analysis for ${MONTHS[Number(month) - 1]} ${year}: ${formatAmount(openValue)} AED`
                    : 'No open value in Suppliers Analysis for this supplier in the chosen month.'}
              {openValue !== null && openValue > 0 && value !== openValue && (
                <button type="button" onClick={() => setAmount(formatAmount(openValue))} className="ml-2 font-black text-[#C4A052] hover:underline">
                  Use it
                </button>
              )}
            </p>
          )}
          {dupMsg && <p className="-mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-600">{dupMsg}</p>}

          {/* Period · Payment term · Due date */}
          <div className={`grid grid-cols-1 gap-4 ${isCheque ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
            <div className="sm:col-span-2">
              <label className={labelCls}>Period (Month &amp; Year) *</label>
              <div className="grid grid-cols-2 gap-2">
                <div className={errors.month ? 'rounded-xl ring-2 ring-red-300' : ''}>
                  <NiceSelect
                    value={month}
                    onChange={(v) => {
                      setMonth(v);
                      clearErr('month');
                    }}
                    options={[{ value: '', label: 'Month' }, ...MONTHS.map((m, i) => ({ value: String(i + 1).padStart(2, '0'), label: m }))]}
                    searchPlaceholder="Search month..."
                  />
                </div>
                <input
                  value={year}
                  onChange={(e) => {
                    setYear(e.target.value.replace(/\D/g, '').slice(0, 4));
                    clearErr('year');
                  }}
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="Year (e.g. 2026)"
                  className={`${field} h-11 px-3 font-bold ${err('year')}`}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Payment Term</label>
              <input
                value={paymentTerm}
                onChange={(e) => setPaymentTerm(e.target.value)}
                dir="auto"
                maxLength={60}
                placeholder="e.g. 60 days"
                className={`${field} h-12 px-4`}
              />
            </div>
            {isCheque && (
              <div>
                <label className={labelCls}>Cheque Due Date *</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    setDueTouched(true);
                    setDueDate(e.target.value);
                    clearErr('dueDate');
                  }}
                  className={`${field} h-12 px-4 ${err('dueDate')}`}
                />
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className={labelCls}>Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              dir="auto"
              maxLength={2000}
              placeholder="Optional — invoices covered, bank details, remarks…"
              className={`${field} px-4 py-3 leading-relaxed resize-y`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
