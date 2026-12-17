'use client';

// ROI PDF: which sales figures to print - the support month only, or the support month + the two months before it.

import { useEffect } from 'react';
import { CalendarDays, CalendarRange } from 'lucide-react';
import type { SalesRange } from './RoiCalc';

export default function SalesRangeDialog({ onPick, onCancel }: { onPick: (r: SalesRange) => void; onCancel: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const opt = 'w-full flex items-center gap-3 px-4 py-3.5 rounded-xl border border-slate-200 bg-white text-left hover:border-[#D4AF37] hover:bg-amber-50 transition-colors';
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
      onMouseDown={(e) => {
        e.stopPropagation();
        onCancel();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-3"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h3 className="font-black text-slate-900 text-lg tracking-tight">Sales figures</h3>
        <button type="button" autoFocus className={opt} onClick={() => onPick('month')}>
          <CalendarDays className="w-5 h-5 text-[#B8860B] shrink-0" />
          <span className="font-bold text-slate-800 text-sm">Support month only</span>
        </button>
        <button type="button" className={opt} onClick={() => onPick('three')}>
          <CalendarRange className="w-5 h-5 text-[#B8860B] shrink-0" />
          <span className="font-bold text-slate-800 text-sm">Last 3 months (support month + 2 before)</span>
        </button>
        <button type="button" onClick={onCancel} className="w-full py-2 text-sm font-bold text-slate-400 hover:text-slate-600">
          Cancel
        </button>
      </div>
    </div>
  );
}
