'use client';

// Upload tab → one month card opened: its accounts as a table (add / edit / delete a row).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { toast } from '@/app/Components/Notification';
import { deleteMonthEntry, getMonthDetail, saveMonthEntry } from '../Service/FinancialReportsService';
import Dropdown from '@/app/StaffAdvances/Utils/Dropdown';
import { amountInputText, parseAmountInput } from '../Utils/AmountInput';
import type { MonthDetail } from '../Utils/FinancialReportsTypes';

const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cell = 'px-4 py-2.5 text-center align-middle';
const input = 'w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-center focus:outline-none focus:border-[#D4AF37]';

type Draft = { account: string; amount: string; line: string };
const EMPTY: Draft = { account: '', amount: '', line: '' };

export default function MonthAccounts({ monthId, canEdit, onBack, onChanged }: { monthId: number; canEdit: boolean; onBack: () => void; onChanged: () => void }) {
  const [data, setData] = useState<MonthDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY); // the entry row
  const [editing, setEditing] = useState<{ account: string; d: Draft } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await getMonthDetail(monthId));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the accounts');
    }
  }, [monthId]);
  useEffect(() => {
    void load();
  }, [load]);

  // the add row picks from the existing accounts that are not in this month yet (A-Z)
  const available = useMemo(() => {
    const used = new Set((data?.entries || []).map((e) => e.account));
    return (data?.accounts || []).filter((a) => !used.has(a.account)).sort((a, b) => a.account.localeCompare(b.account));
  }, [data]);
  const pickedLine = useMemo(() => (data?.accounts || []).find((a) => a.account === draft.account)?.line || '', [data, draft.account]);

  const sectionName = useMemo(() => new Map((data?.sections || []).map((s) => [s.key, s.name])), [data]);
  const total = useMemo(() => (data?.entries || []).reduce((s, e) => s + e.amount, 0), [data]);
  const shown = useMemo(() => {
    const all = (data?.entries || []).map((e, idx) => ({ e, idx }));
    const t = q.trim().toLowerCase();
    if (!t) return all;
    return all.filter(({ e }) => `${e.account} ${e.amount} ${fmt(e.amount)} ${sectionName.get(e.line || '') || e.line || 'not mapped'}`.toLowerCase().includes(t));
  }, [data, q, sectionName]);

  const run = async (fn: () => Promise<unknown>, ok?: () => void) => {
    setBusy(true);
    try {
      await fn();
      ok?.();
      await load();
      onChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    const parsed = parseAmountInput(draft.amount);
    if (!draft.account) return toast.error('Please choose an account');
    if (!parsed) return toast.error('Please enter a valid amount');
    void run(
      () => saveMonthEntry(monthId, null, draft.account, parsed.kind === 'amount' ? parsed.value : 0, pickedLine || null, parsed.kind === 'pct' ? parsed.value : null),
      () => setDraft(EMPTY),
    );
  };

  const saveEdit = () => {
    if (!editing) return;
    const parsed = parseAmountInput(editing.d.amount);
    if (!editing.d.account.trim()) return toast.error('Please enter the account name');
    if (!parsed) return toast.error('Please enter a valid amount');
    void run(
      () => saveMonthEntry(monthId, editing.account, editing.d.account, parsed.kind === 'amount' ? parsed.value : 0, editing.d.line || null, parsed.kind === 'pct' ? parsed.value : null),
      () => setEditing(null),
    );
  };

  const LineSelect = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={input}>
      <option value="">— Not mapped —</option>
      {(data?.sections || []).map((s) => (
        <option key={s.key} value={s.key}>
          {s.name}
        </option>
      ))}
    </select>
  );

  if (error && !data) return <TabFetchError message={error} onRetry={() => void load()} />;
  if (!data) return <TabLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onBack} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-black hover:border-[#D4AF37] flex items-center justify-center" title="Back">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">{data.name}</h1>
        <div className="ml-auto relative w-full sm:w-72 order-last sm:order-none">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search accounts..." dir="auto" className="w-full h-10 pl-9 pr-9 rounded-xl border border-slate-200 bg-white text-sm font-semibold focus:outline-none focus:border-[#D4AF37]" />
          {q && (
            <button type="button" onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-black" title="Clear">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <span className="text-sm font-bold text-slate-500">
          {q.trim() ? `${shown.length} of ${data.entries.length}` : data.entries.length} accounts · Total <span className="text-slate-900 tabular-nums">{fmt(total)}</span>
        </span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#0a0f1d] text-white text-[11px] uppercase tracking-wider">
                <th className="px-4 py-3.5 text-center font-bold w-14">#</th>
                <th className="px-4 py-3.5 text-center font-bold">Account</th>
                <th className="px-4 py-3.5 text-center font-bold w-52">Amount (AED)</th>
                <th className="px-4 py-3.5 text-center font-bold w-72">Income Statement Line</th>
                {canEdit && <th className="px-4 py-3.5 text-center font-bold w-28" />}
              </tr>
              <tr>
                <th colSpan={canEdit ? 5 : 4} className="h-0.5 p-0 bg-[#D4AF37]" />
              </tr>
            </thead>
            <tbody>
              {canEdit && (
                <tr className="bg-amber-50/40 border-b border-slate-100">
                  <td className={`${cell} text-slate-300`}>
                    <Plus className="w-4 h-4 mx-auto" />
                  </td>
                  <td className={cell}>
                    <Dropdown value={draft.account} onChange={(v) => setDraft({ ...draft, account: v })} options={available.map((a) => a.account)} placeholder={available.length ? 'Choose an account…' : 'All accounts are already in this month'} searchable className="normal-case tracking-normal" />
                  </td>
                  <td className={cell}>
                    <input value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="0.00 or 2.5%" className={input} />
                  </td>
                  <td className={cell}>
                    {draft.account ? (
                      pickedLine ? (
                        <span className="text-slate-600 font-semibold">{sectionName.get(pickedLine) || pickedLine}</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-600 text-xs font-black">Not mapped</span>
                      )
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className={cell}>
                    <button type="button" onClick={add} disabled={busy} className="w-10 h-10 rounded-xl bg-black text-[#D4AF37] hover:brightness-125 disabled:opacity-40 flex items-center justify-center mx-auto" title="Add">
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    </button>
                  </td>
                </tr>
              )}
              {shown.length === 0 && (
                <NoData isTable colSpan={canEdit ? 5 : 4} message={data.entries.length === 0 ? 'No accounts in this month yet' : 'No accounts match your search'} />
              )}
              {shown.map(({ e, idx: i }) => {
                const isEdit = editing?.account === e.account;
                return (
                  <tr key={e.account} className={`${i % 2 ? 'bg-slate-50/70' : 'bg-white'} border-b border-slate-100`}>
                    <td className={`${cell} text-slate-400 font-bold`}>{i + 1}</td>
                    {isEdit ? (
                      <>
                        <td className={cell}>
                          <input autoFocus value={editing.d.account} onChange={(ev) => setEditing({ ...editing, d: { ...editing.d, account: ev.target.value } })} onKeyDown={(ev) => ev.key === 'Enter' && saveEdit()} dir="auto" className={input} />
                        </td>
                        <td className={cell}>
                          <input value={editing.d.amount} onChange={(ev) => setEditing({ ...editing, d: { ...editing.d, amount: ev.target.value } })} onKeyDown={(ev) => ev.key === 'Enter' && saveEdit()} placeholder="0.00 or 2.5%" className={input} />
                        </td>
                        <td className={cell}>
                          <LineSelect value={editing.d.line} onChange={(v) => setEditing({ ...editing, d: { ...editing.d, line: v } })} />
                        </td>
                        <td className={cell}>
                          <div className="flex items-center justify-center gap-1">
                            <button type="button" onClick={saveEdit} disabled={busy} className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50" title="Save">
                              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                            </button>
                            <button type="button" onClick={() => setEditing(null)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100" title="Cancel">
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className={`${cell} font-bold text-slate-800`} dir="auto">
                          {e.account}
                        </td>
                        <td className={`${cell} font-black tabular-nums ${e.amount < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                          {fmt(e.amount)}
                          {e.pct !== null && <span className="ml-2 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-black text-slate-500">{e.pct}% of Net Sales</span>}
                        </td>
                        <td className={cell}>
                          {e.line ? (
                            <span className="text-slate-600 font-semibold">{sectionName.get(e.line) || e.line}</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-600 text-xs font-black">Not mapped</span>
                          )}
                        </td>
                        {canEdit && (
                          <td className={cell}>
                            {confirmDel === e.account ? (
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void run(() => deleteMonthEntry(monthId, e.account), () => setConfirmDel(null))}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold"
                                >
                                  Delete
                                </button>
                                <button type="button" onClick={() => setConfirmDel(null)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100" title="Cancel">
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-center gap-1">
                                <button type="button" onClick={() => setEditing({ account: e.account, d: { account: e.account, amount: amountInputText(e.amount, e.pct), line: e.line || '' } })} className="p-2 rounded-lg text-slate-400 hover:text-black hover:bg-slate-100" title="Edit">
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button type="button" onClick={() => setConfirmDel(e.account)} className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" title="Delete">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
