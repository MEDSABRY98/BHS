'use client';

// Reports: Mair Group debit — two reports (Al Ain up to 31/08/2026 · Dubai from 01/09/2026) sharing this pop-up.
// Options: aging basis (invoice age / payment term) and the aging date; then download the PDF.

import { useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import type { ReportComponentProps } from '../Utils/ReportsRegistry';
import { getDebitData } from '@/app/CustomersAnalysis/Service/debit_service';
import { getSalesInvoiceKeys } from './MairDebitService';
import { CUSTOMER_NAME, SPLIT, VARIANTS, buildMairReport, inGroup, buildOpenLines, invoiceKey, type AgingBasis, type MairVariant } from './MairDebitData';

const LABEL = 'text-[11px] font-black uppercase tracking-widest text-slate-400';
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function MairDebitPopup({ variant, onClose }: { variant: MairVariant; onClose: () => void }) {
  const [basis, setBasis] = useState<AgingBasis>('invoice');
  const [asOf, setAsOf] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const v = VARIANTS[variant];

  const download = async () => {
    if (!asOf) return toast.error('Pick the aging date');
    setBusy(true);
    try {
      const [{ data }, keys] = await Promise.all([getDebitData('reports'), getSalesInvoiceKeys(SPLIT)]);
      const salesKeys = new Set(keys.map(invoiceKey));
      if (!salesKeys.size) return toast.error(`No invoices dated from ${SPLIT} were found in the Sales module, so the meat invoices can't be told apart — upload the sales first`);
      const rows = data || [];
      const lines = buildOpenLines(rows, salesKeys);
      const report = buildMairReport(lines, variant, basis, asOf);
      if (!report.customers.length) return toast.error(`No open balance for this report (${rows.length} ledger rows, ${lines.length} open lines)`);
      if (!report.meatLines.length && !rows.some(inGroup)) toast.error(`No ledger rows found for customer "${CUSTOMER_NAME}" — meat invoices could not be detected`);
      const { generateMairDebitPdf } = await import('./MairDebitPdf');
      await generateMairDebitPdf(report);
      toast.success(`${report.customers.length} customer${report.customers.length === 1 ? '' : 's'}`);
      onClose();
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the report');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-600 leading-relaxed">
        <span className="font-black text-slate-800">Al Marai</span> · {v.scope}.
      </p>

      <div className="flex flex-col gap-1.5">
        <span className={LABEL}>Aging by</span>
        <div className="flex h-11 rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1">
          {([['invoice', 'Invoice age'], ['term', 'Payment term']] as const).map(([id, label]) => (
            <button key={id} type="button" disabled={busy} onClick={() => setBasis(id)} className={`flex-1 rounded-lg text-sm font-black transition-all ${basis === id ? 'bg-[#0a0f1d] text-[#D4AF37] shadow' : 'text-slate-500 hover:text-slate-800'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className={LABEL}>Aging as of</span>
        <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} disabled={busy} className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-black text-slate-900 focus:outline-none focus:border-[#C4A052]" />
      </label>

      <button
        type="button"
        onClick={() => void download()}
        disabled={busy}
        className="h-12 w-full rounded-xl bg-[#0a0f1d] text-[#D4AF37] text-sm font-black inline-flex items-center justify-center gap-2 hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />} {busy ? 'Working…' : 'Download PDF'}
      </button>
    </div>
  );
}

export function MairAlAinDebitReport({ onClose }: ReportComponentProps) {
  return <MairDebitPopup variant="al-ain" onClose={onClose} />;
}

export function MairDxbDebitReport({ onClose }: ReportComponentProps) {
  return <MairDebitPopup variant="dxb" onClose={onClose} />;
}
