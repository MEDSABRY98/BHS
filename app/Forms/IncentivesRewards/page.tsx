'use client';

// Incentives & Rewards: one form for several employees — fill the table, download the PDF and save it to the archive.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, Plus, RotateCcw, Trash2, Trophy } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import NiceSelect from '@/app/Reports/Scheduled/Components/NiceSelect';
import { formatAmount, formatDate, round2, uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext } from '../Shared/FormsArchiveTypes';
import { CURRENCIES, INCENTIVES_REWARDS_FORM_ID, amountWordsIn, currencyOf, rowsTotal, type IncentivesRewards } from './IncentivesRewardsTypes';

export default function IncentivesRewardsPage() {
  return (
    <FormShell<IncentivesRewards>
      formId={INCENTIVES_REWARDS_FORM_ID}
      title="Incentives & Rewards"
      icon={Trophy}
      maxWidth="max-w-[1280px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <IncentivesRewardsForm ctx={ctx} />}
      onDownload={async (r) => {
        const { generateIncentivesRewardsPdf } = await import('./IncentivesRewardsPdf');
        await generateIncentivesRewardsPdf(r.DATA);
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

type RowState = { key: number; name: string; department: string; amount: string; reason: string };
let rowKey = 0;
const newRow = (): RowState => ({ key: ++rowKey, name: '', department: '', amount: '', reason: '' });

function IncentivesRewardsForm({ ctx }: { ctx: FormEditorContext<IncentivesRewards> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA; // a saved form opened for edit
  const [date, setDate] = useState(init?.DATE || uaeToday());
  const [currency, setCurrency] = useState(init?.CURRENCY || 'AED');
  const [period, setPeriod] = useState(init?.PERIOD || '');
  const [rows, setRows] = useState<RowState[]>(() =>
    init?.ROWS?.length
      ? init.ROWS.map((r) => ({ key: ++rowKey, name: r.NAME, department: r.DEPARTMENT, amount: r.AMOUNT ? formatAmount(r.AMOUNT) : '', reason: r.REASON }))
      : [newRow(), newRow(), newRow()],
  );
  const [notes, setNotes] = useState(init?.NOTES || '');
  const [errors, setErrors] = useState<Record<string, boolean>>({});

  const total = round2(rows.reduce((s, r) => s + parseAmount(r.amount), 0));
  const clearErr = (k: string) => setErrors((p) => ({ ...p, [k]: false }));
  const err = (k: string) => (errors[k] ? '!border-red-400 !bg-red-50/40' : '');
  const patch = (key: number, p: Partial<RowState>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const reset = () => {
    setDate(uaeToday());
    setPeriod('');
    setCurrency('AED');
    setRows([newRow(), newRow(), newRow()]);
    setNotes('');
    setErrors({});
  };

  /** the filled form, or null (fields highlighted) */
  const read = (): IncentivesRewards | null => {
    const errs: Record<string, boolean> = {};
    if (!date) errs.date = true;
    // a row is "used" when anything is written in it; a used row needs a name and an amount
    const used = rows.filter((r) => r.name.trim() || r.department.trim() || r.amount.trim() || r.reason.trim());
    if (!used.length) errs.rows = true;
    used.forEach((r) => {
      if (!r.name.trim()) errs[`n${r.key}`] = true;
      if (!(parseAmount(r.amount) > 0)) errs[`a${r.key}`] = true;
    });
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error(errs.rows ? 'Add at least one employee' : 'Fill the highlighted fields');
      return null;
    }
    return {
      DATE: date,
      CURRENCY: currency,
      PERIOD: period.trim(),
      ROWS: used.map((r) => ({ NAME: r.name.trim(), DEPARTMENT: r.department.trim(), AMOUNT: parseAmount(r.amount), REASON: r.reason.trim() })),
      NOTES: notes.trim(),
    };
  };

  // Save (shell header button)
  useEffect(() => {
    ctx.registerSave(() => {
      const f = read();
      return (
        f && {
          TITLE: `Incentives & Rewards · ${f.ROWS.length} employee${f.ROWS.length === 1 ? '' : 's'}${f.PERIOD ? ` · ${f.PERIOD}` : ` · ${formatDate(f.DATE)}`}`,
          DOC_DATE: f.DATE,
          AMOUNT: rowsTotal(f.ROWS),
          DATA: f,
          afterSave: async () => {
            const { generateIncentivesRewardsPdf } = await import('./IncentivesRewardsPdf');
            await generateIncentivesRewardsPdf(f);
          },
        }
      );
    });
  });

  return (
    <div className="space-y-4">
      {actionsEl &&
        createPortal(
          <button
            type="button"
            onClick={reset}
            className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 flex items-center justify-center disabled:opacity-40"
            title="Clear"
            aria-label="Clear"
          >
            <RotateCcw className="w-4 h-4" />
          </button>,
          actionsEl,
        )}

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="h-1.5 bg-[#182E56]" />
        <div className="h-[2px] bg-[#C4A052]" />

        <div className="p-5 sm:p-7 space-y-6">
          {/* Date / Currency / Period */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className={`rounded-2xl bg-[#F5F7FB] border border-slate-100 px-4 py-3 block cursor-pointer focus-within:border-[#C4A052] focus-within:ring-4 focus-within:ring-[#C4A052]/15 transition-all ${err('date')}`}>
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 flex items-center gap-1.5">
                <CalendarDays className="w-3 h-3" /> Date
              </span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full bg-transparent text-base font-black text-slate-900 focus:outline-none" />
            </label>
            <div className="rounded-2xl bg-[#F5F7FB] border border-slate-100 px-4 py-3">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Currency</p>
              <div className="mt-1.5">
                <NiceSelect
                  value={currency}
                  onChange={setCurrency}
                  options={CURRENCIES.map((c) => ({ value: c.code, label: c.name, hint: c.code }))}
                />
              </div>
            </div>
            <label className="rounded-2xl bg-[#F5F7FB] border border-slate-100 px-4 py-3 block cursor-text focus-within:border-[#C4A052] focus-within:ring-4 focus-within:ring-[#C4A052]/15 transition-all">
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Period</span>
              <input value={period} onChange={(e) => setPeriod(e.target.value)} dir="auto" maxLength={60} placeholder="e.g. November 2026" className="mt-1 w-full bg-transparent text-base font-black text-slate-900 placeholder:text-slate-300 placeholder:font-semibold focus:outline-none" />
            </label>
          </div>

          {/* Employees table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className={`${labelCls} !mb-0`}>Employees *</label>
              <button
                type="button"
                onClick={() => {
                  setRows((p) => [...p, newRow()]);
                  clearErr('rows');
                }}
                className="h-8 px-3 rounded-lg bg-[#182E56] text-[#C4A052] text-xs font-black inline-flex items-center gap-1.5 hover:brightness-110"
              >
                <Plus className="w-3.5 h-3.5" /> Add Employee
              </button>
            </div>
            <div className={`rounded-2xl border border-slate-100 overflow-hidden ${errors.rows ? 'ring-2 ring-red-300' : ''}`}>
              <div className="hidden sm:grid grid-cols-[2rem_1.4fr_1fr_8rem_1.6fr_2.5rem] gap-2 bg-[#F5F7FB] px-3 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                <span>#</span>
                <span>Employee Name</span>
                <span>Job Title</span>
                <span className="text-center">Amount ({currency})</span>
                <span>Reason</span>
                <span />
              </div>
              {rows.map((r, i) => (
                <div key={r.key} className="grid grid-cols-1 sm:grid-cols-[2rem_1.4fr_1fr_8rem_1.6fr_2.5rem] gap-2 px-3 py-2 border-t border-slate-100 items-center">
                  <span className="hidden sm:block text-xs font-black text-slate-400">{i + 1}</span>
                  <input
                    value={r.name}
                    onChange={(e) => {
                      patch(r.key, { name: e.target.value });
                      clearErr(`n${r.key}`);
                      clearErr('rows');
                    }}
                    dir="auto"
                    maxLength={80}
                    placeholder="Employee name"
                    className={`${field} h-10 px-3 ${err(`n${r.key}`)}`}
                  />
                  <input value={r.department} onChange={(e) => patch(r.key, { department: e.target.value })} dir="auto" maxLength={60} placeholder="Job title" className={`${field} h-10 px-3`} />
                  <input
                    value={r.amount}
                    onChange={(e) => {
                      patch(r.key, { amount: formatTyping(e.target.value) });
                      clearErr(`a${r.key}`);
                      clearErr('rows');
                    }}
                    onBlur={() => r.amount && patch(r.key, { amount: parseAmount(r.amount) ? formatAmount(parseAmount(r.amount)) : '' })}
                    inputMode="decimal"
                    placeholder="0.00"
                    className={`${field} h-10 px-3 text-center font-black ${err(`a${r.key}`)}`}
                  />
                  <input value={r.reason} onChange={(e) => patch(r.key, { reason: e.target.value })} dir="auto" maxLength={200} placeholder="Reason (optional)" className={`${field} h-10 px-3`} />
                  <button
                    type="button"
                    onClick={() => setRows((p) => (p.length > 1 ? p.filter((x) => x.key !== r.key) : [newRow()]))}
                    className="w-9 h-9 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center"
                    title="Remove"
                    aria-label="Remove"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 bg-[#182E56] px-4 py-3">
                <span className="text-[10px] font-black uppercase tracking-[0.18em] text-[#C4A052]">Total</span>
                <span className="text-lg font-black text-white">{currency} {formatAmount(total)}</span>
              </div>
            </div>
            {total > 0 && <p className="mt-2 text-xs font-semibold italic text-slate-400">{amountWordsIn(total, currency)}</p>}
          </div>

          {/* Notes */}
          <div>
            <label className={labelCls}>Notes</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} dir="auto" maxLength={2000} placeholder="Optional — remarks, approval conditions…" className={`${field} px-4 py-3 leading-relaxed resize-y`} />
          </div>
        </div>
      </div>
    </div>
  );
}
