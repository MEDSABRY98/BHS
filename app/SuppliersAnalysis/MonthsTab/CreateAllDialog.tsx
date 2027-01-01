'use client';

// Months → one supplier: creates the Supplier Clearance, the Supplier Payment and the Credit Note in one go.
// The same records as the three separate forms (same archives and numbering); the PDFs download after saving.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, FilePlus2, Loader2, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { getFormAccess, saveFormRecord } from '@/app/Forms/Shared/FormsArchiveService';
import { formatAmount, formatDate, uaeToday } from '@/app/Forms/Shared/FormsUtils';
import { DEFAULT_BODY, type CreditNote } from '@/app/CreditNotes/Utils/CreditNoteTypes';
import { listCreditNotes, saveCreditNote } from '@/app/CreditNotes/Service/CreditNoteService';
import {
  ANSWERS,
  CHECKPOINTS,
  DECISIONS,
  SUPPLIER_CLEARANCE_FORM_ID,
  type ClearanceAnswer,
  type ClearanceDecision,
  type SupplierClearance,
} from '../SupplierClearance/SupplierClearanceTypes';
import {
  PAYMENT_METHODS,
  SUPPLIER_PAYMENT_FORM_ID,
  chequeDueDate,
  creditNoteDescription,
  type PaymentMethod,
  type SupplierPayment,
} from '../SupplierPayment/SupplierPaymentTypes';
import { checkPaymentDuplicate, listPaymentSuppliers, type PaymentSupplier } from '../SupplierPayment/Service/SupplierPaymentService';

interface Props {
  supplierId: string;
  supplierName: string;
  /** yyyy-mm */
  monthKey: string;
  monthLabel: string;
  /** the amount we owe this supplier for the month (positive) */
  amount: number;
  onClose: () => void;
}

interface Saved {
  clearance?: { ref: string; data: SupplierClearance };
  payment?: { ref: string; data: SupplierPayment };
  note?: CreditNote;
}

const input = 'w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-800 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052] disabled:opacity-60';
const label = 'block text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-1.5';

export default function CreateAllDialog({ supplierId, supplierName, monthKey, monthLabel, amount, onClose }: Props) {
  const [supplier, setSupplier] = useState<PaymentSupplier | null>(null);
  const [date, setDate] = useState(uaeToday());
  const [method, setMethod] = useState<PaymentMethod>('cheque');
  const [dueDate, setDueDate] = useState('');
  const [answers, setAnswers] = useState<Record<string, ClearanceAnswer>>(() => Object.fromEntries(CHECKPOINTS.map((c) => [c.id, 'yes' as ClearanceAnswer])));
  const [decision, setDecision] = useState<ClearanceDecision>('cleared');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [blocked, setBlocked] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Saved>({});

  const periodFrom = `${monthKey}-01`;
  const name = supplier?.name || supplierName;
  const locked = busy || !!saved.clearance;
  const noCount = CHECKPOINTS.filter((c) => answers[c.id] === 'no').length;
  const holdPayment = decision === 'not-cleared';

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [clearanceAccess, paymentAccess, list] = await Promise.all([
          getFormAccess(SUPPLIER_CLEARANCE_FORM_ID),
          getFormAccess(SUPPLIER_PAYMENT_FORM_ID),
          listPaymentSuppliers(),
        ]);
        if (!live) return;
        if (!clearanceAccess.use || !paymentAccess.use) {
          setBlocked("You don't have permission to use the Supplier Clearance / Supplier Payment forms.");
          return;
        }
        const found = list.find((s) => s.id === supplierId) || null;
        setSupplier(found);
        if (found && found.paymentTerm > 0) setDueDate(chequeDueDate(periodFrom, found.paymentTerm));

        // earlier records of this supplier + month: only a heads-up
        const notes: string[] = [];
        const dup = await checkPaymentDuplicate(supplierId, found?.name || supplierName, periodFrom).catch(() => null);
        if (dup?.exists && dup.message) notes.push(dup.message);
        const description = creditNoteDescription({ SUPPLIER_NAME: found?.name || supplierName, PERIOD_FROM: periodFrom });
        const existing = await listCreditNotes().catch(() => []);
        const same = existing.find((n) => n.LINES.some((l) => l.description === description));
        if (same) notes.push(`Credit note ${same.ID} already exists for this supplier and month.`);
        if (live) setWarnings(notes);
      } catch (e: any) {
        if (live) setBlocked(e?.message || 'Could not load the supplier');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [supplierId, supplierName, periodFrom]);

  const setAnswer = (id: string, a: ClearanceAnswer) => {
    const next = { ...answers, [id]: a };
    setAnswers(next);
    const anyNo = CHECKPOINTS.some((c) => next[c.id] === 'no');
    if (anyNo && decision === 'cleared') setDecision('conditional');
  };

  const create = async () => {
    if (!date) return toast.error('Choose the date');
    if (!holdPayment && method === 'cheque' && !dueDate) return toast.error('Choose the cheque due date');
    setBusy(true);
    const done: Saved = { ...saved };
    try {
      if (!done.clearance) {
        const data: SupplierClearance = {
          DATE: date,
          SUPPLIER_NAME: name,
          ITEMS: CHECKPOINTS.map((c) => ({ ID: c.id, SECTION: c.section, TEXT: c.text, ANSWER: answers[c.id], REMARK: '' })),
          DECISION: decision,
          NOTES: '',
        };
        const rec = await saveFormRecord(SUPPLIER_CLEARANCE_FORM_ID, { TITLE: `${name} · ${formatDate(date)}`, DOC_DATE: date, AMOUNT: null, DATA: data });
        done.clearance = { ref: rec.REF_NO, data };
        setSaved({ ...done });
      }
      if (!holdPayment && !done.payment) {
        const [y, m] = monthKey.split('-').map(Number);
        const data: SupplierPayment = {
          DATE: date,
          SUPPLIER_NAME: name,
          SUPPLIER_ID: supplierId,
          PERIOD_FROM: periodFrom,
          PERIOD_TO: `${monthKey}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`,
          AMOUNT: amount,
          CURRENCY: 'AED',
          PAYMENT_TERM: supplier && supplier.paymentTerm > 0 ? `${supplier.paymentTerm} days` : '',
          METHOD: method,
          DUE_DATE: method === 'cheque' ? dueDate : null,
          NOTES: '',
        };
        const rec = await saveFormRecord(SUPPLIER_PAYMENT_FORM_ID, { TITLE: `${name} · ${monthLabel}`, DOC_DATE: date, AMOUNT: amount, DATA: data });
        done.payment = { ref: rec.REF_NO, data };
        setSaved({ ...done });
      }
      if (!holdPayment && !done.note) {
        done.note = await saveCreditNote({
          NOTE_DATE: date,
          PERIOD: monthKey,
          BODY_TEXT: DEFAULT_BODY,
          LINES: [{ description: creditNoteDescription({ SUPPLIER_NAME: name, PERIOD_FROM: periodFrom }), amount }],
          CURRENCY: 'AED',
        });
        setSaved({ ...done });
      }
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the documents');
      setBusy(false);
      return;
    }

    toast.success(`Created: ${[done.clearance?.ref, done.payment?.ref, done.note?.ID].filter(Boolean).join(' · ')}`);
    // closed before the PDFs, so the signature picker is not under this window
    onClose();
    try {
      if (done.clearance) {
        const { generateSupplierClearancePdf } = await import('../SupplierClearance/SupplierClearancePdf');
        await generateSupplierClearancePdf(done.clearance.data);
      }
      if (done.payment) {
        const { generateSupplierPaymentPdf } = await import('../SupplierPayment/SupplierPaymentPdf');
        await generateSupplierPaymentPdf(done.payment.data);
      }
      if (done.note) {
        const { generateCreditNotePdf } = await import('@/app/CreditNotes/Utils/CreditNotePdf');
        await generateCreditNotePdf(done.note);
      }
    } catch (e: any) {
      toast.error(`Saved, but a file could not be made: ${e?.message || 'error'}. Download it from the archive.`);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white rounded-3xl shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-6 py-4 bg-[#182E56]">
          <div className="min-w-0">
            <h3 className="text-lg font-black text-white truncate" dir="auto">{name}</h3>
            <p className="text-xs font-bold text-[#C4A052]">{monthLabel} · AED {formatAmount(amount)}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="p-2 rounded-lg text-white/70 hover:bg-white/10 disabled:opacity-40" title="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {blocked && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-600">{blocked}</p>}
          {warnings.map((w) => (
            <p key={w} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-700">{w}</p>
          ))}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={label}>Date</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={locked} className={input} />
            </div>
            <div>
              <label className={label}>Payment Method</label>
              <div className="grid grid-cols-2 gap-1.5">
                {PAYMENT_METHODS.map((m) => (
                  <button key={m.id} type="button" onClick={() => setMethod(m.id)} disabled={busy || !!saved.payment} className={`h-10 rounded-xl text-[11px] font-black ${method === m.id ? 'bg-[#182E56] text-[#C4A052]' : 'border border-slate-200 text-slate-500'}`}>
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            {method === 'cheque' && (
              <div>
                <label className={label}>Cheque Due Date</label>
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} disabled={busy || !!saved.payment} className={input} />
              </div>
            )}
          </div>

          <div>
            <p className={label}>Clearance checkpoints</p>
            <div className="rounded-2xl border border-slate-100 divide-y divide-slate-100">
              {CHECKPOINTS.map((c) => (
                <div key={c.id} className="flex items-center gap-3 px-4 py-2">
                  <p className="flex-1 text-xs font-semibold text-slate-700">{c.text}</p>
                  <div className="flex gap-1 shrink-0">
                    {ANSWERS.map((o) => (
                      <button key={o.id} type="button" onClick={() => setAnswer(c.id, o.id)} disabled={locked} className={`h-7 w-11 rounded-lg border text-[11px] font-black ${answers[c.id] === o.id ? (o.id === 'yes' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-red-600 border-red-600 text-white') : 'border-slate-200 text-slate-400'}`}>
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className={label}>Decision</p>
            <div className="grid grid-cols-3 gap-2">
              {DECISIONS.map((d) => (
                <button key={d.id} type="button" onClick={() => setDecision(d.id)} disabled={locked || (d.id === 'cleared' && noCount > 0)} className={`rounded-xl border px-3 py-2 text-xs font-black disabled:opacity-50 ${decision === d.id ? 'bg-[#182E56] border-[#182E56] text-[#C4A052]' : 'border-slate-200 text-slate-600'}`}>
                  {d.label}
                </button>
              ))}
            </div>
            {holdPayment && <p className="mt-2 text-xs font-bold text-red-600">Not cleared: only the clearance is created, no payment and no credit note.</p>}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-bold text-emerald-600 flex items-center gap-1.5">
            {saved.clearance && (
              <>
                <Check className="w-4 h-4" /> Saved: {[saved.clearance.ref, saved.payment?.ref, saved.note?.ID].filter(Boolean).join(' · ')}
              </>
            )}
          </p>
          <button type="button" onClick={() => void create()} disabled={busy || loading || !!blocked} className="ml-auto h-11 px-6 rounded-xl bg-[#C4A052] text-[#0a0f1d] text-sm font-black inline-flex items-center gap-2 hover:bg-[#d4b163] disabled:opacity-50">
            {busy || loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FilePlus2 className="w-4 h-4" />}
            {saved.clearance ? 'Create the rest' : holdPayment ? 'Create clearance' : 'Create all 3'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
