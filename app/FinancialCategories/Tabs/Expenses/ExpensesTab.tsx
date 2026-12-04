'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Loader2, Save } from 'lucide-react';
import { getFinCatExpenses, saveFinCatExpenses } from '@/app/FinancialCategories/Service/FinCatExpensesService';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import TabLoader from '@/app/Components/Loading/TabLoader';
import { toast } from '@/app/Components/Notification';
import { f2 } from '@/app/FinancialCategories/Utils/FinCatCalculations';
import { PAGE, PageHeader, Kpi, TableCard, THEAD } from '@/app/FinancialCategories/Components/FinCatUi';
import { Wallet } from 'lucide-react';

const FIELDS = [
  ['salaries', 'Salaries'],
  ['petrol', 'Petrol'],
  ['maintenance', 'Maintenance'],
  ['mobileLines', 'Mobile Lines'],
] as const;
type FieldKey = (typeof FIELDS)[number][0];
type Draft = Record<FieldKey, string>;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const empty = (): Draft => ({ salaries: '', petrol: '', maintenance: '', mobileLines: '' });
const num = (v: string) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/** Water-project expenses, typed by hand once a month. They are taken off the water categories / products (Gross Profit). */
export default function ExpensesTab() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [saved, setSaved] = useState<Record<string, Draft>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingMonth, setSavingMonth] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    const res = await getFinCatExpenses();
    if (!res.success) setError(res.error);
    else {
      const map: Record<string, Draft> = {};
      res.rows.forEach((r) => {
        map[r.month] = {
          salaries: r.salaries ? String(r.salaries) : '', petrol: r.petrol ? String(r.petrol) : '',
          maintenance: r.maintenance ? String(r.maintenance) : '', mobileLines: r.mobileLines ? String(r.mobileLines) : '',
        };
      });
      setSaved(map);
      setDrafts({});
    }
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const keyOf = (i: number) => `${year}-${String(i + 1).padStart(2, '0')}`;
  const valueOf = (k: string): Draft => drafts[k] ?? saved[k] ?? empty();
  const isDirty = (k: string) => !!drafts[k] && FIELDS.some(([f]) => num(drafts[k][f]) !== num((saved[k] ?? empty())[f]));
  const rowTotal = (d: Draft) => FIELDS.reduce((s, [f]) => s + num(d[f]), 0);

  const yearTotal = useMemo(() => {
    let t = 0;
    for (let i = 0; i < 12; i++) t += rowTotal(valueOf(keyOf(i)));
    return t;
  }, [drafts, saved, year]); // eslint-disable-line react-hooks/exhaustive-deps

  const setField = (k: string, f: FieldKey, v: string) => setDrafts((p) => ({ ...p, [k]: { ...valueOf(k), [f]: v.replace(/[^\d.]/g, '') } }));

  const save = async (k: string) => {
    const d = valueOf(k);
    setSavingMonth(k);
    const res = await saveFinCatExpenses({ month: k, salaries: num(d.salaries), petrol: num(d.petrol), maintenance: num(d.maintenance), mobileLines: num(d.mobileLines) });
    setSavingMonth('');
    if (!res.success) { toast.error(res.error); return; }
    setSaved((p) => ({ ...p, [k]: { ...d } }));
    setDrafts((p) => { const n = { ...p }; delete n[k]; return n; });
    toast.success('Saved. Refresh the other tabs to see the new profit.');
  };

  if (loading) return <TabLoader />;
  if (error) return <TabFetchError message={error} onRetry={() => void load()} className="min-h-[360px]" />;

  return (
    <div className={PAGE}>
      <PageHeader title="Expenses" subtitle="Water project — monthly expenses, taken off the water categories and products profit">
        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2 py-1.5">
          <button onClick={() => setYear((y) => y - 1)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" title="Previous year"><ChevronLeft className="w-4 h-4" /></button>
          <span className="w-14 text-center font-black text-slate-800">{year}</span>
          <button onClick={() => setYear((y) => y + 1)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" title="Next year"><ChevronRight className="w-4 h-4" /></button>
        </div>
      </PageHeader>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Kpi dark label={`Total ${year}`} value={f2(yearTotal)} icon={Wallet} sub="AED, all four items" />
      </div>

      <TableCard>
        <table className="w-full text-sm">
          <thead className={THEAD}>
            <tr>
              <th className="px-4 py-3 text-center">Month</th>
              {FIELDS.map(([f, label]) => <th key={f} className="px-4 py-3 text-center">{label}</th>)}
              <th className="px-4 py-3 text-center">Total</th>
              <th className="px-4 py-3 text-center w-24">Save</th>
            </tr>
          </thead>
          <tbody className="text-center divide-y divide-slate-50">
            {MONTHS.map((name, i) => {
              const k = keyOf(i);
              const d = valueOf(k);
              const dirty = isDirty(k);
              return (
                <tr key={k} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2 font-bold text-slate-800">{name}</td>
                  {FIELDS.map(([f]) => (
                    <td key={f} className="px-2 py-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0"
                        value={d[f]}
                        onChange={(e) => setField(k, f, e.target.value)}
                        className="w-32 px-3 py-2 text-center bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
                      />
                    </td>
                  ))}
                  <td className="font-mono font-bold text-[#B8860B]">{rowTotal(d) ? f2(rowTotal(d)) : '-'}</td>
                  <td>
                    <button
                      onClick={() => void save(k)}
                      disabled={!dirty || savingMonth === k}
                      className={`inline-flex items-center justify-center p-2.5 rounded-xl border transition-all ${dirty ? 'bg-[#D4AF37]/10 text-[#B8860B] border-[#D4AF37]/40 hover:bg-[#D4AF37]/20' : 'bg-slate-50 text-slate-300 border-slate-100'} disabled:cursor-not-allowed`}
                      title={dirty ? 'Save this month' : 'Saved'}
                    >
                      {savingMonth === k ? <Loader2 className="w-4 h-4 animate-spin" /> : dirty ? <Save className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>
    </div>
  );
}
