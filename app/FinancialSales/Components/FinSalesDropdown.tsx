'use client';

// Custom dropdown for Financial Sales (replaces the browser's select / datalist).
// Opens in a portal so it is never clipped by a popup; searchable; `allowCustom` lets the user type a new value (employee names).

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

interface DropdownProps {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  searchable?: boolean;
  allowCustom?: boolean;
  className?: string;
  autoFocus?: boolean;
}

export default function Dropdown({ value, onChange, options, placeholder = 'Choose…', searchable = false, allowCustom = false, className = '', autoFocus = false }: DropdownProps) {
  const btnRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);

  const place = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const up = window.innerHeight - r.bottom < 300 && r.top > window.innerHeight - r.bottom;
    setPos({ left: r.left, top: up ? r.top - 6 : r.bottom + 6, width: r.width, up });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || listRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onMove = (e: Event) => {
      if (listRef.current?.contains(e.target as Node)) return;
      place();
    };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  const q = (allowCustom ? value : query).trim().toLowerCase();
  const filtered = useMemo(() => (q ? options.filter((o) => o.toLowerCase().includes(q)) : options), [options, q]);
  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    setQuery('');
  };

  const box = 'w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm outline-none transition-all flex items-center gap-2';
  const state = open ? 'border-[#D4AF37] ring-2 ring-[#D4AF37]/30 bg-white' : 'border-slate-200 hover:border-slate-300';

  return (
    <div ref={btnRef} className={`relative ${className}`}>
      {allowCustom ? (
        <div className={`${box} ${state}`}>
          <input
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder={placeholder}
            autoFocus={autoFocus}
            className="flex-1 min-w-0 bg-transparent outline-none text-slate-800 font-medium"
          />
          <button type="button" tabIndex={-1} onClick={() => setOpen((o) => !o)} className="text-slate-400 hover:text-slate-600">
            <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen((o) => !o)} className={`${box} ${state} text-left`}>
          <span className={`flex-1 min-w-0 truncate font-medium ${value ? 'text-slate-800' : 'text-slate-400'}`}>{value || placeholder}</span>
          <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      )}

      {open && pos && typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={listRef}
            style={{ position: 'fixed', left: pos.left, width: Math.max(pos.width, 200), top: pos.up ? undefined : pos.top, bottom: pos.up ? window.innerHeight - pos.top : undefined, zIndex: 100 }}
            className="bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            {searchable && !allowCustom && (
              <div className="relative p-2 border-b border-slate-100">
                <Search className="w-4 h-4 text-slate-400 absolute left-5 top-1/2 -translate-y-1/2" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search…"
                  className="w-full pl-8 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-[#D4AF37]"
                />
              </div>
            )}
            <div className="max-h-60 overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <p className="px-3 py-3 text-xs font-bold text-slate-400">{allowCustom && value.trim() ? 'New value — it will be used as typed' : 'Nothing found'}</p>
              ) : (
                filtered.map((o) => {
                  const active = o === value;
                  return (
                    <button
                      key={o}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pick(o)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors ${active ? 'bg-[#D4AF37]/10 text-[#8a6508] font-bold' : 'text-slate-700 hover:bg-slate-50'}`}
                    >
                      <span className="truncate">{o}</span>
                      {active && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
