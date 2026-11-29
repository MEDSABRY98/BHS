'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  /** small coloured dot before the label (e.g. green = done) */
  dot?: string;
}

interface OptionSelectProps {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  /** shows a search box inside the list (long lists such as people) */
  searchable?: boolean;
  className?: string;
}

/** Drop-down in the same look as PersonSelect: rounded list, gold focus ring, tick on the chosen row. */
export default function OptionSelect({ options, value, onChange, searchable = false, className = '' }: OptionSelectProps) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const current = options.find((o) => o.value === value) || options[0];
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return options.filter((o) => !t || o.label.toLowerCase().includes(t));
  }, [options, q]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  useEffect(() => {
    if (open) setActive(Math.max(0, list.findIndex((o) => o.value === value)));
    else setQ('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(list.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (list[active]) pick(list[active].value);
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`} onKeyDown={searchable ? undefined : onKey}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-11 px-4 rounded-xl border bg-white text-sm font-semibold text-slate-800 flex items-center justify-between gap-2 transition-colors cursor-pointer ${open ? 'border-[#C4A052] ring-4 ring-[#C4A052]/15' : 'border-slate-200 hover:border-slate-300'}`}
      >
        <span className="flex items-center gap-2 truncate" dir="auto">
          {current?.dot && <span className={`w-2 h-2 rounded-full shrink-0 ${current.dot}`} />}
          <span className="truncate">{current?.label}</span>
        </span>
        <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 bg-white rounded-2xl border border-slate-200 shadow-xl p-2 animate-in fade-in zoom-in-95 duration-150">
          {searchable && (
            <div className="relative mb-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                autoFocus
                value={q}
                onChange={(e) => { setQ(e.target.value); setActive(0); }}
                onKeyDown={onKey}
                placeholder="Search…"
                dir="auto"
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]"
              />
            </div>
          )}
          <div ref={listRef} className="max-h-56 overflow-y-auto space-y-0.5">
            {list.map((o, i) => {
              const chosen = o.value === value;
              return (
                <button
                  key={o.value || '__all'}
                  type="button"
                  data-i={i}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(o.value)}
                  className={`w-full px-3 py-2.5 rounded-xl text-sm text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${i === active ? 'bg-[#C4A052]/10' : ''} ${chosen ? 'font-bold text-black' : 'font-semibold text-slate-600'}`}
                >
                  <span className="flex items-center gap-2 truncate" dir="auto">
                    {o.dot && <span className={`w-2 h-2 rounded-full shrink-0 ${o.dot}`} />}
                    <span className="truncate">{o.label}</span>
                  </span>
                  {chosen && <Check className="w-4 h-4 text-[#C4A052] shrink-0" />}
                </button>
              );
            })}
            {!list.length && <p className="px-3 py-3 text-sm font-semibold text-slate-400 text-center">No results</p>}
          </div>
        </div>
      )}
    </div>
  );
}
