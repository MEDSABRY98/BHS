'use client';

// Archive: the ticked expense claims paid to one employee as a petty cash replenishment (PDF).

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, HandCoins, Loader2, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { formatAmount, round2 } from '../Shared/FormsUtils';
import type { FormRecord } from '../Shared/FormsArchiveTypes';
import type { ExpenseClaim } from './ExpenseClaimTypes';

export default function ReplenishmentButton({ records }: { records: FormRecord<ExpenseClaim>[] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const total = round2(records.reduce((s, r) => s + (Number(r.AMOUNT) || 0), 0));

  const download = async () => {
    if (!name.trim()) return toast.error('Enter the employee name');
    setBusy(true);
    setOpen(false); // the signatures window opens next
    try {
      const { generateReplenishmentPdf } = await import('./ReplenishmentPdf');
      await generateReplenishmentPdf(records, name.trim());
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the file');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} disabled={busy} className="w-10 h-10 rounded-xl bg-black text-[#C4A052] flex items-center justify-center shadow-sm disabled:opacity-50" title="Petty Cash Replenishment (PDF)" aria-label="Petty Cash Replenishment (PDF)">
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <HandCoins className="w-4 h-4" />}
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[80] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpen(false)}>
            <form
              className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                void download();
              }}
            >
              <div className="h-1.5 bg-[#182E56]" />
              <div className="p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-black text-slate-900">Petty Cash Replenishment</h2>
                    <p className="text-xs font-bold text-slate-400 mt-1">
                      {records.length} claim{records.length === 1 ? '' : 's'} · AED {formatAmount(total)}
                    </p>
                  </div>
                  <button type="button" onClick={() => setOpen(false)} className="p-2 rounded-xl text-slate-400 hover:bg-slate-100" aria-label="Close">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <label className="block">
                  <span className="block text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-2">Employee Name *</span>
                  <input autoFocus value={name} onChange={(e) => setName(e.target.value)} dir="auto" maxLength={120} placeholder="Employee name" className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
                </label>
                <button type="submit" disabled={!name.trim()} className="w-full h-12 rounded-xl bg-black text-[#C4A052] text-sm font-black flex items-center justify-center gap-2 disabled:opacity-40">
                  <FileDown className="w-4 h-4" /> Download PDF
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </>
  );
}
