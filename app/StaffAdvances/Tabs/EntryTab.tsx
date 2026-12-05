'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { FileSpreadsheet, FileUp, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { toast } from '@/app/Components/Notification';
import { addStaffAdvanceLines } from '../Service/StaffAdvancesService';
import { downloadStaffAdvancesTemplate, readStaffAdvancesExcel, type ImportResult } from '../Utils/StaffAdvancesImport';
import Dropdown from '../Utils/Dropdown';
import { CATEGORIES, fmtDate, money, round2, type AdvData, type AdvLineInput } from '../Utils/StaffAdvancesTypes';

const CARD = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';
const TH = 'px-3 py-3 text-center text-[11px] font-black uppercase tracking-wider';
const INPUT = 'w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]';
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

type Row = { key: number; employee: string; date: string; reference: string; category: string; description: string; amount: string };

export default function EntryTab({ data, onChanged }: { data: AdvData; onChanged: () => void }) {
  const employees = useMemo(() => Array.from(new Set(data.lines.map((l) => l.employee))).sort((a, b) => a.localeCompare(b)), [data.lines]);

  // ── Excel import ──
  const fileRef = useRef<HTMLInputElement>(null);
  const [imp, setImp] = useState<ImportResult | null>(null);
  const [impName, setImpName] = useState('');
  const [reading, setReading] = useState(false);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setReading(true);
    setImp(null);
    try {
      setImp(await readStaffAdvancesExcel(f));
      setImpName(f.name);
    } catch (e: any) {
      toast.error(e?.message || 'Could not read the file.');
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // ── manual lines: "Add" opens a popup, every added line is a card, then Save sends them all ──
  const seq = useRef(1);
  const blank = (): Row => ({ key: 0, employee: '', date: today(), reference: '', category: CATEGORIES[0], description: '', amount: '' });
  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Row | null>(null); // the popup form (key 0 = new line)
  const [saving, setSaving] = useState(false);
  const setDraftField = (patch: Partial<Row>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const commitDraft = () => {
    if (!draft) return;
    const amount = Number(draft.amount);
    if (!draft.employee.trim()) return void toast.error('Enter the employee.');
    if (!draft.date) return void toast.error('Choose the date.');
    if (!Number.isFinite(amount) || amount === 0) return void toast.error('Enter the amount.');
    if (draft.key === 0) setRows((p) => [...p, { ...draft, key: seq.current++ }]);
    else setRows((p) => p.map((r) => (r.key === draft.key ? draft : r)));
    setDraft(null);
  };

  // one Save for everything on the page: the uploaded file and the manual lines together
  const saveAll = async () => {
    const manual: AdvLineInput[] = rows.map((r) => ({
      employee: r.employee,
      date: r.date,
      reference: r.reference,
      category: r.category,
      description: r.description,
      amount: Number(r.amount),
    }));
    const lines = [...(imp?.lines ?? []), ...manual];
    if (lines.length === 0) {
      toast.error('Add a file or at least one line first.');
      return;
    }
    setSaving(true);
    const res = await addStaffAdvanceLines(lines);
    setSaving(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(`${res.added} lines added${res.skipped ? `, ${res.skipped} already existed` : ''}.`);
    setImp(null);
    setRows([]);
    onChanged();
  };

  const impTotal = imp ? round2(imp.lines.reduce((s, l) => s + l.amount, 0)) : 0;
  const impEmployees = imp ? new Set(imp.lines.map((l) => l.employee)).size : 0;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Entry</h2>
        <button
          onClick={() => void saveAll()}
          disabled={saving || (!imp && rows.length === 0)}
          className="h-10 w-10 shrink-0 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group disabled:opacity-40 disabled:cursor-not-allowed"
          title="Save"
          aria-label="Save"
        >
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5 transition-transform group-hover:scale-110" />}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      {/* Excel */}
      <div className={`${CARD} p-5 space-y-4`}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-black text-slate-900">Upload from Excel</h3>
          </div>
          <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          <div className="flex items-center gap-2">
            <button onClick={() => void downloadStaffAdvancesTemplate()} className="h-10 w-10 shrink-0 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group" title="Download Excel template" aria-label="Download Excel template">
              <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />
            </button>
            <button onClick={() => fileRef.current?.click()} disabled={reading} className="inline-flex items-center gap-2 px-4 h-10 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition-all disabled:opacity-50">
              {reading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />} Choose File
            </button>
          </div>
        </div>

      </div>

      {/* Manual */}
      <div className={`${CARD} p-5 space-y-4`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-black text-slate-900">Add manually</h3>
          <button
            onClick={() => setDraft({ ...blank(), employee: rows[rows.length - 1]?.employee || '', date: rows[rows.length - 1]?.date || today() })}
            className="inline-flex items-center gap-2 px-4 h-10 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition-all"
          >
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>

      </div>
      </div>

      {(rows.length > 0 || imp) && (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,300px))] gap-4">
            {imp && (
              <div className="rounded-2xl border border-slate-200/60 bg-white shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] p-4 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-black text-slate-900 leading-snug break-all">{impName}</p>
                  <button onClick={() => setImp(null)} className="p-1 rounded-lg text-slate-300 hover:text-rose-500 hover:bg-rose-50" title="Remove">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="mt-1 text-[11px] font-bold text-slate-400">
                  {imp.lines.length} lines · {impEmployees} employees · {imp.sheet}
                  {imp.ignored > 0 && <span className="text-amber-600"> · {imp.ignored} ignored</span>}
                </p>
                <p className="mt-2 text-base font-black text-[#B8860B] font-mono tabular-nums">{money(impTotal)} AED</p>
              </div>
            )}
            {rows.map((r) => (
              <div key={r.key} onClick={() => setDraft(r)} className="group cursor-pointer rounded-2xl border border-slate-200/60 bg-white shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] p-4 hover:border-[#D4AF37]/50 hover:shadow-md transition-all">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-black text-slate-900 leading-snug">{r.employee}</p>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setRows((p) => p.filter((x) => x.key !== r.key));
                    }}
                    className="p-1 rounded-lg text-slate-300 hover:text-rose-500 hover:bg-rose-50"
                    title="Remove"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="mt-1 text-[11px] font-bold text-slate-400">{fmtDate(r.date)} · {r.category}{r.reference ? ` · ${r.reference}` : ''}</p>
                {r.description && <p className="mt-1.5 text-xs text-slate-500 line-clamp-2">{r.description}</p>}
                <p className="mt-2 text-base font-black text-[#B8860B] font-mono tabular-nums">{money(Number(r.amount))} AED</p>
              </div>
            ))}
          </div>
          {rows.length > 0 && (
            <p className="text-sm font-bold text-slate-500">
              {rows.length} manual line{rows.length === 1 ? '' : 's'} · total <span className="font-mono text-slate-900">{money(round2(rows.reduce((t, r) => t + Number(r.amount), 0)))}</span>
            </p>
          )}
        </>
      )}

      {rows.length === 0 && !imp && <NoData title="No lines added" />}

      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && setDraft(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="text-lg font-black text-slate-900">{draft.key === 0 ? 'New Line' : 'Edit Line'}</h2>
              <button onClick={() => setDraft(null)} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              <Field label="Employee"><Dropdown value={draft.employee} onChange={(v) => setDraftField({ employee: v })} options={employees} placeholder="Employee" allowCustom autoFocus /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Date"><input type="date" value={draft.date} onChange={(e) => setDraftField({ date: e.target.value })} className={INPUT} /></Field>
                <Field label="Reference"><input value={draft.reference} onChange={(e) => setDraftField({ reference: e.target.value })} className={INPUT} placeholder="JV/…" /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Category">
                  <Dropdown value={draft.category} onChange={(v) => setDraftField({ category: v })} options={CATEGORIES} searchable />
                </Field>
                <Field label="Amount"><input inputMode="decimal" value={draft.amount} onChange={(e) => setDraftField({ amount: e.target.value.replace(/[^\d.-]/g, '') })} className={`${INPUT} text-center font-mono`} placeholder="0" /></Field>
              </div>
              <Field label="Description"><textarea value={draft.description} onChange={(e) => setDraftField({ description: e.target.value })} rows={3} className={`${INPUT} resize-none`} placeholder="Description" /></Field>
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50/60">
              <button onClick={() => setDraft(null)} className="px-4 h-10 rounded-xl text-sm font-bold text-slate-500 bg-slate-100 hover:bg-slate-200">Cancel</button>
              <button onClick={commitDraft} className="inline-flex items-center gap-2 px-5 h-10 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800">
                <Plus className="w-4 h-4" /> {draft.key === 0 ? 'Add' : 'Update'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 text-[11px] font-black uppercase tracking-wider text-slate-400">
      {label}
      {children}
    </div>
  );
}
