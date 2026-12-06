'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { X, CalendarPlus, Check, ChevronRight, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { deleteFinSalesExpenseMonth, getFinSalesExpenses, saveFinSalesExpenses } from '@/app/FinancialSales/Service/FinSalesExpensesService';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabLoader from '@/app/Components/Loading/TabLoader';
import { toast } from '@/app/Components/Notification';
import { f2 } from '@/app/FinancialSales/Utils/FinSalesCalculations';
import { PAGE, PageHeader } from '@/app/FinancialSales/Components/FinSalesUi';
import Dropdown from '@/app/FinancialSales/Components/FinSalesDropdown';
import { useFinSales } from '@/app/FinancialSales/Context/FinSalesContext';

type Line = { key: number; name: string; category: string; amount: string };
type Card = { month: string; lines: Line[]; savedSig: string | null };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthTitle = (k: string) => `${MONTHS[Number(k.slice(5, 7)) - 1] ?? k} ${k.slice(0, 4)}`;
const amt = (v: string) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const sigOf = (lines: Line[]) => JSON.stringify(lines.filter((l) => l.name.trim() || amt(l.amount)).map((l) => [l.name.trim(), l.category, amt(l.amount)]));
/** old lines were water-only and carry no category */
const LEGACY_CATEGORY = 'Drinking Water';
const cardTotal = (c: Card) => c.lines.reduce((s, l) => s + amt(l.amount), 0);
const INPUT = 'px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]';

/** Expenses: one card per month, each with free lines (expense name + the category it is charged to + amount). They are taken off that category and its products (Gross Profit). */
export default function ExpensesTab() {
  const [cards, setCards] = useState<Card[]>([]);
  const [newMonth, setNewMonth] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [openMonth, setOpenMonth] = useState('');
  const keySeq = useRef(1);
  const { cats } = useFinSales();

  const mkLine = (name = '', amount = '', category = ''): Line => ({ key: keySeq.current++, name, category, amount });
  const sortCards = (list: Card[]) => [...list].sort((a, b) => (a.month < b.month ? 1 : -1));

  const load = async () => {
    setLoading(true);
    setError('');
    const res = await getFinSalesExpenses();
    if (!res.success) setError(res.error);
    else {
      setCards(sortCards(res.rows.map((r) => {
        const lines = r.lines.map((l) => mkLine(l.name, l.amount ? String(l.amount) : '', l.category || LEGACY_CATEGORY));
        return { month: r.month, lines, savedSig: sigOf(lines) };
      })));
    }
    setLoading(false);
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the categories to charge to: every category of the report, plus any already used on a saved line
  const categoryOptions = useMemo(() => {
    const names = new Set<string>(cats.map((c) => c.name));
    cards.forEach((c) => c.lines.forEach((l) => l.category && names.add(l.category)));
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [cats, cards]);

  const patch = (month: string, fn: (c: Card) => Card) => setCards((p) => p.map((c) => (c.month === month ? fn(c) : c)));

  const addCard = () => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(newMonth)) { toast.error('Choose the month and year first.'); return; }
    if (cards.some((c) => c.month === newMonth)) { toast.error(`${monthTitle(newMonth)} already has a card.`); return; }
    setCards((p) => sortCards([...p, { month: newMonth, lines: [mkLine()], savedSig: null }]));
    setNewMonth('');
  };

  const save = async (c: Card) => {
    if (c.lines.some((l) => !l.name.trim() && amt(l.amount))) { toast.error('Every expense needs a name.'); return; }
    if (c.lines.some((l) => (l.name.trim() || amt(l.amount)) && !l.category)) { toast.error('Choose the category for every expense.'); return; }
    setBusy(c.month);
    const res = await saveFinSalesExpenses({ month: c.month, lines: c.lines.map((l) => ({ name: l.name.trim(), category: l.category, amount: amt(l.amount) })) });
    setBusy('');
    if (!res.success) { toast.error(res.error); return; }
    const cleaned = c.lines.filter((l) => l.name.trim() || amt(l.amount));
    if (cleaned.length === 0) { setCards((p) => p.filter((x) => x.month !== c.month)); setOpenMonth(''); toast.success('Empty month removed.'); return; }
    patch(c.month, (x) => ({ ...x, lines: cleaned, savedSig: sigOf(cleaned) }));
    toast.success('Saved. Refresh the other tabs to see the new profit.');
  };

  const removeCard = async (c: Card) => {
    if (c.savedSig !== null) {
      if (!window.confirm(`Delete the ${monthTitle(c.month)} card?`)) return;
      setBusy(c.month);
      const res = await deleteFinSalesExpenseMonth(c.month);
      setBusy('');
      if (!res.success) { toast.error(res.error); return; }
    }
    setCards((p) => p.filter((x) => x.month !== c.month));
    setOpenMonth('');
  };

  if (loading) return <TabLoader />;
  if (error) return <TabFetchError message={error} onRetry={() => void load()} className="min-h-[360px]" />;

  const open = cards.find((c) => c.month === openMonth);

  const modal = open ? (() => {
    const c = open;
    const dirty = c.savedSig === null || sigOf(c.lines) !== c.savedSig;
    const saving = busy === c.month;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) setOpenMonth(''); }}>
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-black text-slate-900">{monthTitle(c.month)}</h2>
              <p className="text-xs font-bold text-[#B8860B] font-mono">{f2(cardTotal(c))} AED</p>
            </div>
            <button onClick={() => setOpenMonth('')} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-all" title="Close">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-2">
            {c.lines.map((l, i) => (
              <div key={l.key} className="flex items-center gap-2">
                <span className="w-6 text-center text-xs font-bold text-slate-400">{i + 1}</span>
                <input
                  type="text"
                  placeholder="Expense name"
                  value={l.name}
                  onChange={(e) => patch(c.month, (x) => ({ ...x, lines: x.lines.map((y) => (y.key === l.key ? { ...y, name: e.target.value } : y)) }))}
                  className={`${INPUT} flex-1 min-w-0`}
                />
                <Dropdown
                  value={l.category}
                  onChange={(v) => patch(c.month, (x) => ({ ...x, lines: x.lines.map((y) => (y.key === l.key ? { ...y, category: v } : y)) }))}
                  options={categoryOptions}
                  placeholder="Charge to…"
                  searchable
                  className="w-56 shrink-0"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={l.amount}
                  onChange={(e) => patch(c.month, (x) => ({ ...x, lines: x.lines.map((y) => (y.key === l.key ? { ...y, amount: e.target.value.replace(/[^\d.]/g, '') } : y)) }))}
                  className={`${INPUT} w-32 shrink-0 text-center font-mono`}
                />
                <button
                  onClick={() => patch(c.month, (x) => ({ ...x, lines: x.lines.filter((y) => y.key !== l.key) }))}
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition-all"
                  title="Delete line"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50/60">
            <button
              onClick={() => patch(c.month, (x) => ({ ...x, lines: [...x.lines, mkLine()] }))}
              className="h-10 w-10 shrink-0 flex items-center justify-center bg-white border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-100 transition-all shadow-sm"
              title="Add Expense"
              aria-label="Add Expense"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              onClick={() => void removeCard(c)}
              disabled={saving}
              className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-rose-100 bg-rose-50 text-rose-500 hover:bg-rose-100 transition-all disabled:opacity-40"
              title="Delete Month"
              aria-label="Delete Month"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => void save(c)}
              disabled={!dirty || saving}
              className={`h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border transition-all ${dirty ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800' : 'bg-slate-100 text-slate-300 border-slate-100'} disabled:cursor-not-allowed`}
              title={dirty ? 'Save' : 'Saved'}
              aria-label="Save"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : dirty ? <Save className="w-4 h-4" /> : <Check className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    );
  })() : null;

  return (
    <div className={PAGE}>
      <PageHeader title="Expenses" subtitle="Monthly expenses, each charged to a category">
        <div className="flex items-center gap-2">
          <input type="month" value={newMonth} onChange={(e) => setNewMonth(e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-[#D4AF37]/40" />
          <button onClick={addCard} className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition-all shadow-sm">
            <CalendarPlus className="w-4 h-4" /> Add Card
          </button>
        </div>
      </PageHeader>

      {cards.length === 0 ? (
        <NoData title="No expenses yet" message="Pick a month and year, then press Add Card." />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,260px))] gap-4">
          {cards.map((c) => (
            <button
              key={c.month}
              onClick={() => setOpenMonth(c.month)}
              className="group text-left bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] p-5 flex items-center justify-between gap-3 hover:border-[#D4AF37]/50 hover:shadow-md transition-all"
            >
              <div>
                <h2 className="text-lg font-black text-slate-900">{monthTitle(c.month)}</h2>
                <p className="mt-1 text-xs font-bold text-slate-400">
                  {c.lines.filter((l) => l.name.trim() || amt(l.amount)).length} expenses{c.savedSig === null ? ' · not saved yet' : ''}
                </p>
                <p className="mt-2 text-base font-black text-[#B8860B] font-mono tabular-nums">{f2(cardTotal(c))} AED</p>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-[#B8860B] transition-colors" />
            </button>
          ))}
        </div>
      )}
      {modal}
    </div>
  );
}
