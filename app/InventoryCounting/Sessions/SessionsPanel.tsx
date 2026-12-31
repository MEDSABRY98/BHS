'use client';

// Admin control of the count sessions: open a new count, close, reopen, delete.

import { useMemo, useState } from 'react';
import { Loader2, Lock, LockOpen, Plus, Search, Settings2, Trash2 } from 'lucide-react';
import { useICSession } from './ICSessionContext';
import { deleteICSession, openICSession, setICSessionStatus, type ICSession } from './ICSessionsService';
import { btnCls, formatICDate, inputCls } from './SessionBar';

const STORAGE_KEY = 'ic_selected_session';
const TH = 'px-4 py-3 text-center text-[11px] font-black uppercase tracking-widest text-slate-400';
const TD = 'px-4 py-3 text-center text-sm font-bold text-slate-800';
const actionBtn = `${btnCls} w-32 !py-2.5`;

type Pending = { session: ICSession; action: 'close' | 'reopen' | 'delete' };

const ASK = {
  close: { title: 'Close', text: 'Nobody will be able to add or change counts after closing.', button: 'Close', cls: 'bg-[#0f0f0f] text-[#D4AF37] hover:bg-black' },
  reopen: { title: 'Reopen', text: 'Users will be able to count in it again.', button: 'Reopen', cls: 'bg-emerald-600 text-white hover:bg-emerald-700' },
  delete: { title: 'Delete', text: 'The count, its records and its expected stock will be deleted for good.', button: 'Delete', cls: 'bg-red-600 text-white hover:bg-red-700' },
};

const nameOf = (s: ICSession) => s.name || `Session #${s.id}`;

export default function SessionsPanel() {
  const { sessions, closedSessions, refresh } = useICSession();
  const [name, setName] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);

  const all = useMemo(() => [...sessions, ...closedSessions], [sessions, closedSessions]);
  const warehouses = useMemo(() => Array.from(new Set(all.map((s) => s.warehouse).filter(Boolean))).sort(), [all]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((s) => `${nameOf(s)} ${s.warehouse} ${s.status} ${formatICDate(s.createdAt)}`.toLowerCase().includes(q));
  }, [all, query]);

  const run = async (key: string, job: () => Promise<void>) => {
    setError('');
    setBusy(key);
    try {
      await job();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy('');
    }
  };

  const open = () => {
    if (!name.trim() || busy) return;
    void run('new', async () => {
      const res = await openICSession(name, warehouse);
      if (res.error) throw new Error(res.error);
      // the new count becomes the one shown in Total Count and Users
      try {
        sessionStorage.setItem(STORAGE_KEY, String(res.id));
      } catch {
        // storage not available
      }
      setName('');
    });
  };

  const confirm = () => {
    if (!pending) return;
    const { session, action } = pending;
    setPending(null);
    void run(`${action}-${session.id}`, async () => {
      if (action === 'delete') return deleteICSession(session.id);
      const res = await setICSessionStatus(session.id, action === 'close' ? 'CLOSED' : 'OPEN');
      if (res.error) throw new Error(res.error);
    });
  };

  const spinner = <Loader2 className="w-4 h-4 animate-spin" />;

  return (
    <section className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] min-h-80 p-6 space-y-4">
      <div className="flex flex-col items-center text-center">
        <div className="w-11 h-11 bg-gradient-to-br from-[#D4AF37] to-[#B8860B] rounded-2xl flex items-center justify-center mb-3 shadow-lg shadow-[#D4AF37]/30">
          <Settings2 className="w-5 h-5 text-white" />
        </div>
        <h2 className="text-lg font-black text-slate-900">Sessions</h2>
        <p className="text-xs font-bold text-slate-400 mt-1">Open, close and delete counts</p>
      </div>

      {error && <div className="bg-red-50 border border-red-100 text-red-700 rounded-2xl px-5 py-4 text-sm font-bold">{error}</div>}

      <form
        className="grid grid-cols-1 md:grid-cols-3 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          open();
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Count name" maxLength={100} className={inputCls} />
        <input value={warehouse} onChange={(e) => setWarehouse(e.target.value)} placeholder="Warehouse" maxLength={100} list="ic-warehouses" className={inputCls} />
        <datalist id="ic-warehouses">
          {warehouses.map((w) => (
            <option key={w} value={w} />
          ))}
        </datalist>
        <button type="submit" disabled={!name.trim() || busy !== ''} className={`${btnCls} bg-[#0f0f0f] text-[#D4AF37] hover:bg-black`}>
          {busy === 'new' ? spinner : <Plus className="w-4 h-4" />} Open New Count
        </button>
      </form>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, warehouse, status or date..." className={`${inputCls} pl-11`} />
      </div>

      <div className="overflow-x-auto border border-slate-100 rounded-2xl">
        <table className="w-full table-fixed min-w-[900px]">
          <thead className="bg-slate-50">
            <tr>
              <th className={TH}>Name</th>
              <th className={TH}>Warehouse</th>
              <th className={TH}>Status</th>
              <th className={TH}>Opened</th>
              <th className={TH}>Closed</th>
              <th className={`${TH} w-[300px]`}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const isOpen = s.status === 'OPEN';
              const action = isOpen ? 'close' : 'reopen';
              return (
                <tr key={s.id} className="border-t border-slate-100">
                  <td className={`${TD} truncate`} title={nameOf(s)}>{nameOf(s)}</td>
                  <td className={`${TD} truncate`} title={s.warehouse}>{s.warehouse || '-'}</td>
                  <td className={TD}>
                    <span className={`inline-block w-24 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest ${isOpen ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'}`}>
                      {s.status}
                    </span>
                  </td>
                  <td className={TD}>{formatICDate(s.createdAt) || '-'}</td>
                  <td className={TD}>{formatICDate(s.closedAt) || '-'}</td>
                  <td className={TD}>
                    <div className="flex justify-center gap-2">
                      <button
                        type="button"
                        disabled={busy !== ''}
                        onClick={() => setPending({ session: s, action })}
                        className={`${actionBtn} ${isOpen ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}`}
                      >
                        {busy === `${action}-${s.id}` ? spinner : isOpen ? <Lock className="w-4 h-4" /> : <LockOpen className="w-4 h-4" />}
                        {isOpen ? 'Close' : 'Reopen'}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== '' || isOpen}
                        title={isOpen ? 'Close the count first' : undefined}
                        onClick={() => setPending({ session: s, action: 'delete' })}
                        className={`${actionBtn} bg-red-600 text-white hover:bg-red-700`}
                      >
                        {busy === `delete-${s.id}` ? spinner : <Trash2 className="w-4 h-4" />} Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="py-10 text-center text-sm font-bold text-slate-400">{all.length ? 'No count matches your search.' : 'No counts yet.'}</p>}
      </div>

      {pending && (
        <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-xl space-y-4">
            <h3 className="text-lg font-black text-slate-900">
              {ASK[pending.action].title} “{nameOf(pending.session)}”?
            </h3>
            <p className="text-sm font-semibold text-slate-500">{ASK[pending.action].text}</p>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button type="button" className={`${btnCls} bg-slate-100 text-slate-700 hover:bg-slate-200`} onClick={() => setPending(null)}>
                Cancel
              </button>
              <button type="button" className={`${btnCls} ${ASK[pending.action].cls}`} onClick={confirm}>
                {ASK[pending.action].button}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
