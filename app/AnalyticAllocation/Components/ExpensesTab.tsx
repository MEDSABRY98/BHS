'use client';

// Expenses: a card for every analytic account / project → its month cards (what was charged to it in that month).
// Amounts come from an Excel (months across the header, one account / project per row) or are typed by hand.

import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, CalendarDays, Download, FolderKanban, Loader2, Plus, Search, Tags, Trash2, Upload, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import NoData from '@/app/Components/DataState/NoDataTab';
import { deleteAnalyticExpense, deleteAnalyticExpenseItem, deleteAnalyticExpenseMonth, importAnalyticExpenses, saveAnalyticExpense } from '../Service/AnalyticService';
import { downloadAnalyticExpensesTemplate, readAnalyticExpensesExcel, type ParsedExpenseRow } from '../Utils/AnalyticExpensesImport';
import { byName, formatAmount, monthTitle, nameKey, round2, type AnalyticAccount, type AnalyticProject, type ExpenseEntry } from '../Utils/AnalyticTypes';
import { useModuleRights } from '@/app/Components/Auth/useModuleRights';

const BTN = 'h-10 w-10 inline-flex items-center justify-center rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition-all disabled:opacity-50';
const FIELD = 'h-11 px-4 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]';
const CARD = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';

type Kind = 'account' | 'project' | '';
interface Item { name: string; kind: Kind; entries: ExpenseEntry[]; total: number }

interface Props {
  expenses: ExpenseEntry[];
  accounts: AnalyticAccount[];
  projects: AnalyticProject[];
  onChange: (next: ExpenseEntry[]) => void;
  reload: () => Promise<void>;
}

const amountClass = (n: number) => (n < 0 ? 'text-rose-600' : n > 0 ? 'text-emerald-600' : 'text-slate-400');
const KindBadge = ({ kind }: { kind: Kind }) =>
  kind === 'account' ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[11px] font-bold"><Tags className="w-3 h-3" /> Account</span>
  ) : kind === 'project' ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[11px] font-bold"><FolderKanban className="w-3 h-3" /> Project</span>
  ) : (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[11px] font-bold">Not listed</span>
  );

export default function ExpensesTab({ expenses, accounts, projects, onChange, reload }: Props) {
  const rights = useModuleRights('analytic-allocation');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null); // nameKey
  // add / edit one month
  const [form, setForm] = useState<{ month: string; amount: string; editing: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ExpenseEntry | null>(null);
  // delete everything of one account / project
  const [itemDelete, setItemDelete] = useState<Item | null>(null);
  // delete a whole month (every account and project)
  const [monthOpen, setMonthOpen] = useState(false);
  const [monthPick, setMonthPick] = useState('');
  // Excel import
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [parsed, setParsed] = useState<{ rows: ParsedExpenseRow[]; file: string } | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set()); // index of rows left out
  const [fallbackMonth, setFallbackMonth] = useState('');
  const [importing, setImporting] = useState(false);

  const items = useMemo<Item[]>(() => {
    const byKey = new Map<string, Item>();
    projects.forEach((p) => byKey.set(nameKey(p.NAME), { name: p.NAME, kind: 'project', entries: [], total: 0 }));
    accounts.forEach((a) => byKey.set(nameKey(a.NAME), { name: a.NAME, kind: 'account', entries: [], total: 0 }));
    for (const e of expenses) {
      let it = byKey.get(nameKey(e.NAME));
      if (!it) {
        it = { name: e.NAME, kind: '', entries: [], total: 0 };
        byKey.set(nameKey(e.NAME), it);
      }
      it.entries.push(e);
      it.total = round2(it.total + e.AMOUNT);
    }
    byKey.forEach((it) => it.entries.sort((a, b) => (a.MONTH < b.MONTH ? 1 : -1)));
    return Array.from(byKey.values()).sort((a, b) => byName(a.name, b.name));
  }, [expenses, accounts, projects]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => !q || i.name.toLowerCase().includes(q));
  }, [items, search]);
  const current = selected ? items.find((i) => nameKey(i.name) === selected) || null : null;

  const put = (e: ExpenseEntry) => onChange([...expenses.filter((x) => !(nameKey(x.NAME) === nameKey(e.NAME) && x.MONTH === e.MONTH)), e]);

  const saveForm = async () => {
    if (!current || !form) return;
    const amount = Number(form.amount.replace(/,/g, ''));
    if (!/^\d{4}-\d{2}$/.test(form.month)) { toast.error('Choose the month'); return; }
    if (!form.amount.trim() || !Number.isFinite(amount)) { toast.error('Enter the amount'); return; }
    setSaving(true);
    try {
      put(await saveAnalyticExpense({ NAME: current.name, MONTH: form.month, AMOUNT: amount }));
      toast.success(`${monthTitle(form.month)} saved`);
      setForm(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    const before = expenses;
    onChange(expenses.filter((x) => x.ID !== target.ID));
    setConfirmDelete(null);
    setForm(null);
    try {
      await deleteAnalyticExpense(target.ID);
      toast.success(`${monthTitle(target.MONTH)} deleted`);
    } catch (e: any) {
      onChange(before);
      toast.error(e?.message || 'Could not delete');
    }
  };

  const removeItem = async () => {
    if (!itemDelete) return;
    const target = itemDelete;
    const before = expenses;
    const key = nameKey(target.name);
    onChange(expenses.filter((x) => nameKey(x.NAME) !== key));
    setItemDelete(null);
    setSelected(null);
    try {
      const n = await deleteAnalyticExpenseItem(target.entries.map((e) => e.NAME));
      toast.success(`${target.name} cleared (${n} amount${n === 1 ? '' : 's'})`);
    } catch (e: any) {
      onChange(before);
      toast.error(e?.message || 'Could not delete');
    }
  };

  const months = useMemo(() => {
    const m = new Map<string, { month: string; count: number; total: number }>();
    for (const e of expenses) {
      const x = m.get(e.MONTH) || { month: e.MONTH, count: 0, total: 0 };
      x.count += 1;
      x.total = round2(x.total + e.AMOUNT);
      m.set(e.MONTH, x);
    }
    return Array.from(m.values()).sort((a, b) => (a.month < b.month ? 1 : -1));
  }, [expenses]);
  const picked = months.find((m) => m.month === monthPick) || null;

  const removeMonth = async () => {
    if (!picked) return;
    const target = picked;
    const before = expenses;
    onChange(expenses.filter((x) => x.MONTH !== target.month));
    setMonthOpen(false);
    setMonthPick('');
    try {
      const n = await deleteAnalyticExpenseMonth(target.month);
      toast.success(`${monthTitle(target.month)} deleted (${n} amount${n === 1 ? '' : 's'})`);
    } catch (e: any) {
      onChange(before);
      toast.error(e?.message || 'Could not delete the month');
    }
  };

  // ── Excel ──
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setReading(true);
    try {
      const rows = await readAnalyticExpensesExcel(f);
      if (!rows.length) { toast.error('No rows with amounts were found in the file'); return; }
      setParsed({ rows, file: f.name });
      setSkip(new Set());
      setFallbackMonth('');
    } catch (e: any) {
      toast.error(e?.message || 'Could not read the file');
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const existing = useMemo(() => new Map(expenses.map((e) => [`${nameKey(e.NAME)}|${e.MONTH}`, e.AMOUNT])), [expenses]);
  const kindOf = useMemo(() => {
    const m = new Map<string, Kind>();
    projects.forEach((p) => m.set(nameKey(p.NAME), 'project'));
    accounts.forEach((a) => m.set(nameKey(a.NAME), 'account'));
    return m;
  }, [accounts, projects]);
  const prepared = useMemo(
    () =>
      (parsed?.rows || []).map((r, i) => {
        const month = r.month || fallbackMonth;
        const kind = kindOf.get(nameKey(r.name)) ?? '';
        const error = !r.name ? 'No name' : !Number.isFinite(r.amount) ? 'Amount is not a number' : !month ? 'Choose the month above' : '';
        const old = existing.get(`${nameKey(r.name)}|${month}`);
        return { i, r, month, kind, error, old };
      }),
    [parsed, fallbackMonth, kindOf, existing],
  );
  const needsMonth = (parsed?.rows || []).some((r) => !r.month);
  const ready = prepared.filter((p) => !p.error && !skip.has(p.i));

  const runImport = async () => {
    if (!ready.length) return;
    setImporting(true);
    try {
      const n = await importAnalyticExpenses(ready.map((p) => ({ name: p.r.name, month: p.month, amount: p.r.amount })));
      await reload();
      toast.success(`${n} amount${n === 1 ? '' : 's'} saved`);
      setParsed(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not import');
    } finally {
      setImporting(false);
    }
  };

  const toolbar = (
    <div className="flex items-center gap-2">
      {rights.canDelete && (
        <button onClick={() => { setMonthPick(''); setMonthOpen(true); }} disabled={!months.length} className={BTN} title="Delete a whole month" aria-label="Delete a whole month"><Trash2 className="h-4 w-4" /></button>
      )}
      <button onClick={() => void downloadAnalyticExpensesTemplate()} className={BTN} title="Download the template" aria-label="Download the template"><Download className="h-4 w-4" /></button>
      <button onClick={() => fileRef.current?.click()} disabled={reading} className={BTN} title="Upload an Excel" aria-label="Upload an Excel">
        {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
      </button>
      <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
    </div>
  );

  return (
    <div className="space-y-6">
      {!current ? (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Expenses</h1>
            {toolbar}
          </div>

          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search an account or project…" className={`${FIELD} w-full pl-10`} />
          </div>

          {!shown.length ? (
            <NoData title="NO ACCOUNTS OR PROJECTS" message="Add them in the Analytic Accounts and Projects tabs, or upload the Excel." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {shown.map((it) => (
                <div key={nameKey(it.name)} className="relative">
                <button onClick={() => setSelected(nameKey(it.name))} className={`${CARD} w-full text-left p-5 hover:border-slate-300 hover:shadow-md transition-all flex flex-col gap-3 cursor-pointer ${it.entries.length ? '' : 'opacity-60'}`}>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-black rounded-xl flex items-center justify-center text-[#D4AF37] shrink-0">{it.kind === 'project' ? <FolderKanban className="w-5 h-5" /> : <Tags className="w-5 h-5" />}</div>
                    <div className="min-w-0 flex-1">
                      <h3 className={`font-bold text-slate-900 truncate ${it.entries.length ? 'pr-9' : ''}`} dir="auto" title={it.name}>{it.name}</h3>
                      <div className="mt-1"><KindBadge kind={it.kind} /></div>
                    </div>
                  </div>
                  <div className="flex items-end justify-between">
                    <span className="text-xs font-semibold text-slate-400">{it.entries.length ? `${it.entries.length} month${it.entries.length === 1 ? '' : 's'} · last ${monthTitle(it.entries[0].MONTH)}` : 'No amounts yet'}</span>
                    {it.entries.length > 0 && <span className={`text-lg font-black tabular-nums ${amountClass(it.total)}`}>{formatAmount(it.total)}</span>}
                  </div>
                </button>
                {it.entries.length > 0 && rights.canDelete && (
                  <button onClick={() => setItemDelete(it)} className="absolute top-3 right-3 h-8 w-8 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer" title="Delete all its amounts" aria-label="Delete all its amounts">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button onClick={() => { setSelected(null); setForm(null); }} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer" title="Back">
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-3xl font-normal text-black tracking-tighter truncate" dir="auto">{current.name}</h1>
                <div className="mt-1 flex items-center gap-2"><KindBadge kind={current.kind} /><span className={`text-sm font-black tabular-nums ${amountClass(current.total)}`}>{formatAmount(current.total)}</span></div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setForm({ month: '', amount: '', editing: false })} className={BTN} title="Add a month" aria-label="Add a month"><Plus className="h-4 w-4" /></button>
              {rights.canDelete && (
                <button onClick={() => setItemDelete(current)} disabled={!current.entries.length} className={BTN} title="Delete all its amounts" aria-label="Delete all its amounts"><Trash2 className="h-4 w-4" /></button>
              )}
              {toolbar}
            </div>
          </div>

          {!current.entries.length ? (
            <NoData title="NO AMOUNTS YET" message="Press + to add a month, or upload the Excel." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-5">
              {current.entries.map((e) => (
                <button key={e.ID} onClick={() => setForm({ month: e.MONTH, amount: String(e.AMOUNT), editing: true })} className={`${CARD} p-5 text-left hover:border-slate-300 hover:shadow-md transition-all flex flex-col gap-3 cursor-pointer`}>
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 bg-black rounded-lg flex items-center justify-center text-[#D4AF37] shrink-0"><CalendarDays className="w-4 h-4" /></div>
                    <h3 className="font-bold text-slate-900">{monthTitle(e.MONTH)}</h3>
                  </div>
                  <span className={`text-2xl font-black tabular-nums ${amountClass(e.AMOUNT)}`}>{formatAmount(e.AMOUNT)}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* add / edit one month */}
      {form && current && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => !saving && setForm(null)}>
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-black text-slate-900 truncate" dir="auto">{current.name}</h3>
            <p className="text-xs font-semibold text-slate-400 mt-0.5">{form.editing ? monthTitle(form.month) : 'Add a month'}</p>
            <div className="mt-4 space-y-3">
              {!form.editing && <input type="month" value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} className={`${FIELD} w-full`} />}
              <input
                autoFocus
                inputMode="decimal"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && void saveForm()}
                placeholder="Amount (negative = a cost)"
                className={`${FIELD} w-full text-center`}
              />
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              {form.editing && rights.canDelete && (
                <button onClick={() => setConfirmDelete(current.entries.find((x) => x.MONTH === form.month) || null)} className="h-10 w-10 mr-auto rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 inline-flex items-center justify-center" title="Delete this month" aria-label="Delete this month">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button onClick={() => setForm(null)} disabled={saving} className="h-10 px-4 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button onClick={() => void saveForm()} disabled={saving} className="h-10 px-5 rounded-xl bg-black text-[#C4A052] text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setConfirmDelete(null)}>
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 text-center" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-black text-slate-900">Delete this month?</h3>
            <p className="text-sm font-medium text-slate-500 mt-2"><strong className="text-slate-800">{monthTitle(confirmDelete.MONTH)}</strong> ({formatAmount(confirmDelete.AMOUNT)}) of <span dir="auto">{confirmDelete.NAME}</span> will be deleted. This cannot be undone.</p>
            <div className="flex gap-2 mt-5">
              <button onClick={() => setConfirmDelete(null)}  className="flex-1 h-11 rounded-xl bg-slate-100 text-sm font-bold text-slate-600 hover:bg-slate-200">Cancel</button>
              <button onClick={() => void remove()}  className="flex-1 h-11 rounded-xl bg-rose-500 text-sm font-bold text-white hover:bg-rose-600 inline-flex items-center justify-center gap-2">
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* delete everything of one account / project */}
      {itemDelete && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setItemDelete(null)}>
          <div className="w-full max-w-md max-h-[85vh] bg-white rounded-3xl shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 pt-6 pb-3 text-center shrink-0">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center mb-3"><Trash2 className="w-6 h-6 text-rose-500" /></div>
              <h3 className="text-lg font-black text-slate-900">Delete all its amounts?</h3>
              <p className="mt-2 text-sm font-bold text-slate-800 break-words" dir="auto">{itemDelete.name}</p>
              <div className="mt-1.5 flex items-center justify-center gap-2"><KindBadge kind={itemDelete.kind} /></div>
              <p className="mt-3 text-sm font-medium text-slate-500">
                {itemDelete.entries.length} month{itemDelete.entries.length === 1 ? '' : 's'} · total <strong className={`tabular-nums ${amountClass(itemDelete.total)}`}>{formatAmount(itemDelete.total)}</strong>. This cannot be undone.
              </p>
            </div>
            <div className="px-6 pb-3 overflow-y-auto">
              <div className="rounded-xl border border-slate-100 divide-y divide-slate-100 text-sm">
                {itemDelete.entries.map((e) => (
                  <div key={e.ID} className="flex items-center justify-between px-3 py-2">
                    <span className="font-semibold text-slate-700">{monthTitle(e.MONTH)}</span>
                    <span className={`font-bold tabular-nums ${amountClass(e.AMOUNT)}`}>{formatAmount(e.AMOUNT)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex gap-2 px-6 py-4 shrink-0">
              <button onClick={() => setItemDelete(null)}  className="flex-1 h-11 rounded-xl bg-slate-100 text-sm font-bold text-slate-600 hover:bg-slate-200">Cancel</button>
              <button onClick={() => void removeItem()}  className="flex-1 h-11 rounded-xl bg-rose-500 text-sm font-bold text-white hover:bg-rose-600 inline-flex items-center justify-center gap-2">
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* delete a whole month */}
      {monthOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setMonthOpen(false)}>
          <div className="w-full max-w-md max-h-[85vh] bg-white rounded-3xl shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4 shrink-0">
              <div>
                <h3 className="text-lg font-black text-slate-900">Delete a whole month</h3>
                <p className="text-xs font-semibold text-slate-400 mt-0.5">Removes that month from every account and project, so you can upload it again.</p>
              </div>
              <button onClick={() => setMonthOpen(false)} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Close"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 py-4 overflow-y-auto space-y-2">
              {months.map((m) => (
                <button
                  key={m.month}
                  onClick={() => setMonthPick(m.month)}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer ${monthPick === m.month ? 'border-rose-300 bg-rose-50' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'}`}
                >
                  <span>
                    <span className="block font-bold text-slate-900">{monthTitle(m.month)}</span>
                    <span className="block text-xs font-semibold text-slate-400">{m.count} amount{m.count === 1 ? '' : 's'}</span>
                  </span>
                  <span className={`font-black tabular-nums ${amountClass(m.total)}`}>{formatAmount(m.total)}</span>
                </button>
              ))}
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3 shrink-0">
              <button onClick={() => setMonthOpen(false)}  className="h-10 px-4 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button onClick={() => void removeMonth()} disabled={!picked} className="h-10 px-5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-40">
                {picked ? `Delete ${monthTitle(picked.month)}` : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Excel preview */}
      {parsed && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => !importing && setParsed(null)}>
          <div className="w-full max-w-4xl max-h-[90vh] bg-white rounded-3xl shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <h3 className="text-lg font-black text-slate-900">Import expenses</h3>
                <p className="text-xs font-semibold text-slate-400 mt-0.5 truncate">{parsed.file} · {ready.length} of {prepared.length} will be saved · an existing month is replaced</p>
              </div>
              <button onClick={() => !importing && setParsed(null)} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Close"><X className="w-5 h-5" /></button>
            </div>
            {needsMonth && (
              <div className="px-6 pt-4 flex items-center gap-3">
                <span className="text-xs font-black uppercase tracking-wider text-slate-400">Month for the rows without one</span>
                <input type="month" value={fallbackMonth} onChange={(e) => setFallbackMonth(e.target.value)} className={`${FIELD} !h-10`} />
              </div>
            )}
            <div className="px-6 py-4 overflow-auto flex-1">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-900 text-white text-[11px] font-black uppercase tracking-wider text-center">
                    <th className="py-3 px-2 w-10 rounded-tl-xl">
                      <input type="checkbox" checked={prepared.filter((p) => !p.error).every((p) => !skip.has(p.i))} onChange={(e) => setSkip(e.target.checked ? new Set() : new Set(prepared.map((p) => p.i)))} />
                    </th>
                    <th className="py-3 px-2">Name</th>
                    <th className="py-3 px-2">Type</th>
                    <th className="py-3 px-2">Month</th>
                    <th className="py-3 px-2">Amount</th>
                    <th className="py-3 px-2 rounded-tr-xl">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-center">
                  {prepared.map((p) => (
                    <tr key={p.i} className={p.error || skip.has(p.i) ? 'opacity-50' : ''}>
                      <td className="py-2.5 px-2">
                        <input type="checkbox" disabled={!!p.error} checked={!p.error && !skip.has(p.i)} onChange={(e) => setSkip((s) => { const n = new Set(s); if (e.target.checked) n.delete(p.i); else n.add(p.i); return n; })} />
                      </td>
                      <td className="py-2.5 px-2 font-bold text-slate-800" dir="auto">{p.r.name || '-'}</td>
                      <td className="py-2.5 px-2"><KindBadge kind={p.kind} /></td>
                      <td className="py-2.5 px-2 text-slate-600 whitespace-nowrap">{p.month ? monthTitle(p.month) : '-'}</td>
                      <td className={`py-2.5 px-2 font-bold tabular-nums ${Number.isFinite(p.r.amount) ? amountClass(p.r.amount) : 'text-slate-400'}`}>{Number.isFinite(p.r.amount) ? formatAmount(p.r.amount) : '-'}</td>
                      <td className="py-2.5 px-2 text-xs font-bold">
                        {p.error ? <span className="text-rose-600">{p.error}</span> : p.old === undefined ? <span className="text-emerald-600">New</span> : Math.abs(p.old - p.r.amount) < 0.005 ? <span className="text-slate-400">Same</span> : <span className="text-amber-600">Replaces {formatAmount(p.old)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3 shrink-0">
              <button onClick={() => setParsed(null)} disabled={importing} className="h-10 px-4 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button onClick={() => void runImport()} disabled={!ready.length || importing} className="h-10 px-5 rounded-xl bg-black text-[#C4A052] text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-40">
                {importing && <Loader2 className="w-4 h-4 animate-spin" />} Import {ready.length}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
