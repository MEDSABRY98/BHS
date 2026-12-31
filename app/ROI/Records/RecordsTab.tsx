'use client';

// Records = every save on its own line, even several saves for the same month.

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { UseRoi } from '../Context/RoiContext';
import { ComputeRecords, FullMonthLabel } from '../Utils/RoiCalc';
import DeleteSupportButton from '../Utils/DeleteSupportButton';
import EditSupportButton from '../Utils/EditSupportButton';
import { PdfIconButton, money } from '../Utils/Mini';

/** saved moment -> 31/12/2026 23:58 (the viewer's local time) */
const savedOn = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return `${d.toLocaleDateString('en-GB')} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

const TH = 'px-4 py-3 text-center text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400';
const TD = 'px-4 py-3 text-center text-sm font-bold text-slate-800';

export default function RecordsTab() {
  const { data } = UseRoi();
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

  if (!records.length) {
    return (
      <div className="flex items-center justify-center min-h-[55vh]">
        <NoData title="NO RECORDS YET - ADD ONE FROM THE OVERVIEW TAB" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a date, period, salesperson or customer..."
          className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 shadow-[0_4px_20px_-6px_rgba(0,0,0,0.06)] focus:outline-none focus:border-[#D4AF37]"
        />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_4px_20px_-6px_rgba(0,0,0,0.06)] overflow-x-auto">
        <table className="w-full table-fixed min-w-[720px]">
          <thead className="bg-slate-50/80 border-b border-slate-100">
            <tr>
              <th className={TH}>Date</th>
              <th className={TH}>Period</th>
              <th className={TH}>Salesperson</th>
              <th className={TH}>Amount (AED)</th>
              <th className={TH}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((g) => (
              <tr key={g.key} className="border-b border-slate-100 last:border-0 hover:bg-amber-50/40">
                <td className={TD}>{savedOn(g.createdAt)}</td>
                <td className={TD}>{FullMonthLabel(g.month)}</td>
                <td className={`${TD} truncate`} title={g.salespersonName}>
                  {g.salespersonName}
                </td>
                <td className={`${TD} font-mono`}>{money(g.amount)}</td>
                <td className={TD}>
                  <div className="flex items-center justify-center gap-2">
                    <PdfIconButton results={g.results} fileName={`ROI_${g.salespersonName}_${g.month}`} />
                    <EditSupportButton results={g.results} title="Edit this record" />
                    <DeleteSupportButton results={g.results} title="Delete this record" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <div className="py-12 text-center text-slate-400 font-medium">No record matches "{query}"</div> : null}
      </div>
    </div>
  );
}
