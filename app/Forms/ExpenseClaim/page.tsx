'use client';

// Expense Claim: expenses paid by a sales rep / driver — per invoice: date, amount, account.
// The PDF groups the invoices by account. Download the PDF and save it to the archive.
// Analysis tab: charts / tables of the saved claims (accounts, employees, beneficiaries, months).

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronUp, Plus, ReceiptText, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import { formatAmount, formatDate, round2, uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext } from '../Shared/FormsArchiveTypes';
import { EXPENSE_CLAIM_FORM_ID, linesTotal, type ExpenseClaim } from './ExpenseClaimTypes';
import ExpenseClaimAnalysis from './ExpenseClaimAnalysis';
import ReplenishmentButton from './ReplenishmentButton';
import FieldCell from '@/app/Responsive/FieldCell';

export default function ExpenseClaimPage() {
  return (
    <FormShell<ExpenseClaim>
      formId={EXPENSE_CLAIM_FORM_ID}
      title="Expense Claim"
      icon={ReceiptText}
      maxWidth="max-w-[1280px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <ExpenseClaimForm ctx={ctx} />}
      renderAnalysis={(records) => <ExpenseClaimAnalysis records={records} />}
      archiveShowTotal
      archiveSelectionActions={(selected) => <ReplenishmentButton records={selected} />}
      onDownload={async (r) => {
        const { generateExpenseClaimPdf } = await import('./ExpenseClaimPdf');
        await generateExpenseClaimPdf(r.DATA, r.REF_NO);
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
const GRID = 'grid grid-cols-[4.5rem_2rem_9.5rem_9rem_1fr_1.4fr_2.5rem] gap-2';

// beneficiary: not asked any more; an old claim keeps its value when the admin edits it
type RowState = { key: number; date: string; amount: string; beneficiary: string; account: string; memo: string };
let rowKey = 0;
/** Rows grouped by account (A→Z, same as the PDF), invoice date inside each account; rows without an account stay last, undated rows last in their account. */
const sortRows = (rows: RowState[]): RowState[] => {
  const acc = (r: RowState) => r.account.trim().replace(/\s+/g, ' ').toLowerCase();
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const x = acc(a.r), y = acc(b.r);
      if (!x !== !y) return x ? -1 : 1;
      return x.localeCompare(y) || (a.r.date || '9999-99-99').localeCompare(b.r.date || '9999-99-99') || a.i - b.i;
    })
    .map((x) => x.r);
};
const newRow = (): RowState => ({ key: ++rowKey, date: '', amount: '', beneficiary: '', account: '', memo: '' });

function ExpenseClaimForm({ ctx }: { ctx: FormEditorContext<ExpenseClaim> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA;
  const [date, setDate] = useState(init?.DATE || uaeToday());
  const [employee, setEmployee] = useState(init?.EMPLOYEE_NAME || '');
  const [note, setNote] = useState(init?.NOTE || '');
  const [rows, setRows] = useState<RowState[]>(() =>
    init?.LINES?.length
      ? sortRows(init.LINES.map((l) => ({ key: ++rowKey, date: l.INVOICE_DATE, amount: l.AMOUNT ? formatAmount(l.AMOUNT) : '', beneficiary: l.BENEFICIARY || '', account: l.ACCOUNT, memo: l.MEMO || '' })))
      : [newRow(), newRow(), newRow()],
  );
  const [errors, setErrors] = useState<Record<string, boolean>>({});

  const total = round2(rows.reduce((s, r) => s + parseAmount(r.amount), 0));
  // accounts already typed in this claim, offered as suggestions so the same account is spelled the same way
  const accounts = Array.from(new Set(rows.map((r) => r.account.trim()).filter(Boolean)));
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
    setDate(uaeToday());
    setEmployee('');
    setNote('');
    setRows([newRow(), newRow(), newRow()]);
    setErrors({});
  };

  const read = (): ExpenseClaim | null => {
    const errs: Record<string, boolean> = {};
    if (!date) errs.date = true;
    if (!employee.trim()) errs.employee = true;
    const used = rows.filter((r) => r.date || r.amount.trim() || r.account.trim() || r.memo.trim());
    if (!used.length) errs.rows = true;
    used.forEach((r) => {
      if (!r.date) errs[`d${r.key}`] = true;
      if (!(parseAmount(r.amount) > 0)) errs[`a${r.key}`] = true;
      if (!r.account.trim()) errs[`c${r.key}`] = true;
    });
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error(errs.rows ? 'Add at least one invoice' : 'Fill the highlighted fields');
      return null;
    }
    return {
      DATE: date,
      EMPLOYEE_NAME: employee.trim(),
      NOTE: note.trim(),
      LINES: sortRows(used).map((r) => ({ INVOICE_DATE: r.date, AMOUNT: parseAmount(r.amount), ACCOUNT: r.account.trim(), ...(r.memo.trim() ? { MEMO: r.memo.trim() } : {}), ...(r.beneficiary.trim() ? { BENEFICIARY: r.beneficiary.trim() } : {}) })),
    };
  };

  useEffect(() => {
    ctx.registerSave(() => {
      const f = read();
      return (
        f && {
          TITLE: `${f.EMPLOYEE_NAME} · ${formatDate(f.DATE)}`,
          DOC_DATE: f.DATE,
          AMOUNT: linesTotal(f.LINES),
          DATA: f,
          afterSave: async (saved) => {
            const { generateExpenseClaimPdf } = await import('./ExpenseClaimPdf');
            await generateExpenseClaimPdf(f, saved.REF_NO);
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
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
            <label className={`sm:col-span-2 rounded-2xl bg-[#F5F7FB] border border-slate-100 px-4 py-3 block cursor-pointer focus-within:border-[#C4A052] focus-within:ring-4 focus-within:ring-[#C4A052]/15 transition-all ${err('date')}`}>
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 flex items-center gap-1.5">
                <CalendarDays className="w-3 h-3" /> Claim Date
              </span>
              <input type="date" value={date} onChange={(e) => { setDate(e.target.value); clearErr('date'); }} className="mt-1 w-full bg-transparent text-base font-black text-slate-900 focus:outline-none" />
            </label>
            <div className="sm:col-span-2">
              <label className={labelCls}>Employee Name *</label>
              <input value={employee} onChange={(e) => { setEmployee(e.target.value); clearErr('employee'); }} dir="auto" maxLength={120} placeholder="Employee name" className={`${field} h-[62px] px-4 text-base ${err('employee')}`} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Note</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} dir="auto" maxLength={160} placeholder="Optional note" className={`${field} h-[62px] px-4 text-base`} />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Invoices *</span>
              <button
                type="button"
                onClick={() => { setRows((p) => [...p, newRow()]); clearErr('rows'); }}
                className="h-8 px-3 rounded-lg bg-[#182E56] text-[#C4A052] text-xs font-black inline-flex items-center gap-1.5 hover:brightness-110"
              >
                <Plus className="w-3.5 h-3.5" /> Add Line
              </button>
            </div>
            <div className={`rounded-2xl border border-slate-100 overflow-x-auto ${errors.rows ? 'ring-2 ring-red-300' : ''}`}>
              <div className="min-w-[900px]">
                <div className={`${GRID} max-sm:hidden bg-[#F5F7FB] px-3 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 text-center`}>
                  <span>Move</span>
                  <span>#</span>
                  <span>Invoice Date</span>
                  <span>Amount (AED)</span>
                  <span>Account</span>
                  <span>Memo</span>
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
                    <FieldCell label="Invoice Date">
                      <input type="date" value={r.date} onChange={(e) => { patch(r.key, { date: e.target.value }); clearErr(`d${r.key}`); clearErr('rows'); }} onBlur={() => r.account.trim() && setRows((p) => sortRows(p))} className={`${field} h-10 px-2 text-center ${err(`d${r.key}`)}`} />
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
                    <FieldCell label="Account">
                      <input list="claim-accounts" value={r.account} onBlur={() => setRows((p) => sortRows(p))} onChange={(e) => { patch(r.key, { account: e.target.value }); clearErr(`c${r.key}`); clearErr('rows'); }} dir="auto" maxLength={120} placeholder="Account" className={`${field} h-10 px-3 text-center ${err(`c${r.key}`)}`} />
                    </FieldCell>
                    <FieldCell label="Memo">
                      <input value={r.memo} onChange={(e) => patch(r.key, { memo: e.target.value })} dir="auto" maxLength={200} placeholder="Memo" className={`${field} h-10 px-3 text-center`} />
                    </FieldCell>
                    <button type="button" onClick={() => setRows((p) => (p.length > 1 ? p.filter((x) => x.key !== r.key) : [newRow()]))} className="w-9 h-9 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center" title="Delete" aria-label="Delete">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <datalist id="claim-accounts">
                  {accounts.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
                <div className="flex items-center justify-between gap-3 bg-[#182E56] px-4 py-3">
                  <span className="text-[10px] font-black uppercase tracking-[0.18em] text-[#C4A052]">Total</span>
                  <span className="text-lg font-black text-white">AED {formatAmount(total)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
