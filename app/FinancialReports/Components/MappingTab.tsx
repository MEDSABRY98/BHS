'use client';

// Mapping tab: every account under its Income Statement section.
// Change an account's line, or move it up / down inside its line (the order is the order of the Income Statement).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Search } from 'lucide-react';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import { toast } from '@/app/Components/Notification';
import { getMapping, moveAccount, moveLine, renameAccount, setAccountLine } from '../Service/FinancialReportsService';
import NiceSelect, { type NiceOption } from '@/app/Reports/Scheduled/Components/NiceSelect';
import type { MappingAccount, MappingData, Section } from '../Utils/FinancialReportsTypes';

const UNMAPPED = 'Not mapped';

export default function MappingTab({ canEdit, reloadKey, onChanged, embedded = false }: { canEdit: boolean; reloadKey: number; onChanged: () => void; embedded?: boolean }) {
  const [data, setData] = useState<MappingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [onlyUnmapped, setOnlyUnmapped] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getMapping());
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the mapping');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const groups = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const match = (a: MappingAccount) => (!q || a.account.toLowerCase().includes(q)) && (!onlyUnmapped || !a.line);
    const sort = (a: MappingAccount, b: MappingAccount) => a.order - b.order || a.account.localeCompare(b.account);
    const out: { key: string; name: string; all: MappingAccount[]; shown: MappingAccount[]; canUp: boolean; canDown: boolean }[] = [];
    const un = data.accounts.filter((a) => !a.line).sort((a, b) => a.account.localeCompare(b.account, 'en', { sensitivity: 'base', numeric: true })); // unmapped: always A-Z
    if (un.length) out.push({ key: '', name: UNMAPPED, all: un, shown: un.filter(match), canUp: false, canDown: false });
    data.sections.forEach((s, i) => {
      const all = data.accounts.filter((a) => a.line === s.key).sort(sort);
      out.push({
        key: s.key,
        name: s.name,
        all,
        shown: all.filter(match),
        canUp: data.sections[i - 1]?.block === s.block,
        canDown: data.sections[i + 1]?.block === s.block,
      });
    });
    return out.filter((g) => g.shown.length > 0 || (!q && !onlyUnmapped && g.key !== ''));
  }, [data, search, onlyUnmapped]);

  const unmappedCount = data ? data.accounts.filter((a) => !a.line).length : 0;
  const lineOptions = useMemo<NiceOption[]>(
    () => [{ value: '', label: '— Not mapped —' }, ...(data?.sections || []).map((s: Section) => ({ value: s.key, label: s.name }))],
    [data],
  );

  const run = async (account: string, fn: () => Promise<unknown>) => {
    setBusy(account);
    try {
      await fn();
      onChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Could not save');
    } finally {
      setBusy(null);
    }
  };

  if (error && !data) return <TabFetchError message={error} onRetry={() => void load()} />;
  if (!data) return <TabLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!embedded && <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Mapping</h1>}
        <div className="flex flex-wrap items-center gap-3">
          {unmappedCount > 0 && (
            <button
              type="button"
              onClick={() => setOnlyUnmapped((v) => !v)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border transition-all ${onlyUnmapped ? 'bg-amber-500 text-white border-amber-500' : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'}`}
            >
              <AlertTriangle className="w-4 h-4" />
              {unmappedCount} not mapped
            </button>
          )}
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search account..."
              className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
        </div>
      </div>

      {data.accounts.length === 0 ? (
        <NoData />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-black text-[#D4AF37] text-xs uppercase tracking-wider">
                <th className="px-4 py-3.5 text-center font-bold min-w-[280px]">Account</th>
                <th className="px-4 py-3.5 text-center font-bold min-w-[260px]">Income Statement Line</th>
                <th className="px-4 py-3.5 text-center font-bold w-24">Order</th>
              </tr>
            </thead>
            <tbody>
              {groups.length === 0 && <NoData isTable colSpan={3} message="No accounts match your filter" />}
              {groups.map((g) => (
                <GroupRows key={g.key || g.name} g={g} lineOptions={lineOptions} canEdit={canEdit} busy={busy} onLine={(a, line) => run(a, () => setAccountLine(a, line))} onMove={(a, d) => run(a, () => moveAccount(a, d))} onRename={(a, n) => run(a, () => renameAccount(a, n))} onMoveLine={(d) => run(g.key, () => moveLine(g.key, d))} lineBusy={busy === g.key} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function GroupRows({
  g,
  canEdit,
  busy,
  onLine,
  onMove,
  onRename,
  lineOptions,
  onMoveLine,
  lineBusy,
}: {
  g: { key: string; name: string; all: MappingAccount[]; shown: MappingAccount[]; canUp: boolean; canDown: boolean };
  lineOptions: NiceOption[];
  canEdit: boolean;
  busy: string | null;
  onLine: (account: string, line: string | null) => void;
  onMove: (account: string, dir: 'up' | 'down') => void;
  onRename: (account: string, name: string) => void;
  onMoveLine: (dir: 'up' | 'down') => void;
  lineBusy: boolean;
}) {
  const [editing, setEditing] = useState<{ account: string; name: string } | null>(null);
  const unmapped = g.name === UNMAPPED;
  return (
    <>
      <tr className={unmapped ? 'bg-amber-50' : 'bg-slate-100'}>
        <td colSpan={3} className={`px-4 py-2.5 text-center font-black ${unmapped ? 'text-amber-700' : 'text-slate-900'}`}>
          <span className="inline-flex items-center justify-center gap-2">
            {canEdit && !unmapped && (
              <span className="inline-flex">
                <button type="button" disabled={lineBusy || !g.canUp} onClick={() => onMoveLine('up')} className="p-1 rounded-lg text-slate-500 hover:bg-slate-200 disabled:opacity-25" title="Move section up">
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button type="button" disabled={lineBusy || !g.canDown} onClick={() => onMoveLine('down')} className="p-1 rounded-lg text-slate-500 hover:bg-slate-200 disabled:opacity-25" title="Move section down">
                  <ArrowDown className="w-4 h-4" />
                </button>
              </span>
            )}
            <span>
              {g.name} <span className="text-slate-400 font-semibold">({g.all.length})</span>
            </span>
          </span>
        </td>
      </tr>
      {g.shown.map((a) => {
        const idx = g.all.findIndex((x) => x.account === a.account);
        const disabled = !canEdit || busy === a.account;
        return (
          <tr key={a.account} className="border-t border-slate-100 hover:bg-slate-50/60">
            <td className="px-4 py-2.5 text-center font-semibold text-slate-800">
              {editing?.account === a.account ? (
                <input
                  autoFocus
                  value={editing.name}
                  onChange={(e) => setEditing({ account: a.account, name: e.target.value })}
                  onBlur={() => {
                    const n = editing.name.trim();
                    setEditing(null);
                    if (n && n !== a.account) onRename(a.account, n);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    if (e.key === 'Escape') setEditing(null);
                  }}
                  className="w-full max-w-[420px] px-3 py-1.5 border border-[#D4AF37] rounded-lg text-sm text-center focus:outline-none"
                />
              ) : canEdit && busy !== a.account ? (
                <button type="button" onClick={() => setEditing({ account: a.account, name: a.account })} className="hover:text-[#B8932F] hover:underline decoration-dotted underline-offset-4" title="Click to rename">
                  {a.account}
                </button>
              ) : (
                a.account
              )}
            </td>
            <td className="px-4 py-2.5 text-center">
              <div className="mx-auto w-[280px] max-w-full text-left">
                <NiceSelect
                  value={a.line || ''}
                  options={lineOptions}
                  disabled={disabled}
                  size="sm"
                  onChange={(v) => onLine(a.account, v || null)}
                  tone={(v) => (v ? 'default' : 'accent')}
                />
              </div>
            </td>
            <td className="px-4 py-2.5">
              <div className="flex items-center justify-center gap-1">
                <button type="button" disabled={disabled || idx <= 0} onClick={() => onMove(a.account, 'up')} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-25" title="Move up">
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button type="button" disabled={disabled || idx >= g.all.length - 1} onClick={() => onMove(a.account, 'down')} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-25" title="Move down">
                  <ArrowDown className="w-4 h-4" />
                </button>
              </div>
            </td>
          </tr>
        );
      })}
    </>
  );
}
