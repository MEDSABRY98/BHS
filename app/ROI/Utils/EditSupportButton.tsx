'use client';

// Edit button for any ROI card: opens that card's supports in the Overview input screen, in edit mode.

import { useMemo } from 'react';
import { Pencil } from 'lucide-react';
import { useModuleRights } from '@/app/Components/Auth/useModuleRights';
import { UseRoi } from '../Context/RoiContext';
import type { RoiResult, SupportRecord } from './Types';

export default function EditSupportButton({ results, title = 'Edit' }: { results: RoiResult[]; title?: string }) {
  const rights = useModuleRights('roi');
  const { startEdit } = UseRoi();

  const entries = useMemo(() => {
    const seen = new Map<string, SupportRecord>();
    for (const r of results) for (const m of r.months) for (const e of m.entries) seen.set(e.id, e);
    return Array.from(seen.values()).sort(
      (a, b) => b.month.localeCompare(a.month) || a.customerName.localeCompare(b.customerName),
    );
  }, [results]);

  if (!rights.canEdit || !entries.length) return null;

  return (
    <button
      type="button"
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        startEdit(entries);
      }}
      className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-[#B8860B] hover:border-[#D4AF37] hover:bg-amber-50 shrink-0 transition-colors"
    >
      <Pencil className="w-4 h-4" />
    </button>
  );
}
