'use client';

// Delete button for any ROI card: removes every support entry behind the given results (after a confirmation).

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { useModuleRights } from '@/app/Components/Auth/useModuleRights';
import { UseRoi } from '../Context/RoiContext';
import { DeleteSupport } from '../Service/RoiService';
import ConfirmDialog from './ConfirmDialog';
import { money } from './Mini';
import type { RoiResult, SupportRecord } from './Types';

export default function DeleteSupportButton({ results, title = 'Delete' }: { results: RoiResult[]; title?: string }) {
  const rights = useModuleRights('roi');
  const { refresh } = UseRoi();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!rights.canDelete) return null;

  const entries = (() => {
    const seen = new Map<string, SupportRecord>();
    for (const r of results) for (const m of r.months) for (const e of m.entries) seen.set(e.id, e);
    return Array.from(seen.values());
  })();
  if (!entries.length) return null;

  const run = async () => {
    setBusy(true);
    let failed = '';
    let done = 0;
    for (const e of entries) {
      const res = await DeleteSupport(e.id);
      if (!res.success) {
        failed = res.error;
        break;
      }
      done++;
    }
    setBusy(false);
    setAsking(false);
    if (failed) toast.error(done ? `${failed} (${done} of ${entries.length} deleted)` : failed);
    else toast.success(entries.length > 1 ? `${entries.length} supports deleted` : 'Support deleted');
    void refresh();
  };

  return (
    <>
      <button
        type="button"
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          setAsking(true);
        }}
        className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 text-red-500 hover:bg-red-50 hover:border-red-200 shrink-0 transition-colors"
      >
        <Trash2 className="w-4 h-4" />
      </button>
      {asking ? (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmDialog
            title="Do you want to delete this support?"
            details={[
              { label: 'Support entries', value: String(entries.length) },
              { label: 'Total amount', value: money(entries.reduce((a, e) => a + e.amount, 0)) },
            ]}
            busy={busy}
            onConfirm={() => void run()}
            onCancel={() => !busy && setAsking(false)}
          />
        </div>
      ) : null}
    </>
  );
}
