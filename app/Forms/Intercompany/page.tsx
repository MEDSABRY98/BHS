'use client';

// Intercompany Reconciliation (Al Ain ↔ Dubai): download the Excel template, upload the filled file,
// download the analysis PDF and save it to the archive (DATA = { FILE_NAME, LINES }).

import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, FileDown, FileSpreadsheet, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import { uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext } from '../Shared/FormsArchiveTypes';
import { compareEntries, formatAmount, formatDate, normalizeLines, round2, type IntercompanyLine } from './IntercompanyTypes';

const FORM_ID = 'intercompany';

type IntercompanyData = { FILE_NAME: string; LINES: IntercompanyLine[] };

export default function IntercompanyFormPage() {
  return (
    <FormShell<IntercompanyData>
      formId={FORM_ID}
      title="Intercompany Reconciliation"
      icon={ArrowLeftRight}
      renderNew={(ctx) => <IntercompanyTool ctx={ctx} />}
      saveLabel="Save & PDF"
      onDownload={async (r) => {
        const { exportIntercompanyPdf } = await import('./IntercompanyPdf');
        await exportIntercompanyPdf([...(r.DATA.LINES || [])].sort(compareEntries));
      }}
      onDownloadExcel={async (r) => {
        const { exportIntercompanyLinesExcel } = await import('./IntercompanyExcel');
        await exportIntercompanyLinesExcel([...(r.DATA.LINES || [])].sort(compareEntries), `Intercompany_${r.REF_NO}`);
      }}
    />
  );
}

const CARD = 'bg-white rounded-3xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';

const CELL_INPUT =
  'w-full h-9 px-2 rounded-lg border border-transparent bg-transparent text-center text-sm font-bold hover:border-slate-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C4A052]/30 focus:border-[#C4A052]';

/** text / number cell: edits locally, commits on blur */
function EditCell({ value, onCommit, type = 'text', className = '', placeholder, multiline }: { value: string; onCommit: (v: string) => void; type?: 'text' | 'date' | 'amount'; className?: string; placeholder?: string; multiline?: boolean }) {
  const [v, setV] = useState(value);
  const taRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setV(value), [value]);
  useEffect(() => {
    const el = taRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [v]);
  if (multiline)
    return (
      <textarea
        ref={taRef}
        rows={1}
        dir="auto"
        value={v}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== value && onCommit(v)}
        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())}
        className={`${CELL_INPUT} h-auto min-h-[36px] py-2 resize-none overflow-hidden whitespace-pre-wrap break-words ${className}`}
      />
    );
  return (
    <input
      type={type === 'date' ? 'date' : 'text'}
      inputMode={type === 'amount' ? 'decimal' : undefined}
      dir="auto"
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className={`${CELL_INPUT} ${className}`}
    />
  );
}

function IntercompanyTool({ ctx }: { ctx: FormEditorContext<IntercompanyData> }) {
  const init = ctx.editing?.DATA;
  const [lines, setLines] = useState<IntercompanyLine[] | null>(init?.LINES?.length ? normalizeLines(init.LINES).sort(compareEntries) : null);
  const [fileName, setFileName] = useState(init?.FILE_NAME || '');
  // typed by the user (when editing a saved form: its saved title)
  const [title, setTitle] = useState(ctx.editing?.TITLE || '');
  const [busy, setBusy] = useState<'template' | 'upload' | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = async () => {
    setBusy('template');
    try {
      const { downloadIntercompanyTemplate } = await import('./IntercompanyExcel');
      await downloadIntercompanyTemplate();
    } catch (err: any) {
      toast.error(err?.message || 'Could not create the template');
    } finally {
      setBusy(null);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy('upload');
    try {
      const { readIntercompanyFile } = await import('./IntercompanyExcel');
      const parsed = await readIntercompanyFile(file);
      const list = parsed.lines.map(({ ROW: _row, ...l }) => l).sort(compareEntries);
      setLines(list);
      setFileName(file.name);
      if (!list.length) toast.warning('No valid lines in this file');
      else toast.success(`${list.length} line${list.length === 1 ? '' : 's'} loaded`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not read the file');
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const updateLine = (i: number, patch: Partial<IntercompanyLine>) =>
    setLines((prev) => (prev ? prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)).sort(compareEntries) : prev));
  const removeLine = (i: number) => setLines((prev) => (prev ? prev.filter((_, idx) => idx !== i) : prev));
  const addLine = () =>
    setLines((prev) => [...(prev || []), { ENTRY_DATE: uaeToday(), ACCOUNT_NAME: null, REFERENCE: null, LABEL: null, DEBIT: 0, CREDIT: 0 }].sort(compareEntries));
  const num = (v: string) => round2(parseFloat(v.replace(/,/g, '')) || 0);

  const clear = () => {
    setLines(null);
    setFileName('');
  };

  // Save (shell header button)
  useEffect(() => {
    ctx.registerSave(() => {
      if (!lines?.length) {
        toast.error('Upload the Excel file first');
        return null;
      }
      if (!title.trim()) {
        toast.error('Write the title first');
        return null;
      }
      return {
        TITLE: title.trim(),
        DOC_DATE: ctx.editing?.DOC_DATE || uaeToday(),
        AMOUNT: round2(lines.reduce((s, l) => s + l.DEBIT - l.CREDIT, 0)),
        DATA: { FILE_NAME: fileName, LINES: lines },
        afterSave: async () => {
          const { exportIntercompanyPdf } = await import('./IntercompanyPdf');
          await exportIntercompanyPdf(lines);
        },
      };
    });
  });

  const debit = round2((lines || []).reduce((s, l) => s + l.DEBIT, 0));
  const credit = round2((lines || []).reduce((s, l) => s + l.CREDIT, 0));
  const dates = (lines || []).map((l) => l.ENTRY_DATE).sort();
  const missing = (lines || []).filter((l) => !l.REFERENCE).length;
  const hasLines = !!lines?.length;

  const step = (n: number, title: string, icon: React.ReactNode, button: React.ReactNode, disabled = false) => (
    <div className={`${CARD} p-6 flex flex-col gap-4 ${disabled ? 'opacity-60' : ''}`}>
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl bg-[#0a0f1d] text-[#D4AF37] flex items-center justify-center shrink-0">{icon}</span>
        <div className="min-w-0">
          <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Step {n}</p>
          <p className="text-base font-black text-slate-900">{title}</p>
        </div>
      </div>
      <div className="flex-1" />
      {button}
    </div>
  );

  const btn =
    'h-11 w-full rounded-xl text-sm font-black inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <div className="space-y-5">
      <div className={`${CARD} p-6 space-y-2`}>
        <label htmlFor="intercompany-title" className="text-[11px] font-black uppercase tracking-widest text-slate-400">
          Title <span className="text-red-500">*</span>
        </label>
        <input
          id="intercompany-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          dir="auto"
          placeholder="e.g. Intercompany Reconciliation – October 2026"
          className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-900 placeholder:text-slate-300 placeholder:font-semibold focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]"
        />
      </div>

      {lines && (
        <div className={`${CARD} p-6 space-y-4`}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              <p className="text-sm font-black text-slate-900 truncate">{fileName}</p>
            </div>
            <button type="button" onClick={clear} className="w-9 h-9 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 flex items-center justify-center" title="Clear">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Lines', value: String(lines.length) },
              { label: 'Period', value: dates.length ? (dates[0] === dates[dates.length - 1] ? formatDate(dates[0]) : `${formatDate(dates[0])} – ${formatDate(dates[dates.length - 1])}`) : '-' },
              { label: 'Total Debit', value: formatAmount(debit), cls: 'text-emerald-700' },
              { label: 'Total Credit', value: formatAmount(credit), cls: 'text-rose-700' },
              { label: 'Balance', value: formatAmount(round2(debit - credit)) },
            ].map((c) => (
              <div key={c.label} className="p-3 rounded-2xl bg-slate-50 text-center">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{c.label}</p>
                <p className={`text-sm font-black mt-1 ${c.cls || 'text-slate-900'}`}>{c.value}</p>
              </div>
            ))}
          </div>
          {missing > 0 && (
            <p className="text-xs font-bold text-amber-700">
              {missing} line{missing === 1 ? '' : 's'} without a reference (marked MISSING in the PDF).
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {step(
          1,
          'Excel Template',
          <FileSpreadsheet className="w-5 h-5" />,
          <button type="button" onClick={downloadTemplate} disabled={!!busy} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>
            {busy === 'template' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} Download Template
          </button>,
        )}
        {step(
          2,
          'Upload Excel',
          <Upload className="w-5 h-5" />,
          <>
            <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy} className={`${btn} bg-[#0a0f1d] text-[#D4AF37] hover:shadow-lg`}>
              {busy === 'upload' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} {hasLines ? 'Upload Another File' : 'Upload Excel'}
            </button>
          </>,
        )}
      </div>

      {hasLines && (
        <div className={`${CARD} overflow-hidden`}>
          <div>
            <table className="w-full text-sm">
              <thead className="bg-slate-900 text-white">
                <tr className="text-[11px] font-black uppercase tracking-widest">
                  <th className="px-4 py-3 text-center w-12">#</th>
                  <th className="px-4 py-3 text-center">Date</th>
                  <th className="px-4 py-3 text-center">Account</th>
                  <th className="px-4 py-3 text-center">Reference</th>
                  <th className="px-4 py-3 text-center">Label</th>
                  <th className="px-4 py-3 text-center">Debit</th>
                  <th className="px-4 py-3 text-center">Credit</th>
                  <th className="px-4 py-3 w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines!.map((l, i) => (
                  <tr key={i} className="hover:bg-slate-50/60">
                    <td className="px-2 py-1.5 text-center text-slate-400 font-bold">{i + 1}</td>
                    <td className="px-2 py-1.5 min-w-[140px]">
                      <EditCell type="date" value={l.ENTRY_DATE} onCommit={(v) => updateLine(i, { ENTRY_DATE: v })} className="text-slate-700" />
                    </td>
                    <td className="px-2 py-1.5 min-w-[180px]">
                      <EditCell value={l.ACCOUNT_NAME || ''} onCommit={(v) => updateLine(i, { ACCOUNT_NAME: v.trim() || null })} className="text-slate-700" />
                    </td>
                    <td className="px-2 py-1.5 min-w-[140px]">
                      <EditCell value={l.REFERENCE || ''} placeholder="MISSING" onCommit={(v) => updateLine(i, { REFERENCE: v.trim() || null })} className="text-slate-900 placeholder:text-amber-600" />
                    </td>
                    <td className="px-2 py-1.5 min-w-[360px] w-[34%]">
                      <EditCell multiline value={l.LABEL || ''} onCommit={(v) => updateLine(i, { LABEL: v.trim() || null })} className="text-slate-600" />
                    </td>
                    <td className="px-2 py-1.5 min-w-[110px]">
                      <EditCell type="amount" value={l.DEBIT ? String(l.DEBIT) : ''} placeholder="-" onCommit={(v) => updateLine(i, { DEBIT: num(v) })} className="text-emerald-700" />
                    </td>
                    <td className="px-2 py-1.5 min-w-[110px]">
                      <EditCell type="amount" value={l.CREDIT ? String(l.CREDIT) : ''} placeholder="-" onCommit={(v) => updateLine(i, { CREDIT: num(v) })} className="text-rose-700" />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button type="button" onClick={() => removeLine(i)} title="Delete line" className="w-8 h-8 rounded-lg text-slate-300 hover:bg-rose-50 hover:text-rose-600 inline-flex items-center justify-center">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200">
                <tr className="font-black text-slate-900">
                  <td colSpan={5} className="px-4 py-3 text-center text-[11px] uppercase tracking-widest text-slate-500">Total</td>
                  <td className="px-4 py-3 text-center text-emerald-700">{formatAmount(debit)}</td>
                  <td className="px-4 py-3 text-center text-rose-700">{formatAmount(credit)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="p-3 border-t border-slate-100 flex justify-center">
            <button type="button" onClick={addLine} className="h-9 px-4 rounded-xl border border-slate-200 bg-white text-xs font-black text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2">
              <Plus className="w-4 h-4" /> Add Line
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
