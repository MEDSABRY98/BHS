'use client';

// Monthly Accrual: accrued expenses of a month — category, expense, amount per line. Download the PDF and save it to the archive.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronUp, Copy, Loader2, Plus, RotateCcw, Trash2, CalendarClock } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import { formatAmount, round2, uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext, FormRecord } from '../Shared/FormsArchiveTypes';
import { listFormRecords } from '../Shared/FormsArchiveService';
import { MONTHLY_ACCRUAL_FORM_ID, monthLabel, rowsTotal, type MonthlyAccrual } from './MonthlyAccrualTypes';
import FieldCell from '@/app/Responsive/FieldCell';

export default function MonthlyAccrualPage() {
  return (
    <FormShell<MonthlyAccrual>
      formId={MONTHLY_ACCRUAL_FORM_ID}
      title="Monthly Accrual"
      icon={CalendarClock}
      maxWidth="max-w-[1280px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <MonthlyAccrualForm ctx={ctx} />}
      onDownload={async (r) => {
        const { generateMonthlyAccrualPdf } = await import('./MonthlyAccrualPdf');
        await generateMonthlyAccrualPdf(r.DATA);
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
const GRID = 'grid grid-cols-[4.5rem_2rem_1fr_1fr_9rem_2.5rem] gap-2';

type RowState = { key: number; category: string; expense: string; amount: string };
let rowKey = 0;
const newRow = (): RowState => ({ key: ++rowKey, category: '', expense: '', amount: '' });

function MonthlyAccrualForm({ ctx }: { ctx: FormEditorContext<MonthlyAccrual> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA;
  const [month, setMonth] = useState(init?.MONTH || uaeToday().slice(0, 7));
  const [rows, setRows] = useState<RowState[]>(() =>
    init?.ROWS?.length
      ? init.ROWS.map((r) => ({ key: ++rowKey, category: r.CATEGORY, expense: r.EXPENSE, amount: r.AMOUNT ? formatAmount(r.AMOUNT) : '' }))
      : [newRow(), newRow(), newRow()],
  );
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  // copy the lines of the month before the selected one (then edit)
  const [copyLoading, setCopyLoading] = useState(false);
  const prevMonth = (ym: string) => {
    const [y, m] = ym.split('-').map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  };
  const copyPrevious = async () => {
    if (!/^\d{4}-\d{2}$/.test(month)) {
      setErrors((p) => ({ ...p, month: true }));
      return;
    }
    const prev = prevMonth(month);
    setCopyLoading(true);
    try {
      const list = (await listFormRecords(MONTHLY_ACCRUAL_FORM_ID)) as FormRecord<MonthlyAccrual>[];
      const rec = list.filter((x) => x.DATA?.MONTH === prev && x.DATA?.ROWS?.length).sort((x, y) => String(y.CREATED_AT).localeCompare(String(x.CREATED_AT)))[0];
      if (!rec) {
        toast.error(`No saved form for ${monthLabel(prev)}`);
        return;
      }
      setRows(rec.DATA.ROWS.map((x) => ({ key: ++rowKey, category: x.CATEGORY, expense: x.EXPENSE, amount: x.AMOUNT ? formatAmount(x.AMOUNT) : '' })));
      setErrors({});
      toast.success(`Copied from ${monthLabel(prev)}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not load the saved forms');
    } finally {
      setCopyLoading(false);
    }
  };

  const total = round2(rows.reduce((s, r) => s + parseAmount(r.amount), 0));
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

  const reset = () => {
    setMonth(uaeToday().slice(0, 7));
    setRows([newRow(), newRow(), newRow()]);
    setErrors({});
  };

  const read = (): MonthlyAccrual | null => {
    const errs: Record<string, boolean> = {};
    if (!/^\d{4}-\d{2}$/.test(month)) errs.month = true;
    const used = rows.filter((r) => r.category.trim() || r.expense.trim() || r.amount.trim());
    if (!used.length) errs.rows = true;
    used.forEach((r) => {
      if (!r.category.trim()) errs[`c${r.key}`] = true;
      if (!(parseAmount(r.amount) > 0)) errs[`a${r.key}`] = true;
    });
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error(errs.rows ? 'Add at least one expense' : 'Fill the highlighted fields');
      return null;
    }
    return { MONTH: month, ROWS: used.map((r) => ({ CATEGORY: r.category.trim(), EXPENSE: r.expense.trim(), AMOUNT: parseAmount(r.amount) })) };
  };

  useEffect(() => {
    ctx.registerSave(() => {
      const f = read();
      return (
        f && {
          TITLE: `Monthly Accrual · ${monthLabel(f.MONTH)}`,
          DOC_DATE: `${f.MONTH}-01`,
          AMOUNT: rowsTotal(f.ROWS),
          DATA: f,
          afterSave: async () => {
            const { generateMonthlyAccrualPdf } = await import('./MonthlyAccrualPdf');
            await generateMonthlyAccrualPdf(f);
          },
        }
      );
    });
  });

  return (
    <div className="space-y-4">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
          <label className={`rounded-2xl bg-[#F5F7FB] border border-slate-100 px-4 py-3 block cursor-pointer focus-within:border-[#C4A052] focus-within:ring-4 focus-within:ring-[#C4A052]/15 transition-all ${err('month')}`}>
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 flex items-center gap-1.5">
              <CalendarDays className="w-3 h-3" /> Month
            </span>
            <input type="month" value={month} onChange={(e) => { setMonth(e.target.value); clearErr('month'); }} className="mt-1 w-full bg-transparent text-base font-black text-slate-900 focus:outline-none" />
          </label>
          <button type="button" onClick={() => void copyPrevious()} disabled={copyLoading} className="min-h-[62px] w-full justify-center px-4 rounded-2xl border border-slate-200 bg-white text-sm font-black text-slate-600 hover:bg-slate-50 disabled:opacity-60 inline-flex items-center gap-2">
            {copyLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />} From previous month
          </button>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Accrued Expenses *</span>
              <button
                type="button"
                onClick={() => { setRows((p) => [...p, newRow()]); clearErr('rows'); }}
                className="h-8 px-3 rounded-lg bg-[#182E56] text-[#C4A052] text-xs font-black inline-flex items-center gap-1.5 hover:brightness-110"
              >
                <Plus className="w-3.5 h-3.5" /> Add Line
              </button>
            </div>
            <div className={`rounded-2xl border border-slate-100 overflow-hidden ${errors.rows ? 'ring-2 ring-red-300' : ''}`}>
              <div className={`${GRID} max-sm:hidden bg-[#F5F7FB] px-3 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 text-center`}>
                <span>Move</span>
                <span>#</span>
                <span>Category</span>
                <span>Expense</span>
                <span>Amount (AED)</span>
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
                  <FieldCell label="Category">
                    <input value={r.category} onChange={(e) => { patch(r.key, { category: e.target.value }); clearErr(`c${r.key}`); clearErr('rows'); }} dir="auto" maxLength={80} placeholder="Category" className={`${field} h-10 px-3 text-center ${err(`c${r.key}`)}`} />
                  </FieldCell>
                  <FieldCell label="Expense">
                    <input value={r.expense} onChange={(e) => patch(r.key, { expense: e.target.value })} dir="auto" maxLength={120} placeholder="Expense" className={`${field} h-10 px-3 text-center`} />
                  </FieldCell>
                  <FieldCell label="Amount (AED)">
                    <input
                      value={r.amount}
                      onChange={(e) => { patch(r.key, { amount: formatTyping(e.target.value) }); clearErr(`a${r.key}`); clearErr('rows'); }}
                      onBlur={() => r.amount && patch(r.key, { amount: parseAmount(r.amount) ? formatAmount(parseAmount(r.amount)) : '' })}
                      inputMode="decimal"
                      placeholder="0.00"
                      className={`${field} h-10 px-3 text-center font-black ${err(`a${r.key}`)}`}
                    />
                  </FieldCell>
                  <button type="button" onClick={() => setRows((p) => (p.length > 1 ? p.filter((x) => x.key !== r.key) : [newRow()]))} className="w-9 h-9 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center" title="Delete" aria-label="Delete">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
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
