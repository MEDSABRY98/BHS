'use client';

import { useEffect, useState } from 'react';
import { GitMerge, Loader2, X } from 'lucide-react';
import NiceSelect from '@/app/Reports/Scheduled/Components/NiceSelect';

interface MergeDialogProps {
  open: boolean;
  kind: string; // 'account' | 'project'
  sourceName: string;
  options: { id: string; name: string }[]; // the others it can be merged into
  busy: boolean;
  onConfirm: (targetId: string) => void;
  onCancel: () => void;
}

export default function MergeDialog({ open, kind, sourceName, options, busy, onConfirm, onCancel }: MergeDialogProps) {
  const [target, setTarget] = useState('');
  useEffect(() => {
    if (open) setTarget('');
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => !busy && onCancel()}>
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl animate-in fade-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <GitMerge className="w-5 h-5 text-[#C4A052]" /> Merge {kind}
          </h3>
          <button onClick={onCancel} disabled={busy} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <div className="space-y-1">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Merge</span>
            <p className="px-4 h-11 flex items-center rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800" dir="auto">{sourceName}</p>
          </div>
          <div className="space-y-1">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Into (this name stays)</span>
            <NiceSelect value={target} onChange={setTarget} disabled={busy} searchPlaceholder={`Search ${kind}...`} options={[{ value: '', label: `Choose the ${kind}...` }, ...options.map((o) => ({ value: o.id, label: o.name }))]} />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
          <button onClick={onCancel} disabled={busy} className="h-11 px-5 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50">
            Cancel
          </button>
          <button onClick={() => target && onConfirm(target)} disabled={busy || !target} className="h-11 px-6 rounded-xl bg-black text-[#C4A052] text-sm font-bold flex items-center gap-2 disabled:opacity-40">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitMerge className="w-4 h-4" />} Merge
          </button>
        </div>
      </div>
    </div>
  );
}
