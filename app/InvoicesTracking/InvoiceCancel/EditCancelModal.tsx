'use client';

// Invoice Cancel → Archive: edit a saved cancellation form (notes, and each invoice's number / amount / reason, remove lines).

import { Fragment, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X, XCircle } from 'lucide-react';
import { updateInvoiceCancellation } from '../Service/invoice_cancel_service';
import { toast } from '@/app/Components/Notification';

export interface EditableCancelForm {
  formId: string;
  notes: string;
  lines: { id: string; invoiceId: string; customerName: string; amount: number; reason: string }[];
}

interface Props {
  form: EditableCancelForm;
  onClose: () => void;
  onSaved: () => void;
}

export default function EditCancelModal({ form, onClose, onSaved }: Props) {
  const [notes, setNotes] = useState(form.notes);
  const [lines, setLines] = useState(form.lines.map((l) => ({ ...l, amountText: String(l.amount) })));
  const [saving, setSaving] = useState(false);

  const total = lines.reduce((sum, l) => sum + (parseFloat(l.amountText) || 0), 0);

  const save = async () => {
    if (lines.length === 0) return toast.error('A form needs at least one invoice.');
    if (lines.some((l) => !l.invoiceId.trim())) return toast.error('Every invoice needs a number.');
    if (lines.some((l) => !l.reason.trim())) return toast.error('Every invoice needs a cancellation reason.');
    if (lines.some((l) => !(parseFloat(l.amountText) > 0))) return toast.error('Every amount must be greater than zero.');

    setSaving(true);
    const res = await updateInvoiceCancellation(form.formId, {
      notes: notes.trim(),
      lines: lines.map((l) => ({ id: l.id, invoiceId: l.invoiceId.trim(), amount: parseFloat(l.amountText), reason: l.reason.trim() })),
    });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`${form.formId} updated.`);
    onSaved();
  };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-6 bg-black/40 backdrop-blur-md animate-in fade-in duration-200" onClick={() => !saving && onClose()}>
      <div className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto border border-white/20" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between p-8 pb-4">
          <div>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">Edit cancellation form</p>
            <h3 className="text-2xl font-black text-black mt-1">{form.formId}</h3>
          </div>
          <button type="button" onClick={onClose} disabled={saving} className="w-10 h-10 flex items-center justify-center text-gray-300 hover:text-black hover:bg-gray-50 rounded-xl transition-all">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-8 pb-8 space-y-6">
          <div className="overflow-hidden rounded-[1.5rem] border border-gray-100">
            <table className="w-full text-center">
              <thead className="bg-gray-50">
                <tr>
                  {['Invoice No.', 'Customer', 'Amount (AED)', ''].map((h, i) => (
                    <th key={i} className="px-4 py-4 text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {lines.map((l) => (
                  <Fragment key={l.id}>
                  <tr>
                    <td className="px-3 py-3">
                      <input
                        value={l.invoiceId}
                        onChange={(e) => setLines((prev) => prev.map((x) => (x.id === l.id ? { ...x, invoiceId: e.target.value } : x)))}
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-100 rounded-xl text-center text-sm font-black text-black focus:outline-none focus:border-black focus:bg-white"
                      />
                    </td>
                    <td className="px-3 py-3 text-sm font-bold text-gray-600">{l.customerName}</td>
                    <td className="px-3 py-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={l.amountText}
                        onChange={(e) => setLines((prev) => prev.map((x) => (x.id === l.id ? { ...x, amountText: e.target.value } : x)))}
                        className="w-full px-3 py-2 bg-amber-50/30 border border-[#D4AF37]/20 rounded-xl text-center text-sm font-black text-black focus:outline-none focus:border-[#D4AF37] focus:bg-white"
                      />
                    </td>
                    <td className="px-3 py-3 w-14">
                      <button
                        type="button"
                        disabled={lines.length === 1}
                        onClick={() => setLines((prev) => prev.filter((x) => x.id !== l.id))}
                        className="w-9 h-9 rounded-xl bg-red-50 text-red-500 hover:bg-red-500 hover:text-white transition-all flex items-center justify-center mx-auto disabled:opacity-30 disabled:hover:bg-red-50 disabled:hover:text-red-500"
                        title={lines.length === 1 ? 'A form needs at least one invoice' : 'Remove this invoice'}
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                  <tr>
                    <td colSpan={4} className="px-3 pb-3 pt-0">
                      <input
                        value={l.reason}
                        onChange={(e) => setLines((prev) => prev.map((x) => (x.id === l.id ? { ...x, reason: e.target.value } : x)))}
                        dir="auto"
                        placeholder="Reason for cancelling this invoice"
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-100 rounded-xl text-sm font-medium text-black focus:outline-none focus:border-black focus:bg-white"
                      />
                    </td>
                  </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-right text-sm font-black text-red-600">
            Total: AED {total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>

          <div>
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] ml-1 mb-2 block">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              dir="auto"
              rows={3}
              className="w-full px-5 py-4 bg-gray-50/50 border-2 border-gray-50 rounded-[1.5rem] focus:outline-none focus:border-black/10 focus:bg-white transition-all text-sm font-medium text-black resize-y"
            />
          </div>

          <div className="flex gap-4">
            <button type="button" onClick={onClose} disabled={saving} className="flex-1 py-4 bg-gray-50 text-black rounded-2xl font-black text-xs uppercase tracking-wider hover:bg-gray-100 transition-colors disabled:opacity-50">
              Cancel
            </button>
            <button type="button" onClick={() => void save()} disabled={saving} className="flex-1 py-4 bg-black text-[#D4AF37] rounded-2xl font-black text-xs uppercase tracking-wider hover:bg-gray-900 transition-all shadow-lg shadow-black/10 flex items-center justify-center disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save changes'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
