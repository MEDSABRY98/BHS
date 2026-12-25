'use client';

// GRV Without Receiving: customer + salesperson, then per GRV: date, branch no., reference and value.
// The lines can also come from Excel (template + upload, Excel button beside Clear).
// Download the PDF (signatures chosen in the signature window) and save it to the archive.
// Analysis tab: charts / tables of the saved forms (customers, salespeople, branches, months).

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, FileDown, FileSpreadsheet, Loader2, PackageX, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import { formatAmount, formatDate, round2, uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext } from '../Shared/FormsArchiveTypes';
import { GRV_WITHOUT_RECEIVING_FORM_ID, linesTotal, periodText, sortByDate, type GrvWithoutReceiving } from './GrvWithoutReceivingTypes';
import GrvWithoutReceivingAnalysis from './GrvWithoutReceivingAnalysis';
import FieldCell from '@/app/Responsive/FieldCell';

export default function GrvWithoutReceivingPage() {
  return (
    <FormShell<GrvWithoutReceiving>
      formId={GRV_WITHOUT_RECEIVING_FORM_ID}
      title="GRV Without Receiving"
      icon={PackageX}
      maxWidth="max-w-[1280px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <GrvForm ctx={ctx} />}
      renderAnalysis={(records) => <GrvWithoutReceivingAnalysis records={records} />}
      onDownload={async (r) => {
        const { generateGrvWithoutReceivingPdf } = await import('./GrvWithoutReceivingPdf');
        await generateGrvWithoutReceivingPdf(r.DATA);
      }}
    />
  );
}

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
const GRID = 'grid grid-cols-[4.5rem_2rem_9.5rem_7rem_1fr_1fr_9rem_2.5rem] gap-2';

type RowState = { key: number; date: string; branch: string; branchName: string; reference: string; value: string };
let rowKey = 0;
const newRow = (): RowState => ({ key: ++rowKey, date: '', branch: '', branchName: '', reference: '', value: '' });

function GrvForm({ ctx }: { ctx: FormEditorContext<GrvWithoutReceiving> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA;
  const [period, setPeriod] = useState(init ? periodText(init) : '');
  const [customer, setCustomer] = useState(init?.CUSTOMER_NAME || '');
  const [salesperson, setSalesperson] = useState(init?.SALESPERSON_NAME || '');
  const [rows, setRows] = useState<RowState[]>(() =>
    init?.LINES?.length
      ? sortByDate(init.LINES).map((l) => ({ key: ++rowKey, date: l.DATE, branch: l.BRANCH_NO, branchName: l.BRANCH_NAME || '', reference: l.REFERENCE, value: l.VALUE ? formatAmount(l.VALUE) : '' }))
      : [newRow(), newRow(), newRow()],
  );
  const [errors, setErrors] = useState<Record<string, boolean>>({});

  const total = round2(rows.reduce((s, r) => s + parseAmount(r.value), 0));
  const clearErr = (k: string) => setErrors((p) => ({ ...p, [k]: false }));
  const err = (k: string) => (errors[k] ? '!border-red-400 !bg-red-50/40' : '');
  const patch = (key: number, p: Partial<RowState>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const move = (i: number, dir: -1 | 1) =>
    setRows((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  // ── Excel: template + upload (the read lines are added after the filled ones; empty lines are dropped) ──
  const [excelOpen, setExcelOpen] = useState(false);
  const [excelBusy, setExcelBusy] = useState<'template' | 'upload' | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!excelOpen) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setExcelOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [excelOpen]);

  const downloadTemplate = async () => {
    setExcelOpen(false);
    setExcelBusy('template');
    try {
      const { downloadGrvTemplate } = await import('./GrvWithoutReceivingExcel');
      await downloadGrvTemplate();
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the template');
    } finally {
      setExcelBusy(null);
    }
  };

  const uploadFile = async (file: File) => {
    setExcelBusy('upload');
    try {
      const { readGrvFile } = await import('./GrvWithoutReceivingExcel');
      const { lines, errors: bad } = await readGrvFile(file);
      if (lines.length) {
        setRows((prev) =>
          sortByDate([
            ...prev.filter((r) => r.date || r.branch.trim() || r.branchName.trim() || r.reference.trim() || r.value.trim()),
            ...lines.map((l) => ({ key: ++rowKey, date: l.DATE, branch: l.BRANCH_NO, branchName: l.BRANCH_NAME || '', reference: l.REFERENCE, value: l.VALUE ? formatAmount(l.VALUE) : '' })),
          ]),
        );
        clearErr('rows');
      }
      if (bad.length) {
        const list = bad.slice(0, 5).map((b) => `Row ${b.row}: ${b.message}`).join(' · ');
        toast.error(`${lines.length} line(s) added, ${bad.length} skipped — ${list}${bad.length > 5 ? ' …' : ''}`);
      } else if (lines.length) {
        toast.success(`${lines.length} line(s) added from Excel`);
      } else {
        toast.error('No lines found in the file');
      }
    } catch (e: any) {
      toast.error(e?.message || 'Could not read the file');
    } finally {
      setExcelBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const reset = () => {
    setPeriod('');
    setCustomer('');
    setSalesperson('');
    setRows([newRow(), newRow(), newRow()]);
    setErrors({});
  };

  const read = (): GrvWithoutReceiving | null => {
    const errs: Record<string, boolean> = {};
    if (!period.trim()) errs.period = true;
    if (!customer.trim()) errs.customer = true;
    if (!salesperson.trim()) errs.salesperson = true;
    const used = rows.filter((r) => r.date || r.branch.trim() || r.branchName.trim() || r.reference.trim() || r.value.trim());
    if (!used.length) errs.rows = true;
    used.forEach((r) => {
      if (!r.date) errs[`d${r.key}`] = true;
      if (!r.branch.trim()) errs[`b${r.key}`] = true;
      if (!r.reference.trim()) errs[`r${r.key}`] = true;
      if (!(parseAmount(r.value) > 0)) errs[`v${r.key}`] = true;
    });
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error(errs.rows ? 'Add at least one GRV' : 'Fill the highlighted fields');
      return null;
    }
    return {
      DATE: init?.DATE || uaeToday(),
      PERIOD: period.trim(),
      CUSTOMER_NAME: customer.trim(),
      SALESPERSON_NAME: salesperson.trim(),
      LINES: sortByDate(used.map((r) => ({ r, DATE: r.date }))).map(({ r }) => ({ DATE: r.date, BRANCH_NO: r.branch.trim(), BRANCH_NAME: r.branchName.trim(), REFERENCE: r.reference.trim(), VALUE: parseAmount(r.value) })),
    };
  };

  useEffect(() => {
    ctx.registerSave(() => {
      const f = read();
      return (
        f && {
          TITLE: `${f.CUSTOMER_NAME} · ${formatDate(f.DATE)}`,
          DOC_DATE: f.DATE,
          AMOUNT: linesTotal(f.LINES),
          DATA: f,
          afterSave: async () => {
            const { generateGrvWithoutReceivingPdf } = await import('./GrvWithoutReceivingPdf');
            await generateGrvWithoutReceivingPdf(f);
          },
        }
      );
    });
  });

  return (
    <div className="space-y-4">
      {actionsEl &&
        createPortal(
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setExcelOpen((o) => !o)}
              disabled={!!excelBusy}
              className="w-10 h-10 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 flex items-center justify-center disabled:opacity-60"
              title="Excel"
              aria-label="Excel"
            >
              {excelBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
            </button>
            {excelOpen && (
              <div className="absolute right-0 top-12 z-50 w-56 rounded-2xl border border-slate-100 bg-white shadow-xl p-1.5 animate-in fade-in zoom-in-95 duration-150">
                <button type="button" onClick={downloadTemplate} className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50">
                  <FileDown className="w-4 h-4 text-emerald-600" /> Download Template
                </button>
                <button type="button" onClick={() => { setExcelOpen(false); fileRef.current?.click(); }} className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50">
                  <Upload className="w-4 h-4 text-emerald-600" /> Upload Data
                </button>
              </div>
            )}
            <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadFile(f); }} />
          </div>,
          actionsEl,
        )}
      {actionsEl &&
        createPortal(
          <button type="button" onClick={reset} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 flex items-center justify-center" title="Clear" aria-label="Clear">
            <RotateCcw className="w-4 h-4" />
          </button>,
          actionsEl,
        )}

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="h-1.5 bg-[#182E56]" />
        <div className="h-[2px] bg-[#C4A052]" />
        <div className="p-5 sm:p-7 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Reconcile Period *</label>
              <input value={period} onChange={(e) => { setPeriod(e.target.value); clearErr('period'); }} dir="auto" maxLength={80} placeholder="e.g. November 2026" className={`${field} h-[62px] px-4 text-base ${err('period')}`} />
            </div>
            <div>
              <label className={labelCls}>Customer Name *</label>
              <input value={customer} onChange={(e) => { setCustomer(e.target.value); clearErr('customer'); }} dir="auto" maxLength={160} placeholder="Customer name" className={`${field} h-[62px] px-4 text-base ${err('customer')}`} />
            </div>
            <div>
              <label className={labelCls}>Salesperson Name *</label>
              <input value={salesperson} onChange={(e) => { setSalesperson(e.target.value); clearErr('salesperson'); }} dir="auto" maxLength={120} placeholder="Salesperson name" className={`${field} h-[62px] px-4 text-base ${err('salesperson')}`} />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">GRVs *</span>
              <button
                type="button"
                onClick={() => { setRows((p) => [...p, newRow()]); clearErr('rows'); }}
                className="h-8 px-3 rounded-lg bg-[#182E56] text-[#C4A052] text-xs font-black inline-flex items-center gap-1.5 hover:brightness-110"
              >
                <Plus className="w-3.5 h-3.5" /> Add Line
              </button>
            </div>
            <div className={`rounded-2xl border border-slate-100 overflow-x-auto ${errors.rows ? 'ring-2 ring-red-300' : ''}`}>
              <div className="min-w-[1000px]">
                <div className={`${GRID} max-sm:hidden bg-[#F5F7FB] px-3 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 text-center`}>
                  <span>Move</span>
                  <span>#</span>
                  <span>Date</span>
                  <span>Branch No.</span>
                  <span>Branch Name</span>
                  <span>Reference</span>
                  <span>Value (AED)</span>
                  <span />
                </div>
                {rows.map((r, i) => (
                  <div key={r.key} className={`${GRID} px-3 py-2 border-t border-slate-100 items-center`}>
                    <div className="flex items-center justify-center gap-1">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-25 disabled:hover:bg-transparent flex items-center justify-center" title="Move up" aria-label="Move up">
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-25 disabled:hover:bg-transparent flex items-center justify-center" title="Move down" aria-label="Move down">
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </div>
                    <span className="text-xs font-black text-slate-400 text-center">{i + 1}</span>
                    <FieldCell label="Date">
                      <input type="date" value={r.date} onChange={(e) => { patch(r.key, { date: e.target.value }); clearErr(`d${r.key}`); clearErr('rows'); }} onBlur={() => setRows((prev) => sortByDate(prev))} className={`${field} h-10 px-2 text-center ${err(`d${r.key}`)}`} />
                    </FieldCell>
                    <FieldCell label="Branch No.">
                      <input value={r.branch} onChange={(e) => { patch(r.key, { branch: e.target.value }); clearErr(`b${r.key}`); clearErr('rows'); }} dir="auto" maxLength={40} placeholder="Branch" className={`${field} h-10 px-3 text-center ${err(`b${r.key}`)}`} />
                    </FieldCell>
                    <FieldCell label="Branch Name">
                      <input value={r.branchName} onChange={(e) => patch(r.key, { branchName: e.target.value })} dir="auto" maxLength={80} placeholder="Branch name" className={`${field} h-10 px-3 text-center`} />
                    </FieldCell>
                    <FieldCell label="Reference">
                      <input value={r.reference} onChange={(e) => { patch(r.key, { reference: e.target.value }); clearErr(`r${r.key}`); clearErr('rows'); }} dir="auto" maxLength={80} placeholder="Reference" className={`${field} h-10 px-3 text-center ${err(`r${r.key}`)}`} />
                    </FieldCell>
                    <FieldCell label="Value (AED)">
                      <input
                        value={r.value}
                        onChange={(e) => { patch(r.key, { value: formatTyping(e.target.value) }); clearErr(`v${r.key}`); clearErr('rows'); }}
                        onBlur={() => r.value && patch(r.key, { value: parseAmount(r.value) ? formatAmount(parseAmount(r.value)) : '' })}
                        inputMode="decimal"
                        placeholder="0.00"
                        className={`${field} h-10 px-3 text-center font-black ${err(`v${r.key}`)}`}
                      />
                    </FieldCell>
                    <button type="button" onClick={() => setRows((p) => (p.length > 1 ? p.filter((x) => x.key !== r.key) : [newRow()]))} className="w-9 h-9 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center" title="Delete" aria-label="Delete">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3 bg-[#182E56] px-4 py-3">
                <span className="text-[10px] font-black uppercase tracking-[0.18em] text-[#C4A052]">Total</span>
                <span className="text-lg font-black text-white">AED {formatAmount(total)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
