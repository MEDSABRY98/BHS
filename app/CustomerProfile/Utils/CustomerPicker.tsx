'use client';

// Filters popup content: period (from / to) + the customer (one, searchable).

import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, Search, UserRound } from 'lucide-react';
import { UseSalespersonData } from '@/app/SalespersonAnalysis/Context/SalespersonDataContext';

const TAG_PREFIX = 'tag::';
const rowLabel = 'text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400';

export default function CustomerPicker({ showPeriod = true }: { showPeriod?: boolean }) {
  const { salespersons: customers, listLoading, selectedId, setSelectedId, period, setPeriod } = UseSalespersonData();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'customer' | 'tag'>(selectedId.startsWith(TAG_PREFIX) ? 'tag' : 'customer');
  const [draft, setDraft] = useState(period);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => setDraft(period), [period]);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const ofMode = customers.filter((c) => c.id.startsWith(TAG_PREFIX) === (mode === 'tag'));
    const list = q ? ofMode.filter((c) => c.name.toLowerCase().includes(q)) : ofMode;
    return list.slice(0, 200); // the list can be long: type to narrow it
  }, [customers, query, mode]);

  const selectedLabel = selectedId.startsWith(TAG_PREFIX) ? selectedId.slice(TAG_PREFIX.length) : selectedId;
  const periodValid = !!draft.start && !!draft.end && draft.start <= draft.end;
  const periodChanged = draft.start !== period.start || draft.end !== period.end;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_4px_20px_-6px_rgba(0,0,0,0.06)] p-4 flex flex-col gap-3">
      {showPeriod ? (
        <div className="flex flex-wrap items-center gap-2 px-1">
          <CalendarDays className="w-5 h-5 text-[#B8860B] shrink-0" />
          <span className={`${rowLabel} mr-1`}>From</span>
          <input
            type="date"
            value={draft.start}
            max={draft.end || undefined}
            onChange={(e) => setDraft((d) => ({ ...d, start: e.target.value }))}
            className="flex-1 min-w-[150px] px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 focus:outline-none focus:border-[#D4AF37]"
          />
          <span className={rowLabel}>To</span>
          <input
            type="date"
            value={draft.end}
            min={draft.start || undefined}
            onChange={(e) => setDraft((d) => ({ ...d, end: e.target.value }))}
            className="flex-1 min-w-[150px] px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 focus:outline-none focus:border-[#D4AF37]"
          />
          <button
            type="button"
            disabled={!periodValid || !periodChanged}
            onClick={() => setPeriod(draft)}
            className="px-4 py-2.5 rounded-xl bg-slate-900 text-[#D4AF37] text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Apply
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 px-1 text-xs font-semibold text-slate-500">
          <CalendarDays className="w-4 h-4 text-[#B8860B] shrink-0" />
          Open debit as of today (not affected by the period)
        </div>
      )}

      <div className="flex gap-1 p-1 rounded-xl bg-slate-100 w-full">
        {(['customer', 'tag'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setQuery('');
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-wider text-center ${mode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
          >
            {m === 'customer' ? 'Customer' : 'Tag'}
          </button>
        ))}
      </div>

      <div ref={boxRef} className="relative">
        <button
          type="button"
          disabled={listLoading}
          onClick={() => setOpen((o) => !o)}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white hover:border-[#D4AF37] transition-all text-left disabled:opacity-60"
        >
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#D4AF37] to-[#B8860B] text-white flex items-center justify-center font-bold shrink-0">
            {selectedLabel ? selectedLabel.charAt(0).toUpperCase() : <UserRound className="w-4 h-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className={rowLabel}>{selectedId.startsWith(TAG_PREFIX) ? 'Tag' : 'Customer'}</div>
            <div className="font-bold text-slate-900 truncate">{listLoading ? 'Loading...' : selectedLabel || (mode === 'tag' ? 'Choose a tag' : 'Choose a customer')}</div>
          </div>
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>

        {open ? (
          <div className="absolute z-40 mt-2 w-full bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-2 border-b border-slate-100 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-5 top-1/2 -translate-y-1/2" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={mode === 'tag' ? 'Type a tag...' : 'Type a customer name...'}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div className="max-h-40 overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <div className="px-4 py-6 text-center text-sm text-slate-400">{mode === 'tag' ? 'No tag found' : 'No customer found'}</div>
              ) : (
                filtered.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(c.id);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full text-left px-4 py-2.5 text-sm hover:bg-amber-50 truncate ${c.id === selectedId ? 'bg-amber-50 font-bold text-slate-900' : 'text-slate-700'}`}
                  >
                    {c.name}
                  </button>
                ))
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
