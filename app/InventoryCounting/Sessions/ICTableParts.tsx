'use client';

// Shared pieces of the counting tables: 50-row pages, the page bar, the segmented filter and the lot cell.

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const IC_PAGE_SIZE = 50;

/** Splits the (already filtered) rows into pages of 50; back to page 1 when `resetKey` changes. */
export function usePaged<T>(rows: T[], resetKey: string, size = IC_PAGE_SIZE) {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [resetKey]);
  const totalPages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, totalPages);
  const pageRows = useMemo(() => rows.slice((current - 1) * size, current * size), [rows, current, size]);
  return { pageRows, page: current, totalPages, setPage, total: rows.length, size };
}

export function PagerBar({ page, totalPages, setPage, total, size, noun = 'rows' }: { page: number; totalPages: number; setPage: (p: number) => void; total: number; size: number; noun?: string }) {
  if (total <= size) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(page * size, total);
  const pages = Array.from({ length: totalPages }, (_, i) => i + 1).filter((n) => n === 1 || n === totalPages || Math.abs(n - page) <= 1);
  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-100 bg-slate-50/40">
      <span className="text-xs font-bold text-slate-400">
        Showing <span className="text-slate-800 font-black">{from.toLocaleString()}</span> to <span className="text-slate-800 font-black">{to.toLocaleString()}</span> of{' '}
        <span className="text-slate-800 font-black">{total.toLocaleString()}</span> {noun}
      </span>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1} className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center" aria-label="Previous page">
          <ChevronLeft className="w-4 h-4" />
        </button>
        {pages.map((n, i) => (
          <span key={n} className="flex items-center gap-1.5">
            {i > 0 && n - pages[i - 1] > 1 && <span className="text-slate-300 text-xs font-black">…</span>}
            <button type="button" onClick={() => setPage(n)} className={`w-9 h-9 rounded-xl text-xs font-black transition-all ${page === n ? 'bg-[#0f0f0f] text-[#D4AF37] shadow-sm' : 'bg-white border border-slate-200 text-slate-500 hover:bg-slate-50'}`}>
              {n}
            </button>
          </span>
        ))}
        <button type="button" onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page === totalPages} className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center" aria-label="Next page">
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

/** One row of tabs-like buttons (All / Differences / Not Counted ...): equal width, one shared pill. */
export function Segmented<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div className="inline-flex bg-slate-100 p-1 rounded-xl shrink-0">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => onChange(it.id)}
          className={`h-9 px-4 rounded-lg text-xs font-black uppercase tracking-wider whitespace-nowrap transition-all ${value === it.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
        >
          {it.label}
          {it.count !== undefined && <span className={`ml-1.5 ${value === it.id ? 'text-[#B8860B]' : 'text-slate-400'}`}>{it.count.toLocaleString()}</span>}
        </button>
      ))}
    </div>
  );
}

/** Lot number with its expiry date under it (same in every counting table). */
export function LotCell({ lot, expiry }: { lot?: string; expiry?: string }) {
  return (
    <>
      <div className="font-bold text-slate-700">{lot || '-'}</div>
      {expiry && <div className="text-xs text-slate-400 font-semibold">{expiry}</div>}
    </>
  );
}
