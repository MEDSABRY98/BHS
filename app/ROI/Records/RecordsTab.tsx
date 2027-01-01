'use client';

// Records = every save on its own line, even several saves for the same month.

import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Combine, Search, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { useModuleRights } from '@/app/Components/Auth/UseModuleRights';
import ConfirmDialog from '../Utils/ConfirmDialog';
import { MergeSupports } from '../Service/RoiService';
import NoData from '@/app/Components/DataState/NoDataTab';
import { UseRoi } from '../Context/RoiContext';
import { ComputeMonthly, ComputeRecords, FullMonthLabel } from '../Utils/RoiCalc';
import DeleteSupportButton from '../Utils/DeleteSupportButton';
import EditSupportButton from '../Utils/EditSupportButton';
import { PdfIconButton, SummaryIconButton, money } from '../Utils/Mini';

/** saved moment -> 31/12/2026 23:58 (the viewer's local time) */
const savedOn = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return `${d.toLocaleDateString('en-GB')} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

const TH = 'px-3 py-4 text-center';
const TD = 'px-3 py-3 text-center text-sm font-bold text-slate-800';

export default function RecordsTab({ actionsEl }: { actionsEl: HTMLDivElement | null }) {
  const { data, refresh } = UseRoi();
  const rights = useModuleRights('roi');
  const [merging, setMerging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const records = useMemo(() => (data ? ComputeRecords(data) : []), [data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return records;
    return records.filter((g) =>
      `${savedOn(g.createdAt)} ${FullMonthLabel(g.month)} ${g.salespersonName} ${g.results.map((r) => r.support.customerName).join(' ')}`
        .toLowerCase()
        .includes(q),
    );
  }, [records, query]);

  // ticked rows stay ticked while searching
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const selected = useMemo(() => records.filter((g) => ticked.has(g.key)), [records, ticked]);
  const allTicked = filtered.length > 0 && filtered.every((g) => ticked.has(g.key));
  const tick = (keys: string[], on: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
      return next;
    });

  // one PDF for the ticked rows: saves of the same customer and month are added up, so his sales are counted once
  const picked = useMemo(() => {
    if (!data || !selected.length) return null;
    const supports = selected.flatMap((g) => g.results.flatMap((r) => r.months.flatMap((m) => m.entries)));
    const results = ComputeMonthly({ ...data, supports }).flatMap((g) => g.results);
    const people = Array.from(new Set<string>(selected.map((g) => g.salespersonName)));
    const periods = Array.from(new Set<string>(selected.map((g) => g.month)));
    const title = [people.length === 1 ? people[0] : 'Selected Records', periods.length === 1 ? FullMonthLabel(periods[0]) : `${periods.length} months`].join(' - ');
    const fileName = `ROI_${people.length === 1 ? people[0] : 'Selected'}_${periods.length === 1 ? periods[0] : `${periods.length}_months`}`;
    return { results, title, fileName, amount: selected.reduce((s, g) => s + g.amount, 0) };
  }, [data, selected]);

  // one line = one salesperson + one month, so only such rows can become one
  const canMerge = selected.length > 1 && new Set(selected.map((g) => `${g.salespersonName}|${g.month}`)).size === 1;

  const askMerge = () => {
    if (canMerge) setMerging(true);
    else toast.error('Only rows of the same salesperson and month can be merged');
  };

  const merge = async () => {
    setBusy(true);
    const ids = selected.flatMap((g) => g.results.flatMap((r) => r.months.flatMap((m) => m.entries.map((e) => e.id))));
    const res = await MergeSupports(ids);
    setBusy(false);
    setMerging(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success('Rows merged');
    setTicked(new Set());
    void refresh();
  };

  if (!records.length) {
    return (
      <div className="flex items-center justify-center min-h-[55vh]">
        <NoData title="NO RECORDS YET - ADD ONE FROM THE OVERVIEW TAB" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {actionsEl && picked &&
        createPortal(
          <>
            <SummaryIconButton
              results={picked.results}
              title={picked.title}
              subtitle={`${selected.length} record${selected.length > 1 ? 's' : ''} • summary`}
              fileName={picked.fileName.replace('ROI_', 'ROI_Summary_')}
              hint="Summary PDF of the selected rows (one table)"
            />
            <PdfIconButton results={picked.results} fileName={picked.fileName} title="PDF of the selected rows (page per customer)" />
            {rights.canEdit && selected.length > 1 && (
              <button type="button" onClick={askMerge} title="Merge the selected rows into one" className={`h-9 w-9 flex items-center justify-center rounded-xl border border-slate-200 bg-white text-[#B8860B] hover:bg-[#D4AF37]/10 ${canMerge ? '' : 'opacity-40'}`}>
                <Combine className="w-4 h-4" />
              </button>
            )}
            <button type="button" onClick={() => setTicked(new Set())} title="Clear the selection" className="h-9 px-3 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-500 hover:text-red-600 hover:bg-red-50">
              <X className="w-4 h-4" />
              {selected.length} · {money(picked.amount)}
            </button>
          </>,
          actionsEl,
        )}

      {merging && (
        <ConfirmDialog
          title={`Merge ${selected.length} rows into one?`}
          icon={<Combine className="w-6 h-6" />}
          confirmLabel="Merge"
          details={[
            { label: 'Salesperson', value: selected[0]?.salespersonName || '-' },
            { label: 'Period', value: selected[0] ? FullMonthLabel(selected[0].month) : '-' },
            { label: 'Total amount', value: money(selected.reduce((a, g) => a + g.amount, 0)) },
          ]}
          busy={busy}
          onConfirm={() => void merge()}
          onCancel={() => !busy && setMerging(false)}
        />
      )}

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a date, period, salesperson or customer..."
          className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 shadow-[0_4px_20px_-6px_rgba(0,0,0,0.06)] focus:outline-none focus:border-[#D4AF37]"
        />
      </div>

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full table-fixed min-w-[720px]">
          <thead>
            <tr className="bg-black text-[11px] font-black uppercase tracking-[0.15em] text-white text-center border-b-2 border-[#D4AF37]">
              <th className={`${TH} w-14`}>
                <input type="checkbox" checked={allTicked} disabled={!filtered.length} onChange={(e) => tick(filtered.map((g) => g.key), e.target.checked)} className="w-4 h-4 align-middle accent-[#D4AF37] cursor-pointer" aria-label="Select all" title="Select all" />
              </th>
              <th className={`${TH} w-14`}>#</th>
              <th className={TH}>Date</th>
              <th className={TH}>Period</th>
              <th className={TH}>Salesperson</th>
              <th className={TH}>Amount (AED)</th>
              <th className={TH}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((g, i) => (
              <tr key={g.key} className={`align-middle ${ticked.has(g.key) ? 'bg-[#D4AF37]/15' : 'hover:bg-[#D4AF37]/10'}`}>
                <td className={TD}>
                  <input type="checkbox" checked={ticked.has(g.key)} onChange={(e) => tick([g.key], e.target.checked)} className="w-4 h-4 align-middle accent-[#D4AF37] cursor-pointer" aria-label={`Select ${g.salespersonName} ${FullMonthLabel(g.month)}`} />
                </td>
                <td className={`${TD} !text-xs !text-slate-400 tabular-nums`}>{i + 1}</td>
                <td className={TD}>{savedOn(g.createdAt)}</td>
                <td className={TD}>{FullMonthLabel(g.month)}</td>
                <td className={`${TD} truncate`} title={g.salespersonName}>
                  {g.salespersonName}
                </td>
                <td className={`${TD} !font-black font-mono !text-[#B8860B]`}>{money(g.amount)}</td>
                <td className={TD}>
                  <div className="flex items-center justify-center gap-2">
                    <SummaryIconButton
                      results={g.results}
                      title={`${g.salespersonName} - ${FullMonthLabel(g.month)}`}
                      subtitle={`${g.results.length} customer${g.results.length > 1 ? 's' : ''} • summary`}
                      fileName={`ROI_Summary_${g.salespersonName}_${g.month}`}
                      hint="Summary PDF (one table)"
                    />
                    <PdfIconButton results={g.results} fileName={`ROI_${g.salespersonName}_${g.month}`} title="Download PDF (page per customer)" />
                    <EditSupportButton results={g.results} title="Edit this record" />
                    <DeleteSupportButton results={g.results} title="Delete this record" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {!filtered.length ? <div className="py-12 text-center text-slate-400 font-medium">No record matches "{query}"</div> : null}
      </div>
    </div>
  );
}
