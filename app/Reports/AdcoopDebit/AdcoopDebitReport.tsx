'use client';

// Reports: Adcoop open debit — the open invoices of MAIR GROUP, Earth Super Market and Coops Super Market up to a chosen date.
// Download as Excel or PDF (one list, oldest invoice first).

import { useState } from 'react';
import { FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import type { ReportComponentProps } from '../Utils/ReportsRegistry';
import { getDebitData } from '@/app/CustomersAnalysis/Service/debit_service';
import { ADCOOP_CUSTOMERS, buildAdcoopReport } from './AdcoopDebitData';

const LABEL = 'text-[11px] font-black uppercase tracking-widest text-slate-400';
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export default function AdcoopDebitReport({ onClose }: ReportComponentProps) {
  const [upTo, setUpTo] = useState(todayIso());
  const [busy, setBusy] = useState<'xl' | 'pdf' | null>(null);

  const download = async (kind: 'xl' | 'pdf') => {
    if (!upTo) return toast.error('Pick the date');
    setBusy(kind);
    try {
      const { data } = await getDebitData();
      const report = buildAdcoopReport(data || [], upTo);
      if (!report.lines.length) return toast.error('No open invoices found for these customers up to this date');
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

      <label className="flex flex-col gap-1.5">
        <span className={LABEL}>Open invoices up to</span>
        <input type="date" value={upTo} onChange={(e) => setUpTo(e.target.value)} disabled={!!busy} className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-black text-slate-900 focus:outline-none focus:border-[#C4A052]" />
      </label>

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
