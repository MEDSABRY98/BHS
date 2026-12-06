'use client';

// Confirmation popup for destructive actions in Notes (replaces the browser's confirm box).

import { useEffect } from 'react';
import { Loader2, Trash2 } from 'lucide-react';

export interface ConfirmState {
  title: string;
  message: string;
  detail?: string; // what is deleted, shown in a small box
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
}

export default function ConfirmDialog({ state, busy, onClose }: { state: ConfirmState | null; busy: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [state, busy, onClose]);

  if (!state) return null;
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-150" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="alertdialog" aria-modal="true" className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-150">
        <div className="px-6 pt-7 pb-5 flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center mb-4">
            <Trash2 className="w-6 h-6 text-rose-500" />
          </div>
          <h3 className="text-lg font-black text-slate-900 tracking-tight">{state.title}</h3>
          <p className="mt-2 text-sm font-medium text-slate-500 leading-relaxed">{state.message}</p>
          {state.detail && <p className="mt-3 w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-sm font-bold text-slate-700 truncate" dir="auto">{state.detail}</p>}
        </div>
        <div className="flex gap-2 px-6 pb-6">
          <button onClick={onClose} disabled={busy} className="flex-1 h-11 rounded-xl text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-all disabled:opacity-50">
            Cancel
          </button>
          <button onClick={() => void state.onConfirm()} disabled={busy} className="flex-1 h-11 inline-flex items-center justify-center gap-2 rounded-xl text-sm font-bold text-white bg-rose-500 hover:bg-rose-600 shadow-md shadow-rose-500/20 transition-all disabled:opacity-60">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} {state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
