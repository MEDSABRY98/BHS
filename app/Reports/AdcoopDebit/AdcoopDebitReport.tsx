'use client';

// Reports: Adcoop open debit — the open invoices of MAIR GROUP, Earth Super Market and Coops Super Market in a chosen period (from / to).
// Download as Excel or PDF (one list, oldest invoice first).

import { useState } from 'react';
import { FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import type { ReportComponentProps } from '../Utils/ReportsRegistry';
import { getDebitData } from '@/app/CustomersAnalysis/Service/debit_service';
import { getSalesInvoiceKeys } from '../MairDebit/MairDebitService';
import { SPLIT, invoiceKey } from '../MairDebit/MairDebitData';
import { ADCOOP_CUSTOMERS, buildAdcoopReport } from './AdcoopDebitData';

const LABEL = 'text-[11px] font-black uppercase tracking-widest text-slate-400';
const yearStart = () => `${todayIso().slice(0, 4)}-01-01`;
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export default function AdcoopDebitReport({ onClose }: ReportComponentProps) {
  const [from, setFrom] = useState(yearStart());
  const [to, setTo] = useState(todayIso());
  const [meat, setMeat] = useState(true);
  const [busy, setBusy] = useState<'xl' | 'pdf' | null>(null);

  const download = async (kind: 'xl' | 'pdf') => {
    if (!from || !to) return toast.error('Pick the from and to dates');
    if (from > to) return toast.error('The from date is after the to date');
    setBusy(kind);
    try {
      // meat invoices are the Mair ones that are not in the Sales DB: needed only to leave them out
      const [{ data }, keys] = await Promise.all([getDebitData('reports'), meat ? Promise.resolve<string[]>([]) : getSalesInvoiceKeys(SPLIT)]);
      const salesKeys = new Set(keys.map(invoiceKey));
      if (!meat && !salesKeys.size) return toast.error(`No invoices dated from ${SPLIT} were found in the Sales module, so the meat invoices can't be told apart — upload the sales first`);
      const report = buildAdcoopReport(data || [], from, to, meat ? undefined : salesKeys);
      if (!report.lines.length) return toast.error('No open invoices found for these customers in this period');
      if (report.missing.length) toast.warning(`No open invoices: ${report.missing.join(' · ')}`);
      if (kind === 'xl') {
        const { generateAdcoopExcel } = await import('./AdcoopDebitExcel');
        await generateAdcoopExcel(report);
      } else {
        const { generateAdcoopPdf } = await import('./AdcoopDebitPdf');
        await generateAdcoopPdf(report);
      }
      onClose();
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the report');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-600 leading-relaxed">
        <span className="font-black text-slate-800">Open debit</span> of:
        <ul className="mt-1 space-y-0.5">
          {ADCOOP_CUSTOMERS.map((c) => (
            <li key={c}>· {c}</li>
          ))}
        </ul>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className={LABEL}>Open from</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} disabled={!!busy} className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-black text-slate-900 focus:outline-none focus:border-[#C4A052]" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={LABEL}>Open to</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} disabled={!!busy} className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-black text-slate-900 focus:outline-none focus:border-[#C4A052]" />
        </label>
      </div>

      <button type="button" role="switch" aria-checked={meat} onClick={() => setMeat((v) => !v)} disabled={!!busy} className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 h-12 text-left disabled:opacity-60">
        <span className="text-sm font-black text-slate-800">Include meat invoices</span>
        <span className={`relative w-11 h-6 rounded-full transition-colors ${meat ? 'bg-[#C4A052]' : 'bg-slate-300'}`}>
          <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${meat ? 'left-[22px]' : 'left-0.5'}`} />
        </span>
      </button>

      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => void download('xl')} disabled={!!busy} className="h-12 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm font-black inline-flex items-center justify-center gap-2 hover:bg-emerald-600 hover:text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed">
          {busy === 'xl' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />} Excel
        </button>
        <button type="button" onClick={() => void download('pdf')} disabled={!!busy} className="h-12 rounded-xl bg-[#0a0f1d] text-[#D4AF37] text-sm font-black inline-flex items-center justify-center gap-2 hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed">
          {busy === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />} PDF
        </button>
      </div>
    </div>
  );
}
