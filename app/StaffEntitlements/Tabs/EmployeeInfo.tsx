'use client';

import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import NiceSelect from '@/app/Reports/Scheduled/Components/NiceSelect';
import type { EmployeeInput } from '../Service/StaffEntitlementsService';
import { DEPTS, type Dept, type LeaveBreak, type StaffEmployee, type StaffEntSettings } from '../Utils/StaffEntitlementsTypes';

const CARD = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] p-5';
const INPUT = 'w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]';
// from, to, reason, delete
const BREAK_ROW = 'grid grid-cols-2 md:grid-cols-[1fr_1fr_2fr_40px] gap-4 items-end';

export interface Draft {
  id?: string;
  code: string;
  name: string;
  dept: Dept;
  join: string;
  full: string;
  basic: string;
  from: string;
  last: string;
  notes: string;
  breaks: LeaveBreak[];
}

export const blank = (s: StaffEntSettings): Draft => ({ code: '', name: '', dept: 'Operations', join: '', full: '', basic: '', from: s.companyStart, last: '', notes: '', breaks: [] });
export const toDraft = (e: StaffEmployee): Draft => ({ id: e.id, code: e.code, name: e.name, dept: e.dept, join: e.join, full: String(e.full), basic: String(e.basic), from: e.from, last: e.last, notes: e.notes, breaks: e.breaks });
export const toInput = (d: Draft): EmployeeInput => ({ ...d, full: Number(d.full), basic: Number(d.basic) });

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-black text-slate-500 uppercase mb-1">{label}</span>
      {children}
    </label>
  );
}

/** The Information tab of one employee: the data and the periods with no leave allowance. */
export default function EmployeeInfo({ draft, setDraft, breaksReady }: { draft: Draft; setDraft: Dispatch<SetStateAction<Draft | null>>; breaksReady: boolean }) {
  const set = (k: keyof Draft, v: string) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const setBreaks = (breaks: LeaveBreak[]) => setDraft((d) => (d ? { ...d, breaks } : d));
  const setBreak = (i: number, k: keyof LeaveBreak, v: string) => setBreaks(draft.breaks.map((b, n) => (n === i ? { ...b, [k]: v } : b)));

  return (
    <div className="space-y-5">
      <div className={`${CARD} grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4`}>
        <Field label="Code"><input className={INPUT} value={draft.code} onChange={(e) => set('code', e.target.value)} /></Field>
        <Field label="Name"><input className={INPUT} value={draft.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Department">
          <NiceSelect value={draft.dept} onChange={(v) => set('dept', v)} options={DEPTS.map((d) => ({ value: d, label: d }))} />
        </Field>
        <Field label="Date of joining"><input type="date" className={INPUT} value={draft.join} onChange={(e) => set('join', e.target.value)} /></Field>
        <Field label="Full salary"><input type="number" step="0.01" className={INPUT} value={draft.full} onChange={(e) => set('full', e.target.value)} /></Field>
        <Field label="Basic salary"><input type="number" step="0.01" className={INPUT} value={draft.basic} onChange={(e) => set('basic', e.target.value)} /></Field>
        <Field label="Accrual from"><input type="date" className={INPUT} value={draft.from} onChange={(e) => set('from', e.target.value)} /></Field>
        <Field label="Last working day"><input type="date" className={INPUT} value={draft.last} onChange={(e) => set('last', e.target.value)} /></Field>
        <div className="sm:col-span-2 lg:col-span-4"><Field label="Notes"><input className={INPUT} value={draft.notes} onChange={(e) => set('notes', e.target.value)} /></Field></div>
      </div>

      <div className={`${CARD} space-y-4`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-black text-slate-900">No Leave Allowance Periods</h3>
          <button type="button" onClick={() => setBreaks([...draft.breaks, { from: '', to: '', note: '' }])} disabled={!breaksReady} title="Add period" aria-label="Add period" className="w-10 h-10 shrink-0 flex items-center justify-center rounded-xl bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40">
            <Plus className="w-4 h-4" />
          </button>
        </div>
        {!breaksReady ? (
          <p className="text-sm font-bold text-amber-700">The database needs the LEAVE_BREAKS column before periods can be added.</p>
        ) : draft.breaks.length === 0 ? (
          <p className="text-sm text-slate-400">No periods.</p>
        ) : (
          draft.breaks.map((b, i) => (
            <div key={i} className={BREAK_ROW}>
              <Field label="From"><input type="date" className={INPUT} value={b.from} onChange={(e) => setBreak(i, 'from', e.target.value)} /></Field>
              <Field label="To"><input type="date" className={INPUT} value={b.to} min={b.from || undefined} onChange={(e) => setBreak(i, 'to', e.target.value)} /></Field>
              <Field label="Reason"><input className={INPUT} value={b.note} onChange={(e) => setBreak(i, 'note', e.target.value)} /></Field>
              <button type="button" onClick={() => setBreaks(draft.breaks.filter((_, n) => n !== i))} title="Remove period" aria-label="Remove period" className="w-10 h-10 flex items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
