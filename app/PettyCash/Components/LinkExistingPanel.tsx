'use client';

// Links transfer requests / payment vouchers that were made earlier (not through Petty Cash) to a petty cash.
import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Search } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { linkExistingRecords, listLinkableRecords } from '../Service/PettyCashService';
import { formatAmount, type PettyCash } from '../Utils/PettyCashTypes';
import type { LinkableRecord, PettyCashLinkKind } from '../Utils/PettyCashLink';

interface Props {
  kind: PettyCashLinkKind;
  petty: PettyCash;
  onLinked: (ids: string[]) => void;
}

export default function LinkExistingPanel({ kind, petty, onLinked }: Props) {
  const [rows, setRows] = useState<LinkableRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listLinkableRecords(kind, petty.ID)
      .then((r) => {
        if (cancelled) return;
        // the employee's own records first
        const name = petty.EMPLOYEE_NAME.trim().toLowerCase();
        setRows([...r.filter((x) => x.party.trim().toLowerCase() === name), ...r.filter((x) => x.party.trim().toLowerCase() !== name)]);
      })
      .catch((e) => !cancelled && toast.error(e?.message || 'Could not load the records'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [kind, petty.ID, petty.EMPLOYEE_NAME]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter((r) => `${r.id} ${r.party} ${r.description} ${r.date} ${r.amount}`.toLowerCase().includes(t));
  }, [rows, q]);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const save = async () => {
    setSaving(true);
    try {
      const linked = await linkExistingRecords(kind, petty.ID, Array.from(picked));
      if (!linked.length) return toast.error('These records are already linked');
      toast.success(`${linked.length} linked`);
      onLinked(linked);
    } catch (e: any) {
      toast.error(e?.message || 'Could not link');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="flex-1 overflow-y-auto p-6 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search number, name, amount or description" className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-200 text-sm font-semibold outline-none focus:border-[#D4AF37]" />
        </div>
        {loading ? (
          <div className="py-10 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm font-bold text-slate-400">{rows.length ? 'No match' : 'No records'}</p>
        ) : (
          <div className="space-y-2">
            {shown.map((r) => {
              const on = picked.has(r.id);
              return (
                <button key={r.id} type="button" onClick={() => toggle(r.id)} className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl border-2 text-left transition-all ${on ? 'border-[#D4AF37] bg-amber-50/60' : 'border-slate-100 hover:border-slate-200'}`}>
                  <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${on ? 'bg-[#0a0f1d] border-[#0a0f1d] text-[#D4AF37]' : 'border-slate-300'}`}>{on && <Check className="w-3.5 h-3.5" />}</span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2 text-sm font-black text-slate-800">
                      {r.id}
                      <span className="text-xs font-semibold text-slate-400">{r.date}</span>
                    </span>
                    <span className="block text-xs font-semibold text-slate-500 truncate" dir="auto">
                      {[r.party, r.description].filter(Boolean).join(' · ')}
                    </span>
                    {r.linkedTo.length > 0 && <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-[10px] font-black">Also linked to {r.linkedTo.join(', ')}</span>}
                  </span>
                  <span className="text-sm font-black text-slate-800 whitespace-nowrap">
                    {r.currency} {formatAmount(r.amount)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="px-6 py-4 border-t border-slate-100 flex items-center gap-3">
        <span className="flex-1 text-xs font-bold text-slate-400">{picked.size} selected</span>
        <button type="button" onClick={() => void save()} disabled={saving || picked.size === 0} className="h-11 px-6 rounded-xl bg-gradient-to-r from-amber-600 to-yellow-600 text-white text-sm font-black hover:brightness-105 flex items-center gap-2 disabled:opacity-50">
          {saving && <Loader2 className="w-4 h-4 animate-spin" />} Link selected
        </button>
      </div>
    </>
  );
}
