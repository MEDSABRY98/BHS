'use client';

// Manage tab: add / edit / delete the sections of the Income Statement and the accounts inside them.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, FileSpreadsheet, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NiceSelect, { type NiceOption } from '@/app/Reports/Scheduled/Components/NiceSelect';
import { toast } from '@/app/Components/Notification';
import MappingTab from '@/app/FinancialReports/Components/MappingTab';
import { createAccount, createSection, deleteAccount, deleteSection, getManageData, updateAccount, updateSection } from '../Service/FinancialReportsService';
import { amountInputText, parseAmountInput } from '../Utils/AmountInput';
import { exportManageWorkbook } from '../Utils/ManageExport';
import { BLOCK_LABELS, BLOCK_ORDER, NET_SALES_KEY, type MappingAccount, type MappingData, type Section, type SectionBlock, type SectionSign } from '../Utils/FinancialReportsTypes';

const BLOCK_OPTIONS: NiceOption[] = BLOCK_ORDER.map((b) => ({ value: b, label: BLOCK_LABELS[b] }));
const SIGN_OPTIONS: NiceOption[] = [
  { value: 'expense', label: 'Expense (subtracts)' },
  { value: 'income', label: 'Income (adds)' },
];
const inputCls = 'w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold focus:outline-none focus:border-[#D4AF37]';
const th = 'px-4 py-3.5 text-center font-bold';

type Props = { canEdit: boolean; permsReady: boolean; reloadKey: number; onChanged: () => void };

export default function ManageTab({ canEdit, permsReady, reloadKey, onChanged }: Props) {
  const [data, setData] = useState<MappingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'sections' | 'accounts' | 'mapping'>('sections');
  const [visitedViews, setVisitedViews] = useState<Set<string>>(() => new Set(['sections']));
  useEffect(() => {
    setVisitedViews((prev) => (prev.has(view) ? prev : new Set(prev).add(view)));
  }, [view]);

  const load = useCallback(async () => {
    try {
      setData(await getManageData());
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the data');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  if (error && !data) return <TabFetchError message={error} onRetry={() => void load()} />;
  if (!data || !permsReady) return <TabLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Manage</h1>
        <div className="inline-flex p-1 bg-slate-100 rounded-xl">
          {([
            ['sections', 'Sections'],
            ['accounts', 'Accounts'],
            ['mapping', 'Mapping'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`w-28 py-2 rounded-lg text-sm font-bold transition-all ${view === id ? 'bg-black text-[#D4AF37] shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void exportManageWorkbook(data).catch((e: any) => toast.error(e?.message || 'Download failed'))}
          className="ml-auto h-10 w-10 shrink-0 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group"
          title="Download Excel (Sections, Accounts, Mapping)"
          aria-label="Download Excel (Sections, Accounts, Mapping)"
        >
          <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />
        </button>
      </div>
      {visitedViews.has('sections') && (
        <div className={view === 'sections' ? '' : 'hidden'}>
          <SectionsPanel data={data} canEdit={canEdit} onChanged={onChanged} />
        </div>
      )}
      {visitedViews.has('accounts') && (
        <div className={view === 'accounts' ? '' : 'hidden'}>
          <AccountsPanel data={data} canEdit={canEdit} onChanged={onChanged} />
        </div>
      )}
      {visitedViews.has('mapping') && (
        <div className={view === 'mapping' ? '' : 'hidden'}>
          <MappingTab embedded canEdit={canEdit} reloadKey={reloadKey} onChanged={onChanged} />
        </div>
      )}
    </div>
  );
}

// ── Sections ─────────────────────────────────────────────────

function SectionsPanel({ data, canEdit, onChanged }: { data: MappingData; canEdit: boolean; onChanged: () => void }) {
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [block, setBlock] = useState<SectionBlock>('opex');
  const [sign, setSign] = useState<SectionSign>('expense');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ key: string; name: string; block: SectionBlock; sign: SectionSign } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const countOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of data.accounts) if (a.line) m.set(a.line, (m.get(a.line) || 0) + 1);
    return m;
  }, [data.accounts]);

  const shownSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? data.sections.filter((s) => s.name.toLowerCase().includes(q) || BLOCK_LABELS[s.block].toLowerCase().includes(q)) : data.sections;
  }, [data.sections, search]);

  const run = async (key: string, fn: () => Promise<unknown>, done?: () => void) => {
    setBusy(key);
    try {
      await fn();
      done?.();
      onChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Could not save');
    } finally {
      setBusy(null);
    }
  };

  const add = async () => {
    setAdding(true);
    try {
      await createSection(name, block, sign);
      setName('');
      onChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Could not add the section');
    } finally {
      setAdding(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-black text-slate-900">Sections <span className="text-slate-400 text-base">({data.sections.length})</span></h2>
        <div className="relative w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search section..." className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#D4AF37]" />
        </div>
      </div>

      {canEdit && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 grid grid-cols-1 lg:grid-cols-[1fr_240px_200px_auto] gap-3 items-center">
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} placeholder="New section name" className={inputCls} />
          <NiceSelect value={block} options={BLOCK_OPTIONS} onChange={(v) => setBlock(v as SectionBlock)} />
          <NiceSelect value={sign} options={SIGN_OPTIONS} onChange={(v) => setSign(v as SectionSign)} />
          <button type="button" onClick={() => void add()} disabled={adding || !name.trim()} className="h-11 px-5 bg-black text-[#D4AF37] rounded-xl text-sm font-bold disabled:opacity-40 inline-flex items-center justify-center gap-2">
            {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Add
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-black text-[#D4AF37] text-xs uppercase tracking-wider">
              <th className={th}>Section</th>
              <th className={`${th} w-60`}>Position</th>
              <th className={`${th} w-48`}>Type</th>
              <th className={`${th} w-28`}>Accounts</th>
              {canEdit && <th className={`${th} w-32`}>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {shownSections.length === 0 && <NoData isTable colSpan={canEdit ? 5 : 4} message="No sections match your search" />}
            {shownSections.map((s) => {
              const isEditing = editing?.key === s.key;
              const locked = s.key === NET_SALES_KEY;
              return (
                <tr key={s.key} className="border-t border-slate-100 hover:bg-slate-50/60">
                  <td className="px-4 py-2.5 text-center font-semibold text-slate-800">
                    {isEditing ? <input autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={`${inputCls} h-9 max-w-[360px] mx-auto text-center`} /> : s.name}
                  </td>
                  <td className="px-4 py-2.5 text-center text-slate-600">
                    {isEditing && !locked ? (
                      <div className="text-left"><NiceSelect size="sm" value={editing.block} options={BLOCK_OPTIONS} onChange={(v) => setEditing({ ...editing, block: v as SectionBlock })} /></div>
                    ) : (
                      BLOCK_LABELS[s.block]
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-center">
                    {isEditing && !locked ? (
                      <div className="text-left"><NiceSelect size="sm" value={editing.sign} options={SIGN_OPTIONS} onChange={(v) => setEditing({ ...editing, sign: v as SectionSign })} /></div>
                    ) : (
                      <span className={`inline-block px-2.5 py-1 rounded-lg text-xs font-bold ${s.sign === 'income' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{s.sign === 'income' ? 'Income' : 'Expense'}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-center tabular-nums text-slate-700">{countOf.get(s.key) || 0}</td>
                  {canEdit && (
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        {isEditing ? (
                          <>
                            <button type="button" disabled={busy === s.key} onClick={() => void run(s.key, () => updateSection(s.key, { name: editing.name, block: editing.block, sign: editing.sign }), () => setEditing(null))} className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50" title="Save">
                              {busy === s.key ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                            </button>
                            <button type="button" onClick={() => setEditing(null)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-50" title="Cancel"><X className="w-4 h-4" /></button>
                          </>
                        ) : confirmDel === s.key ? (
                          <>
                            <button type="button" disabled={busy === s.key} onClick={() => void run(s.key, () => deleteSection(s.key), () => setConfirmDel(null))} className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold">Delete</button>
                            <button type="button" onClick={() => setConfirmDel(null)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-50" title="Cancel"><X className="w-4 h-4" /></button>
                          </>
                        ) : (
                          <>
                            <button type="button" onClick={() => setEditing({ key: s.key, name: s.name, block: s.block, sign: s.sign })} className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50" title="Edit"><Pencil className="w-4 h-4" /></button>
                            {!locked && <button type="button" onClick={() => setConfirmDel(s.key)} className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" title="Delete"><Trash2 className="w-4 h-4" /></button>}
                          </>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── Accounts ─────────────────────────────────────────────────

function AccountsPanel({ data, canEdit, onChanged }: { data: MappingData; canEdit: boolean; onChanged: () => void }) {
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [line, setLine] = useState('');
  const [monthId, setMonthId] = useState('');
  const [amount, setAmount] = useState('');
  const [adding, setAdding] = useState(false);
  const [editAcc, setEditAcc] = useState<MappingAccount | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const lineOptions = useMemo<NiceOption[]>(() => [{ value: '', label: '— Not mapped —' }, ...data.sections.map((s) => ({ value: s.key, label: s.name }))], [data.sections]);
  const monthOptions = useMemo<NiceOption[]>(() => [{ value: '', label: '— No amount —' }, ...data.months.map((m) => ({ value: String(m.id), label: m.name }))], [data.months]);
  const sectionName = (k: string | null) => (k ? data.sections.find((s: Section) => s.key === k)?.name || '—' : '— Not mapped —');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    // by section (statement order, not mapped last), then by account name
    const idx = new Map(data.sections.map((s, i) => [s.key, i]));
    const pos = (line: string | null) => (line && idx.has(line) ? (idx.get(line) as number) : Number.MAX_SAFE_INTEGER);
    return data.accounts
      .filter((a) => !q || a.account.toLowerCase().includes(q) || sectionName(a.line).toLowerCase().includes(q))
      .sort((a, b) => pos(a.line) - pos(b.line) || a.account.localeCompare(b.account));
  }, [data.accounts, data.sections, search]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async () => {
    setAdding(true);
    try {
      const amt = amount.trim() === '' ? null : Number(amount.replace(/,/g, ''));
      if (monthId && (amt === null || !Number.isFinite(amt))) throw new Error('Enter a valid amount, or pick “No amount”');
      await createAccount(name, line || null, monthId ? Number(monthId) : null, monthId ? amt : null);
      setName('');
      setAmount('');
      onChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Could not add the account');
    } finally {
      setAdding(false);
    }
  };

  const remove = async (account: string) => {
    setBusy(account);
    try {
      await deleteAccount(account);
      setConfirmDel(null);
      onChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Could not delete');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-black text-slate-900">Accounts <span className="text-slate-400 text-base">({data.accounts.length})</span></h2>
        <div className="relative w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search account..." className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#D4AF37]" />
        </div>
      </div>

      {canEdit && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 grid grid-cols-1 lg:grid-cols-[1fr_260px_200px_150px_auto] gap-3 items-center">
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} placeholder="New account name" className={inputCls} />
          <NiceSelect value={line} options={lineOptions} onChange={setLine} />
          <NiceSelect value={monthId} options={monthOptions} onChange={setMonthId} />
          <input value={amount} onChange={(e) => setAmount(e.target.value)} disabled={!monthId} placeholder="Amount" inputMode="decimal" className={`${inputCls} text-center disabled:opacity-40`} />
          <button type="button" onClick={() => void add()} disabled={adding || !name.trim()} className="h-11 px-5 bg-black text-[#D4AF37] rounded-xl text-sm font-bold disabled:opacity-40 inline-flex items-center justify-center gap-2">
            {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Add
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-black text-[#D4AF37] text-xs uppercase tracking-wider">
              <th className={th}>Account</th>
              <th className={`${th} w-72`}>Section</th>
              <th className={`${th} w-28`}>Months</th>
              {canEdit && <th className={`${th} w-32`}>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <NoData isTable colSpan={canEdit ? 4 : 3} message={data.accounts.length === 0 ? 'No accounts yet' : 'No accounts match your search'} />
            ) : (
              rows.map((a) => (
                <tr key={a.account} className="border-t border-slate-100 hover:bg-slate-50/60">
                  <td className="px-4 py-2.5 text-center font-semibold text-slate-800">{a.account}</td>
                  <td className={`px-4 py-2.5 text-center ${a.line ? 'text-slate-600' : 'text-amber-600 font-semibold'}`}>{sectionName(a.line)}</td>
                  <td className="px-4 py-2.5 text-center tabular-nums text-slate-700">{Object.keys(a.amounts).length}</td>
                  {canEdit && (
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        {confirmDel === a.account ? (
                          <>
                            <button type="button" disabled={busy === a.account} onClick={() => void remove(a.account)} className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold">Delete</button>
                            <button type="button" onClick={() => setConfirmDel(null)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-50" title="Cancel"><X className="w-4 h-4" /></button>
                          </>
                        ) : (
                          <>
                            <button type="button" onClick={() => setEditAcc(a)} className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50" title="Edit"><Pencil className="w-4 h-4" /></button>
                            <button type="button" onClick={() => setConfirmDel(a.account)} className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" title="Delete"><Trash2 className="w-4 h-4" /></button>
                          </>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editAcc && (
        <AccountModal
          account={editAcc}
          data={data}
          lineOptions={lineOptions}
          onClose={() => setEditAcc(null)}
          onSaved={() => {
            setEditAcc(null);
            onChanged();
          }}
        />
      )}
    </section>
  );
}

function AccountModal({ account, data, lineOptions, onClose, onSaved }: { account: MappingAccount; data: MappingData; lineOptions: NiceOption[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(account.account);
  const [line, setLine] = useState(account.line || '');
  const [amounts, setAmounts] = useState<Record<number, string>>(() => {
    const o: Record<number, string> = {};
    for (const m of data.months) o[m.id] = account.amounts[m.id] === undefined ? '' : amountInputText(account.amounts[m.id], account.pcts?.[m.id]);
    return o;
  });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const out: Record<number, number | null> = {};
      const pcts: Record<number, number> = {};
      for (const m of data.months) {
        const raw = (amounts[m.id] ?? '').trim();
        if (raw === '') out[m.id] = null;
        else {
          const p = parseAmountInput(raw);
          if (!p) throw new Error(`Invalid amount in ${m.name}`);
          if (p.kind === 'pct') pcts[m.id] = p.value;
          else out[m.id] = p.value;
        }
      }
      await updateAccount(account.account, { name, line: line || null, amounts: out, pcts });
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || 'Could not save');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-lg font-black text-slate-900">Edit account</h3>
          <button type="button" onClick={onClose} className="p-2 rounded-lg text-slate-400 hover:bg-slate-50"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4 overflow-y-auto">
          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Section</span>
            <div className="mt-1"><NiceSelect value={line} options={lineOptions} onChange={setLine} /></div>
          </div>
          {data.months.length > 0 && (
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Amount per month (empty = none, 2.5% = share of Net Sales)</span>
              <div className="mt-1 space-y-2">
                {data.months.map((m) => (
                  <div key={m.id} className="flex items-center gap-3">
                    <span className="w-40 shrink-0 text-sm font-semibold text-slate-700 truncate">{m.name}</span>
                    <input value={amounts[m.id] ?? ''} onChange={(e) => setAmounts({ ...amounts, [m.id]: e.target.value })} className={`${inputCls} text-center`} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50">Cancel</button>
          <button type="button" onClick={() => void save()} disabled={saving || !name.trim()} className="px-6 py-2.5 rounded-xl bg-black text-[#D4AF37] text-sm font-bold disabled:opacity-40 inline-flex items-center gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
