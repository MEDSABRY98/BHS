'use client';

import { RotateCcw, X } from 'lucide-react';
import NiceSelect from '@/app/Reports/Scheduled/Components/NiceSelect';
import { PeriodPicker, type usePeriod } from '../Tabs/SummaryTab';
import { DEPTS, type Dept } from './StaffEntitlementsTypes';

/** The module's filters: the months range (Summary, Accrual) and the department (Accrual). Opened from the sidebar. */
export default function FiltersPanel({
  open,
  onClose,
  period,
  showDept,
  dept,
  setDept,
}: {
  open: boolean;
  onClose: () => void;
  period: ReturnType<typeof usePeriod>;
  showDept: boolean;
  dept: Dept | 'All';
  setDept: (d: Dept | 'All') => void;
}) {
  if (!open) return null;
  const dirty = !period.isDefault || (showDept && dept !== 'All');
  const reset = () => {
    period.reset();
    setDept('All');
  };
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black text-slate-900">Filters</h3>
          <button onClick={onClose} title="Close" aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <div className="mb-1.5 text-xs font-black text-slate-500">Months</div>
          <PeriodPicker {...period} />
        </div>

        {showDept && (
          <div>
            <div className="mb-1.5 text-xs font-black text-slate-500">Department</div>
            <NiceSelect value={dept} onChange={(v) => setDept(v as Dept | 'All')} options={[{ value: 'All', label: 'All departments' }, ...DEPTS.map((d) => ({ value: d, label: d }))]} />
          </div>
        )}

        <div className="flex items-center pt-1">
          <button onClick={reset} disabled={!dirty} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-100 disabled:opacity-40">
            <RotateCcw className="w-4 h-4" /> Reset
          </button>
        </div>
      </div>
    </div>
  );
}
