'use client';

// Payment Months: for every customer payment choose which month(s) it pays and when the money is collected.
// Collection Quality uses the choice instead of the invoice matching.

import { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Save, Search, Split, Trash2, X } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabLoader from '@/app/Components/Loading/TabLoader';
import { toast } from '@/app/Components/Notification';
import type { InvoiceRow } from '@/types';
import { getInvoiceType } from '../Utils/InvoiceType';
import { paymentKey, type MonthPart, type PaymentMonth } from '../Utils/PaymentMonths';
import { getPaymentMonths, savePaymentMonths } from '../Service/payment_months_service';
import TabHeader from '@/app/CustomersAnalysis/Utils/TabHeader';

const TH = 'px-4 py-3 text-center text-[11px] font-black uppercase tracking-wider';
const INPUT = 'px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]';
const PAGE = 100;
// the table shows the number up to the first space; the rest opens in a popup
const firstWord = (v: string) => v.trim().split(/\s+/)[0];

const day = (v: unknown) => String(v ?? '').split('T')[0];
const fmt = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};
const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Payment = { key: string; number: string; customerId: string; customerName: string; date: string; amount: number; sheetPaymentDate: string };
type Choice = { months: MonthPart[]; paymentDate: string };
type Draft = { month: string; amount: string };

const cents = (n: number) => Math.round(n * 100) / 100;
const monthLabel = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;

export default function PaymentMonthsTab({ data }: { data: InvoiceRow[] }) {
  const [saved, setSaved] = useState<Map<string, PaymentMonth>>(new Map());
  const [edits, setEdits] = useState<Record<string, Choice>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [details, setDetails] = useState<Payment | null>(null);
  const [splitting, setSplitting] = useState<{ p: Payment; rows: Draft[] } | null>(null);

  useEffect(() => {
    if (!details) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDetails(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [details]);

  useEffect(() => {
    let cancelled = false;
    void getPaymentMonths().then((res) => {
      if (cancelled) return;
      if (res.success) setSaved(new Map(res.items.map((i) => [paymentKey(i.number, i.customerId, i.entryDate), i])));
      else setLoadError(res.error);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const payments = useMemo(() => {
    const by = new Map<string, Payment>();
    for (const r of data) {
      if (getInvoiceType(r) !== 'Payment' || !(r.credit > 0) || !r.number) continue;
      const key = paymentKey(r.number, r.customerId, r.date);
      const p = by.get(key);
      if (p) p.amount += r.credit;
      else by.set(key, { key, number: r.number, customerId: r.customerId || '', customerName: r.customerName, date: day(r.date), amount: r.credit, sheetPaymentDate: day(r.paymentDate) });
    }
    return Array.from(by.values()).sort((a, b) => b.date.localeCompare(a.date) || a.customerName.localeCompare(b.customerName));
  }, [data]);

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return payments.filter((p) => (!openOnly || !saved.has(p.key)) && (!needle || p.customerName.toLowerCase().includes(needle) || p.number.toLowerCase().includes(needle)));
  }, [payments, search, openOnly, saved]);

  const choiceOf = (p: Payment): Choice => {
    if (edits[p.key]) return edits[p.key];
    const s = saved.get(p.key);
    // a single month always takes the whole payment
    const months = s ? (s.months.length === 1 ? [{ month: s.months[0].month, amount: cents(p.amount) }] : s.months) : [];
    return { months, paymentDate: s?.paymentDate ?? (p.sheetPaymentDate || p.date) };
  };
  const change = (p: Payment, patch: Partial<Choice>) => setEdits((e) => ({ ...e, [p.key]: { ...choiceOf(p), ...patch } }));

  // a row is saved once it has a month, or when a saved month was cleared
  const pending = payments.filter((p) => edits[p.key] && (edits[p.key].months.length || saved.has(p.key)));

  const openSplit = (p: Payment) => {
    const months = choiceOf(p).months;
    const rows = months.map((m) => ({ month: m.month, amount: String(m.amount) }));
    while (rows.length < 2) rows.push({ month: '', amount: '' });
    setSplitting({ p, rows });
  };
  const setRows = (rows: Draft[]) => setSplitting((s) => (s ? { ...s, rows } : s));
  const used = splitting ? splitting.rows.filter((r) => r.month || r.amount) : [];
  const remaining = splitting ? cents(splitting.p.amount - used.reduce((s, r) => s + (Number(r.amount) || 0), 0)) : 0;
  const splitOk =
    used.length > 0 && Math.abs(remaining) < 0.01 && used.every((r) => r.month && Number(r.amount) > 0) && new Set(used.map((r) => r.month)).size === used.length;
  const applySplit = () => {
    if (!splitting || !splitOk) return;
    change(splitting.p, { months: used.map((r) => ({ month: r.month, amount: cents(Number(r.amount)) })) });
    setSplitting(null);
  };

  const save = async () => {
    const items: PaymentMonth[] = pending.map((p) => ({ number: p.number, customerId: p.customerId, entryDate: p.date, ...edits[p.key] }));
    setSaving(true);
    const res = await savePaymentMonths(items);
    setSaving(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    setSaved((old) => {
      const next = new Map(old);
      items.forEach((i) => {
        const key = paymentKey(i.number, i.customerId, i.entryDate);
        if (i.months.length) next.set(key, i);
        else next.delete(key);
      });
      return next;
    });
    setEdits({});
    toast.success(`${items.length} payment${items.length === 1 ? '' : 's'} saved.`);
  };

  if (loading) return <TabLoader />;
  if (loadError) return <NoData title="Payment Months is not ready" message={loadError} />;

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <TabHeader tabId="payment-months" />
        <div className="flex items-center gap-3 flex-wrap">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-500 select-none cursor-pointer">
            <input type="checkbox" checked={openOnly} onChange={(e) => { setOpenOnly(e.target.checked); setLimit(PAGE); }} className="accent-[#B8860B]" /> Without month only
          </label>
          <div className="relative">
            <input value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }} placeholder="Search customer or number" className="w-full sm:w-72 pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]" />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          </div>
          <button onClick={() => void save()} disabled={saving || pending.length === 0} className="inline-flex items-center gap-2 px-5 h-10 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 disabled:opacity-40">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save{pending.length ? ` (${pending.length})` : ''}
          </button>
        </div>
      </div>

      {shown.length === 0 ? (
        <NoData title="No payments" />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/60 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-900 text-white">
                <tr>
                  {['Date', 'Number', 'Customer', 'Amount', 'Paid Month', 'Payment Date'].map((h) => (
                    <th key={h} className={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-center">
                {shown.slice(0, limit).map((p) => {
                  const c = choiceOf(p);
                  return (
                    <tr key={p.key} className={edits[p.key] ? 'bg-amber-50/50' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-2 whitespace-nowrap">{fmt(p.date)}</td>
                      <td className="px-4 py-2 font-mono text-xs whitespace-nowrap">
                        {p.number.trim() !== firstWord(p.number) ? (
                          <button type="button" onClick={() => setDetails(p)} title="Show the full number" className="text-blue-700 hover:underline">
                            {firstWord(p.number)}…
                          </button>
                        ) : (
                          p.number
                        )}
                      </td>
                      <td className="px-4 py-2 font-bold text-slate-800">{p.customerName}</td>
                      <td className="px-4 py-2 font-mono tabular-nums">{money(p.amount)}</td>
                      <td className="px-4 py-2">
                        <div className="flex items-center justify-center gap-1">
                          {c.months.length > 1 ? (
                            <button type="button" onClick={() => openSplit(p)} title={c.months.map((m) => `${monthLabel(m.month)}: ${money(m.amount)}`).join('\n')} className={`${INPUT} font-bold text-slate-700`}>
                              {c.months.length} months
                            </button>
                          ) : (
                            <input type="month" aria-label={`Paid month of ${p.number}`} value={c.months[0]?.month ?? ''} onChange={(e) => change(p, { months: e.target.value ? [{ month: e.target.value, amount: cents(p.amount) }] : [] })} className={INPUT} />
                          )}
                          <button type="button" onClick={() => openSplit(p)} title="Split over more than one month" aria-label={`Split ${p.number} over months`} className="p-1.5 rounded-lg text-slate-400 hover:text-[#B8860B] hover:bg-amber-50">
                            <Split className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <input type="date" aria-label={`Payment date of ${p.number}`} value={c.paymentDate} onChange={(e) => change(p, { paymentDate: e.target.value })} className={INPUT} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {shown.length > limit && (
            <button onClick={() => setLimit((n) => n + PAGE)} className="w-full py-3 text-sm font-bold text-[#B8860B] hover:bg-amber-50 border-t border-slate-100">
              Show more ({shown.length - limit})
            </button>
          )}
        </div>
      )}

      {splitting && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-label="Paid months" className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-xl p-6">
            <div className="flex items-center justify-between gap-4 mb-1">
              <h3 className="text-base font-black text-slate-900">{splitting.p.customerName}</h3>
              <button type="button" onClick={() => setSplitting(null)} aria-label="Close" className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-500 mb-4">
              {fmt(splitting.p.date)} · <span className="font-mono font-bold text-slate-800">{money(splitting.p.amount)}</span>
            </p>

            <div className="space-y-2">
              {splitting.rows.map((r, i) => {
                const patch = (v: Partial<Draft>) => setRows(splitting.rows.map((x, j) => (j === i ? { ...x, ...v } : x)));
                return (
                  <div key={i} className="flex items-center gap-2">
                    <input type="month" aria-label={`Month ${i + 1}`} value={r.month} onChange={(e) => patch({ month: e.target.value })} className={`${INPUT} flex-1 min-w-0`} />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      aria-label={`Amount ${i + 1}`}
                      placeholder="Amount"
                      value={r.amount}
                      onChange={(e) => patch({ amount: e.target.value })}
                      // an empty amount takes what is still left
                      onFocus={() => !r.amount && remaining > 0 && patch({ amount: String(remaining) })}
                      className={`${INPUT} w-32 text-right font-mono`}
                    />
                    <button type="button" onClick={() => setRows(splitting.rows.filter((_, j) => j !== i))} aria-label={`Remove month ${i + 1}`} className="p-1.5 rounded-lg text-slate-300 hover:text-red-600 hover:bg-red-50">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>

            <button type="button" onClick={() => setRows([...splitting.rows, { month: '', amount: '' }])} className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-[#B8860B] hover:underline">
              <Plus className="w-4 h-4" /> Add month
            </button>

            <div className="flex items-center justify-between gap-3 mt-5 pt-4 border-t border-slate-100">
              <span className={`text-sm font-bold ${Math.abs(remaining) < 0.01 ? 'text-emerald-600' : 'text-red-600'}`}>Remaining: {money(remaining)}</span>
              <button type="button" onClick={applySplit} disabled={!splitOk} className="px-5 h-10 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 disabled:opacity-40">
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {details && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={() => setDetails(null)}>
          <div role="dialog" aria-modal="true" aria-label="Payment number" className="w-full max-w-md bg-white rounded-2xl shadow-xl p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-4 mb-4">
              <h3 className="text-base font-black text-slate-900">{details.customerName}</h3>
              <button type="button" onClick={() => setDetails(null)} aria-label="Close" className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="font-mono text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-3 break-words select-all">{details.number}</p>
            <div className="flex justify-between mt-4 text-sm text-slate-500">
              <span>{fmt(details.date)}</span>
              <span className="font-mono font-bold text-slate-800">{money(details.amount)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
