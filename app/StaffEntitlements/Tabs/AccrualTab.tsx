'use client';

import { useEffect, useMemo, useState, type MutableRefObject } from 'react';
import { exportAccrualExcel } from '../Utils/StaffEntitlementsExcel';
import {
  MEASURE_LABEL,
  accrueMonth,
  measureOf,
  fmtDate,
  money,
  monthLabel,
  round2,
  type Dept,
  type Measure,
  type StaffEntData,
} from '../Utils/StaffEntitlementsTypes';
import NoData from '@/app/Components/DataState/NoDataTab';
import SearchBox from '../Utils/SearchBox';
import { TH, TH_ROW, usePeriod, type ExportFn } from './SummaryTab';

const CARD = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';
const MEASURES: Measure[] = ['leave', 'eosb', 'total'];

export default function AccrualTab({ data, period, dept, exportRef }: { data: StaffEntData; period: ReturnType<typeof usePeriod>; dept: Dept | 'All'; exportRef: MutableRefObject<ExportFn> }) {
  const { months } = period;
  const [measure, setMeasure] = useState<Measure>('leave');
  const [q, setQ] = useState('');

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.employees
      .filter((e) => (dept === 'All' || e.dept === dept) && (!needle || e.name.toLowerCase().includes(needle) || e.code.toLowerCase().includes(needle)))
      .map((e) => {
        const vals = months.map((m) => measureOf(accrueMonth(e, m, data.settings), measure));
        return { e, vals, total: round2(vals.reduce((s, v) => s + v, 0)) };
      });
  }, [data, months, measure, dept, q]);

  useEffect(() => {
    exportRef.current = () => exportAccrualExcel(data, rows.map((r) => r.e), months, measure);
    return () => {
      exportRef.current = null;
    };
  }, [exportRef, data, rows, months, measure]);

  // fixed widths (px): code, name, dept, joined, full, basic, one per month, total
  const widths = [110, 260, 120, 110, 120, 110, ...months.map(() => 120), 130];

  const colTotals = months.map((_, i) => round2(rows.reduce((s, r) => s + r.vals[i], 0)));
  const grand = round2(colTotals.reduce((s, v) => s + v, 0));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Accrual</h2>
        <SearchBox value={q} onChange={setQ} />
      </div>

      <div className="flex gap-1 p-1 bg-slate-100 rounded-xl">
        {MEASURES.map((m) => (
          <button key={m} onClick={() => setMeasure(m)} className={`flex-1 px-3 py-2 rounded-lg text-sm font-bold transition ${measure === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
            {MEASURE_LABEL[m]}
          </button>
        ))}
      </div>

      <div className={`${CARD} overflow-x-auto`}>
        <table className="text-sm text-center table-fixed" style={{ width: '100%', minWidth: widths.reduce((a, b) => a + b, 0) }}>
          <colgroup>
            {widths.map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr className={TH_ROW}>
              {['Code', 'Name', 'Dept', 'Joined', 'Full Salary', 'Basic'].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
              {months.map((m) => (
                <th key={m} className={TH}>{monthLabel(m)}</th>
              ))}
              <th className={TH}>Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(({ e, vals, total }) => (
              <tr key={e.id} className="hover:bg-slate-50">
                <td className="px-3 py-2 font-bold text-slate-700 whitespace-nowrap">{e.code}</td>
                <td className="px-3 py-2 text-slate-800 text-left truncate" title={e.name}>{e.name}</td>
                <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{e.dept}</td>
                <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fmtDate(e.join)}</td>
                <td className="px-3 py-2 tabular-nums">{money(e.full)}</td>
                <td className="px-3 py-2 tabular-nums">{money(e.basic)}</td>
                {vals.map((v, i) => (
                  <td key={months[i]} className={`px-3 py-2 tabular-nums ${v ? '' : 'text-slate-300'}`}>{v ? money(v) : '-'}</td>
                ))}
                <td className="px-3 py-2 tabular-nums font-black">{money(total)}</td>
              </tr>
            ))}
            {rows.length === 0 ? <NoData isTable colSpan={months.length + 7} /> : (
            <tr className="bg-slate-100 font-black">
              <td className="px-3 py-2" colSpan={6}>Total · {rows.length} employees</td>
              {colTotals.map((v, i) => (
                <td key={months[i]} className="px-3 py-2 tabular-nums">{money(v)}</td>
              ))}
              <td className="px-3 py-2 tabular-nums">{money(grand)}</td>
            </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
