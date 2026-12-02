'use client';

// Cash Flow → Other Expenses: a card per month. Open a card to record the accounts and the amounts of that month.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CalendarDays, Check, Pencil, Plus, Trash2, TriangleAlert, X } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import {
  addExpenseItem,
  createExpenseMonth,
  deleteExpenseItem,
  deleteExpenseMonth,
  getCashFlowExpenses,
  updateExpenseItem,
} from '../Service/CashFlowExpensesService';
import type { ExpenseMonth, ExpensesData } from '../Utils/ExpensesTypes';

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const totalOf = (m: ExpenseMonth) => m.items.reduce((s, i) => s + i.amount, 0);

function monthParts(key: string) {
  const [y, m] = key.split('-');
  const d = new Date(Number(y), Number(m) - 1, 1);
  return { name: d.toLocaleString('en-US', { month: 'long' }), year: y, full: d.toLocaleString('en-US', { month: 'long', year: 'numeric' }) };
}

const inputCls =
  'w-full px-4 py-2.5 text-center bg-white border border-slate-200 rounded-xl text-slate-900 font-semibold placeholder:font-normal placeholder:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

type Run = (fn: () => Promise<unknown>) => Promise<boolean>;

function ConfirmDelete({ month, busy, onCancel, onConfirm }: { month: ExpenseMonth; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const count = month.items.length;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={onCancel}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-7 text-center animate-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mb-4">
          <TriangleAlert className="w-7 h-7 text-red-500" />
        </div>
        <h3 className="text-xl font-black text-slate-900">Delete {monthParts(month.month).full}?</h3>
        <p className="text-sm text-slate-500 mt-2">
          {count > 0 ? `This will also delete its ${count} account${count > 1 ? 's' : ''} (${money(totalOf(month))}).` : 'This month has no accounts.'} This cannot be undone.
        </p>
        <div className="flex gap-3 mt-6">
          <button type="button" onClick={onCancel} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold hover:bg-slate-50 transition-colors">
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={onConfirm} className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50 transition-colors">
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

function MonthDetails({ month, canEdit, run, busy, onBack }: { month: ExpenseMonth; canEdit: boolean; run: Run; busy: boolean; onBack: () => void }) {
  const [account, setAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [eAccount, setEAccount] = useState('');
  const [eAmount, setEAmount] = useState('');
  const total = totalOf(month);
  const p = monthParts(month.month);
  const accountRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (canEdit) accountRef.current?.focus();
  }, [canEdit]);

  const add = async () => {
    if (!account.trim() || !amount) return;
    if (await run(() => addExpenseItem(month.id, account, Number(amount)))) {
      setAccount('');
      setAmount('');
      accountRef.current?.focus();
    }
  };
  const save = async () => {
    if (editId !== null && (await run(() => updateExpenseItem(editId, eAccount, Number(eAmount))))) setEditId(null);
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 w-full max-w-2xl mx-auto">
      <div className="flex items-center gap-4">
        <button type="button" onClick={onBack} title="Back to months" className="w-10 h-10 flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">{p.full}</h2>
          <div className="text-sm text-slate-500 font-semibold">Other Expenses</div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] w-full">
        <table className="w-full text-sm text-center border-collapse">
          <thead>
            <tr className="bg-slate-900 text-white text-xs uppercase tracking-wider">
              <th className="px-6 py-4 font-bold text-center">Account</th>
              <th className="px-6 py-4 font-bold text-center">Amount</th>
              {canEdit && <th className="px-2 py-4 w-28" />}
            </tr>
          </thead>
          <tbody>
            {canEdit && (
              <tr className="bg-indigo-50/60 border-b border-slate-200">
                <td className="px-4 py-4 w-[52%]">
                  <input ref={accountRef} className={inputCls} placeholder="Account name" value={account} onChange={(e) => setAccount(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} />
                </td>
                <td className="px-2 py-4 w-[28%]">
                  <input className={inputCls} type="number" min="0" step="0.01" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} />
                </td>
                <td className="px-4 py-4">
                  <button type="button" disabled={busy || !account.trim() || !amount} onClick={add} title="Add (Enter)" className="w-11 h-11 mx-auto inline-flex items-center justify-center rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 transition-all">
                    <Plus className="w-5 h-5" />
                  </button>
                </td>
              </tr>
            )}
            {month.items.map((i, idx) => (
              <tr key={i.id} className={`${idx % 2 ? 'bg-slate-50/70' : 'bg-white'} hover:bg-indigo-50/50 transition-colors border-b border-slate-100`}>
                {editId === i.id ? (
                  <>
                    <td className="px-4 py-2">
                      <input className={inputCls} value={eAccount} onChange={(e) => setEAccount(e.target.value)} />
                    </td>
                    <td className="px-4 py-2">
                      <input className={inputCls} type="number" min="0" step="0.01" value={eAmount} onChange={(e) => setEAmount(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void save()} />
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <button type="button" disabled={busy} onClick={save} title="Save" className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg">
                        <Check className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => setEditId(null)} title="Cancel" className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-lg">
                        <X className="w-4 h-4" />
                      </button>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-6 py-4 font-bold text-slate-800 text-center">{i.account}</td>
                    <td className="px-6 py-4 tabular-nums font-semibold text-amber-700 text-center">{money(i.amount)}</td>
                    {canEdit && (
                      <td className="px-2 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          title="Edit"
                          onClick={() => {
                            setEditId(i.id);
                            setEAccount(i.account);
                            setEAmount(String(i.amount));
                          }}
                          className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button type="button" title="Delete" disabled={busy} onClick={() => void run(() => deleteExpenseItem(i.id))} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-900">
              <td className="px-6 py-4 text-center">Total</td>
              <td className="px-6 py-4 tabular-nums text-center">{money(total)}</td>
              {canEdit && <td />}
            </tr>
          </tfoot>
        </table>

      </div>
    </div>
  );
}

export default function ExpensesTab({ reloadKey }: { reloadKey: number }) {
  const [data, setData] = useState<ExpensesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [newMonth, setNewMonth] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<ExpenseMonth | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getCashFlowExpenses());
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the expenses');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  // runs a change, then reloads; returns true when it worked
  const run: Run = useCallback(
    async (fn) => {
      setBusy(true);
      setActionError(null);
      try {
        await fn();
        await load();
        return true;
      } catch (e: any) {
        setActionError(e?.message || 'Something went wrong');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  if (error && !data) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[70vh]">
        <TabFetchError message={error} onRetry={() => void load()} isRetrying={false} />
      </div>
    );
  }
  if (!data) return <TabLoader className="!min-h-full flex-1" />;

  const opened = openId !== null ? data.months.find((m) => m.id === openId) : undefined;
  if (opened) {
    return (
      <>
        {actionError && <div className="mb-4 text-red-600 bg-red-50 border border-red-200 px-4 py-3 rounded-xl font-semibold text-sm">{actionError}</div>}
        <MonthDetails month={opened} canEdit={data.canEdit} run={run} busy={busy} onBack={() => { setOpenId(null); setActionError(null); }} />
      </>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Other Expenses</h2>
        {data.canEdit && (
          <div className="flex items-center gap-2">
            <input type="month" value={newMonth} onChange={(e) => setNewMonth(e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 text-center focus:outline-none focus:border-indigo-500" />
            <button
              type="button"
              disabled={busy || !newMonth}
              onClick={async () => {
                if (await run(() => createExpenseMonth(newMonth))) setNewMonth('');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Plus className="w-4 h-4" /> Add Month
            </button>
          </div>
        )}
      </div>

      {actionError && <div className="text-red-600 bg-red-50 border border-red-200 px-4 py-3 rounded-xl font-semibold text-sm">{actionError}</div>}

      {data.months.length === 0 ? (
        <NoData title="NO DATA FOUND" message={data.canEdit ? 'Choose a month and press Add Month to start.' : 'No expenses have been recorded yet.'} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5">
          {data.months.map((m) => {
            const p = monthParts(m.month);
            return (
              <div
                key={m.id}
                role="button"
                tabIndex={0}
                onClick={() => setOpenId(m.id)}
                onKeyDown={(e) => e.key === 'Enter' && setOpenId(m.id)}
                className="group relative bg-white border border-slate-200 rounded-2xl p-6 text-center cursor-pointer shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] hover:shadow-lg hover:border-indigo-300 hover:-translate-y-0.5 transition-all"
              >
                {data.canEdit && (
                  <button
                    type="button"
                    title="Delete month"
                    onClick={(e) => {
                      e.stopPropagation();
                      setToDelete(m);
                    }}
                    className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-300 opacity-0 group-hover:opacity-100 hover:text-red-600 hover:bg-red-50 transition-all"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <div className="mx-auto w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                  <CalendarDays className="w-6 h-6" />
                </div>
                <div className="text-xl font-black text-slate-900 tracking-tight">{p.name}</div>
                <div className="text-sm font-bold text-slate-400">{p.year}</div>
                <div className="mt-4 pt-4 border-t border-slate-100">
                  <div className="text-lg font-black tabular-nums text-amber-700">{money(totalOf(m))}</div>
                  <div className="text-xs text-slate-400 font-semibold mt-0.5">
                    {m.items.length} account{m.items.length === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {toDelete && (
        <ConfirmDelete
          month={toDelete}
          busy={busy}
          onCancel={() => setToDelete(null)}
          onConfirm={async () => {
            const id = toDelete.id;
            if (await run(() => deleteExpenseMonth(id))) setToDelete(null);
          }}
        />
      )}
    </div>
  );
}
