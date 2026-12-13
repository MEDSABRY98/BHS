'use client';

// The dropdown of the tools: a button that opens a rounded list (closes on outside click / Escape, arrow keys move).
// The list is positioned on the page (fixed), so it is not cut inside a scrolling box or a table.

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
}

export default function SelectBox({ value, options, onChange, ariaLabel }: { value: string; options: SelectOption[]; onChange: (value: string) => void; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number }>({ left: 0, width: 0 });
  const root = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const hide = () => setOpen(false);
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open]);

  const choose = (v: string) => {
    onChange(v);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return setOpen(false);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setActive(Math.max(0, options.findIndex((o) => o.value === value)));
        return setOpen(true);
      }
      setActive((i) => (e.key === 'ArrowDown' ? Math.min(options.length - 1, i + 1) : Math.max(0, i - 1)));
    }
    if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault();
      choose(options[active].value);
    }
  };

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const room = window.innerHeight - r.bottom;
          const need = options.length * 40 + 20;
          setPos({ left: r.left, width: Math.max(r.width, 160), ...(room < need && r.top > room ? { bottom: window.innerHeight - r.top + 8 } : { top: r.bottom + 8 }) });
          setActive(Math.max(0, options.findIndex((o) => o.value === value)));
          setOpen((o) => !o);
        }}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border bg-white px-3 py-2 text-left text-sm font-bold text-slate-800 outline-none transition-colors ${open ? 'border-[#C4A052]' : 'border-slate-200 hover:border-slate-300'}`}
      >
        <span className="truncate">{current?.label}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul role="listbox" style={pos} className="fixed z-50 overflow-hidden rounded-2xl border border-slate-100 bg-white p-1.5 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.25)]">
          {options.map((o, i) => (
            <li key={o.value} role="option" aria-selected={o.value === value}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o.value)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${i === active ? 'bg-slate-100' : ''} ${o.value === value ? 'font-black text-[#182E56]' : 'font-bold text-slate-600'}`}
              >
                <span>{o.label}</span>
                {o.value === value && <Check className="h-4 w-4 shrink-0 text-[#C4A052]" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
