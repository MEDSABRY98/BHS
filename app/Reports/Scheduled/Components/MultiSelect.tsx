'use client';

// Multi-select dropdown for "who gets what" in Scheduled Reports.
// value = the picked ids; an empty list means "everyone" (the first option clears the pick).

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, Users } from 'lucide-react';

export type MultiOption = { value: string; label: string; hint?: string; icon?: React.ReactNode };

interface Props {
  value: string[];
  options: MultiOption[]; // the real choices (without "all")
  onChange: (value: string[]) => void;
  allLabel?: string;
  allHint?: string;
  disabled?: boolean;
  searchPlaceholder?: string;
  className?: string;
  noun?: string; // 'salespersons' by default ("3 salespersons")
  hideAll?: boolean; // no "all" row (an empty pick then just means nothing is picked)
  icon?: React.ReactNode;
  emptyText?: string; // footer text when nothing is picked
  hideFooter?: boolean; // no "N selected" / Done bar
  single?: boolean; // pick one: choosing a row replaces the pick and closes the list
  hideSearch?: boolean; // no search box (a short list)
  matchWidth?: boolean; // list as wide as the button
}

export default function MultiSelect({ value, options, onChange, allLabel = 'All salespersons', allHint = 'The full report', disabled, searchPlaceholder = 'Search...', className = '', noun = 'salespersons', hideAll = false, icon, emptyText = 'Everyone', hideFooter = false, single = false, hideSearch = false, matchWidth = false }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const labelOf = (v: string) => options.find((o) => o.value === v)?.label || v;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q) || (o.hint || '').toLowerCase().includes(q)) : options;
  }, [options, query]);

  const place = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = matchWidth ? r.width : Math.max(r.width, 260);
    const spaceBelow = window.innerHeight - r.bottom;
    const up = spaceBelow < 340 && r.top > spaceBelow;
    const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
    setPos({ left, top: up ? r.top - 6 : r.bottom + 6, width, up });
  };

  useLayoutEffect(() => {
    if (open) place();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setTimeout(() => searchRef.current?.focus(), 0);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btnRef.current?.contains(t) && !listRef.current?.contains(t)) setOpen(false);
    };
    const onMove = (e: Event) => {
      if (listRef.current && e.target instanceof Node && listRef.current.contains(e.target)) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onEsc, true);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onEsc, true);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  const toggle = (v: string) => {
    if (single) {
      onChange([v]);
      setOpen(false);
      return;
    }
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  };

  const all = value.length === 0;
  const text = all ? allLabel : value.length === 1 ? labelOf(value[0]) : `${value.length} ${noun}`;
  const title = all ? allLabel : value.map(labelOf).join(', ');

  const row = (key: string, selected: boolean, onClick: () => void, icon: React.ReactNode, label: string, hint?: string) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-sm text-left transition-colors hover:bg-amber-50 ${selected ? 'text-slate-900 font-black' : 'text-slate-700 font-semibold'}`}
    >
      <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${selected ? 'bg-[#0a0f1d] border-[#0a0f1d] text-[#D4AF37]' : 'border-slate-300 bg-white'}`}>
        {selected && <Check className="w-3.5 h-3.5" />}
      </span>
      {icon}
      <span className="flex-1 min-w-0">
        <span className="block truncate" dir="auto">
          {label}
        </span>
        {hint && <span className="block text-[11px] font-semibold text-slate-400 truncate">{hint}</span>}
      </span>
    </button>
  );

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        title={title}
        onClick={() => setOpen((v) => !v)}
        className={`h-11 px-3 rounded-xl text-sm w-full flex items-center gap-2 border font-bold text-left transition-all disabled:opacity-60 disabled:cursor-default ${
          open ? 'border-[#D4AF37] ring-4 ring-[#D4AF37]/15 bg-white' : all ? 'border-slate-200 bg-white text-slate-800 hover:border-slate-300' : 'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300'
        } ${className}`}
      >
        {icon ?? <Users className={`w-4 h-4 shrink-0 ${all ? 'text-slate-500' : 'text-amber-600'}`} />}
        <span className="flex-1 min-w-0 truncate" dir="auto">
          {text}
        </span>
        {!all && value.length > 1 && <span className="min-w-5 h-5 px-1 rounded-full bg-[#0a0f1d] text-[#D4AF37] text-[10px] font-black flex items-center justify-center shrink-0">{value.length}</span>}
        <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && pos && typeof document !== 'undefined' && createPortal(
        <div
          ref={listRef}
          style={{ position: 'fixed', left: pos.left, width: pos.width, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
          className="z-[300] bg-white rounded-2xl border border-slate-200/80 shadow-[0_16px_48px_-12px_rgba(15,23,42,0.35)] overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        >
          {!hideSearch && <div className="p-2 border-b border-slate-100">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-100 text-sm font-semibold outline-none focus:border-[#D4AF37]/60"
              />
            </div>
          </div>}
          <div className="max-h-64 overflow-y-auto p-1.5">
            {!hideAll && !query.trim() && row('__all', all, () => onChange([]), <Users className="w-4 h-4 text-slate-500 shrink-0" />, allLabel, allHint)}
            {filtered.map((o) => row(o.value, value.includes(o.value), () => toggle(o.value), o.icon, o.label, o.hint))}
            {filtered.length === 0 && <p className="px-3 py-5 text-center text-xs font-bold text-slate-400">No matches</p>}
          </div>
          {!hideFooter && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-100 bg-slate-50">
              <span className="text-[11px] font-bold text-slate-400">{all ? emptyText : `${value.length} selected`}</span>
              <button type="button" onClick={() => setOpen(false)} className="h-8 px-4 rounded-lg bg-[#0a0f1d] text-[#D4AF37] text-xs font-black">
                Done
              </button>
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
