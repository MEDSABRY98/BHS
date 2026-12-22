'use client';

import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { LucideIcon, Search, ChevronDown, Check } from 'lucide-react';
import { COLORS } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';

export const CARD = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';
export const PAGE = 'space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500';

export function PageHeader({ title, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div>
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">{title}</h2>
      </div>
      {children && <div className="flex items-center gap-2 flex-wrap">{children}</div>}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="w-full sm:w-72 pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] transition-all" />
      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
    </div>
  );
}

export function ExcelButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} title="Export to Excel"
      className="h-10 px-4 flex items-center gap-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 shadow-sm font-bold text-sm">
      Excel
    </button>
  );
}

type Tone = 'emerald' | 'slate' | 'red' | 'indigo' | 'amber' | 'sky';
const TONES: Record<Tone, { chip: string; mark: string }> = {
  emerald: { chip: 'bg-emerald-100 text-emerald-600', mark: 'text-emerald-600' },
  slate: { chip: 'bg-slate-100 text-slate-600', mark: 'text-slate-600' },
  red: { chip: 'bg-red-100 text-red-600', mark: 'text-red-600' },
  indigo: { chip: 'bg-indigo-100 text-indigo-600', mark: 'text-indigo-600' },
  amber: { chip: 'bg-amber-100 text-amber-600', mark: 'text-amber-600' },
  sky: { chip: 'bg-sky-100 text-sky-600', mark: 'text-sky-600' },
};

export function Delta({ value, invert = false, suffix = '%' }: { value: number | null; invert?: boolean; suffix?: string }) {
  if (value == null || !Number.isFinite(value)) return null;
  const good = invert ? value <= 0 : value >= 0;
  return (
    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${good ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
      {value >= 0 ? '+' : ''}{Number(value.toFixed(1))}{suffix}
    </span>
  );
}

export function Kpi({ label, value, icon: Icon, tone = 'slate', sub, badge, dark = false }: {
  label: string; value: string; icon: LucideIcon; tone?: Tone; sub?: string; badge?: ReactNode; dark?: boolean;
}) {
  if (dark) {
    return (
      <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-6 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.2)] relative overflow-hidden group">
        <div className="absolute top-0 right-0 p-6 opacity-10 group-hover:opacity-20 transition-opacity"><Icon className="w-24 h-24 text-[#D4AF37]" /></div>
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-white/10 text-[#D4AF37] flex items-center justify-center backdrop-blur-md"><Icon className="w-5 h-5" /></div>
            <h3 className="font-bold text-slate-300 uppercase tracking-wider text-xs">{label}</h3>
          </div>
          <div className="font-mono font-black text-3xl text-white">{value}</div>
          <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-[#D4AF37]">{sub}{badge}</div>
        </div>
      </div>
    );
  }
  const t = TONES[tone];
  return (
    <div className={`${CARD} p-6 relative overflow-hidden group`}>
      <div className="absolute top-0 right-0 p-6 opacity-10 group-hover:opacity-20 transition-opacity"><Icon className={`w-24 h-24 ${t.mark}`} /></div>
      <div className="relative z-10">
        <div className="flex items-center gap-3 mb-4">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${t.chip}`}><Icon className="w-5 h-5" /></div>
          <h3 className="font-bold text-slate-500 uppercase tracking-wider text-xs">{label}</h3>
        </div>
        <div className="font-mono font-black text-3xl text-slate-800">{value}</div>
        {(sub || badge) && <div className="mt-2 flex items-center gap-2 text-xs font-medium text-slate-400">{badge}{sub}</div>}
      </div>
    </div>
  );
}

export function Panel({ title, subtitle, right, children, className = '' }: { title: string; subtitle?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`${CARD} p-6 ${className}`}>
      <div className="mb-5 flex justify-between items-end gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-800">{title}</h3>
          {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

export function Pills<T extends string>({ items, value, onChange, equal = false }: { items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; equal?: boolean }) {
  return (
    <div className="inline-flex flex-nowrap gap-1 p-1 bg-slate-100 rounded-xl max-w-full overflow-x-auto no-scrollbar">
      {items.map(([id, label]) => (
        <button key={id} onClick={() => onChange(id)}
          className={`${equal ? 'px-4 text-sm' : 'px-3 text-[13px]'} py-2 rounded-lg font-bold transition-all whitespace-nowrap shrink-0 ${equal ? 'w-56 text-center' : ''} ${value === id ? 'bg-slate-900 text-[#D4AF37] shadow' : 'text-slate-500 hover:text-slate-800'}`}>{label}</button>
      ))}
    </div>
  );
}

export interface SelectOption { value: string; label: string; hint?: string }
export function Select({ value, onChange, options, label, className = '', minWidth = 180, align = 'left' }: {
  value: string; onChange: (v: string) => void; options: SelectOption[]; label?: string; className?: string; minWidth?: number; align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const current = options.find(o => o.value === value);
  const searchable = options.length > 8;
  const list = useMemo(() => (q.trim() ? options.filter(o => o.label.toLowerCase().includes(q.toLowerCase())) : options), [options, q]);
  return (
    <div ref={ref} className={`relative ${className}`} style={{ minWidth }}>
      <button type="button" onClick={() => { setOpen(o => !o); setQ(''); }}
        className={`w-full flex items-center justify-between gap-3 pl-4 pr-3 py-2 bg-white border rounded-xl text-sm font-bold text-slate-800 transition-all shadow-sm ${open ? 'border-[#D4AF37] ring-2 ring-[#D4AF37]/20' : 'border-slate-200 hover:border-slate-300'}`}>
        <span className="flex items-center gap-2 truncate">{label && <span className="text-slate-400 font-semibold">{label}</span>}<span className="truncate">{current?.label ?? '—'}</span></span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180 text-[#B8860B]' : ''}`} />
      </button>
      {open && (
        <div className={`absolute z-50 mt-2 ${align === 'right' ? 'right-0' : 'left-0'} min-w-full w-max max-w-[360px] bg-white rounded-2xl border border-slate-200/70 shadow-[0_12px_40px_-8px_rgba(15,23,42,0.25)] overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150`}>
          {searchable && (
            <div className="p-2 border-b border-slate-100">
              <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 border border-transparent focus:bg-white focus:border-[#D4AF37] focus:outline-none" />
            </div>
          )}
          <div className="max-h-72 overflow-y-auto p-1.5">
            {list.length === 0 && <div className="px-3 py-4 text-center text-sm text-slate-400">No results</div>}
            {list.map(o => {
              const active = o.value === value;
              return (
                <button key={o.value} type="button" onClick={() => { onChange(o.value); setOpen(false); }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm text-left transition-colors ${active ? 'bg-slate-900 text-[#D4AF37] font-bold' : 'text-slate-700 font-medium hover:bg-slate-50'}`}>
                  <span className="truncate">{o.label}</span>
                  {active ? <Check className="w-4 h-4 shrink-0" /> : o.hint ? <span className="text-xs text-slate-400">{o.hint}</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function Badge({ children, tone }: { children: ReactNode; tone: 'good' | 'bad' | 'warn' | 'neutral' | 'info' }) {
  const m = { good: 'bg-emerald-100 text-emerald-700', bad: 'bg-red-100 text-red-700', warn: 'bg-amber-100 text-amber-700', neutral: 'bg-slate-100 text-slate-600', info: 'bg-indigo-100 text-indigo-700' }[tone];
  return <span className={`inline-block text-xs font-bold px-2.5 py-0.5 rounded-full ${m}`}>{children}</span>;
}

export const gpTone = (p: number): 'good' | 'bad' | 'warn' => (p < 0 ? 'bad' : p < 10 ? 'warn' : 'good');

export function ShareBar({ value, color = COLORS.gold }: { value: number; color?: string }) {
  return (
    <div className="flex items-center gap-2 justify-center">
      <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} /></div>
      <span className="font-mono text-xs text-slate-600 w-12 text-right">{Number(value.toFixed(1))}%</span>
    </div>
  );
}

export function TableCard({ children }: { children: ReactNode }) {
  return <div className={`${CARD} overflow-hidden`}><div className="overflow-x-auto">{children}</div></div>;
}
export const THEAD = 'text-xs uppercase text-white font-bold tracking-[0.1em] bg-slate-900 text-center';
export const THCELL = 'px-4 py-4 whitespace-nowrap text-center cursor-pointer hover:text-[#D4AF37] transition-colors';

export type InsightItem = { tone: 'good' | 'bad' | 'info'; title: string; text: string };
export function InsightGrid({ items }: { items: InsightItem[] }) {
  const cls = { good: 'bg-emerald-100 text-emerald-600 border-emerald-200', bad: 'bg-red-100 text-red-600 border-red-200', info: 'bg-indigo-100 text-indigo-600 border-indigo-200' };
  const sym = { good: '▲', bad: '!', info: 'i' };
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {items.map((i, n) => (
        <div key={n} className={`${CARD} p-5 flex gap-4 items-start`}>
          <div className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center font-black ${cls[i.tone]}`}>{sym[i.tone]}</div>
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">{i.title}</div>
            <div className="text-sm text-slate-700 font-medium mt-1 leading-relaxed">{i.text}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export const tooltipStyle = { borderRadius: '12px', border: 'none', boxShadow: '0 4px 20px -4px rgba(0,0,0,0.1)' };
