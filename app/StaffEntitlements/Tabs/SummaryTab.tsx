'use client';

import { useMemo, useState, type MutableRefObject } from 'react';
import { useEffect } from 'react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { exportSummaryExcel } from '../Utils/StaffEntitlementsExcel';
import { monthLabel, monthsBetween, money, sumSplit, totalsFor, type Split3, type StaffEntData } from '../Utils/StaffEntitlementsTypes';

const CARD = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';
export const TH_ROW = 'bg-black text-white';
export const TH = 'px-3 py-2.5 text-[11px] font-black uppercase tracking-wider text-center whitespace-nowrap border-b-2 border-[#C9A84C]';
const INPUT = 'px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:ring-2 focus:ring-[#D4AF37]/40';

export const nowMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** The period picker shared by the Summary and Accrual tabs. */
export function usePeriod(data: StaffEntData, lastMonths?: number) {
  const start = data.settings.companyStart.slice(0, 7);
  const [to, setTo] = useState(() => (nowMonth() < start ? start : nowMonth()));
  const [from, setFrom] = useState(() => {
    if (!lastMonths) return start;
    const [y, m] = (nowMonth() < start ? start : nowMonth()).split('-').map(Number);
    const d = new Date(y, m - 1 - (lastMonths - 1), 1); // the current month and the ones before it
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return ym < start ? start : ym;
  });
  const months = useMemo(() => {
    const f = from <= to ? from : to;
    const t = from <= to ? to : from;
    return monthsBetween(f, t).slice(0, 36);
  }, [from, to]);
  return { from, to, setFrom, setTo, months };
}

export function PeriodPicker({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="month" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className={INPUT} />
      <span className="text-slate-400 font-bold">→</span>
      <input type="month" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className={INPUT} />
    </div>
  );
}

const GROUPS: { title: string; key: 'leave' | 'eosb' | 'total'; tone: string }[] = [
  { title: 'Annual Leave', key: 'leave', tone: 'bg-sky-50 text-sky-800' },
  { title: 'End of Service', key: 'eosb', tone: 'bg-amber-50 text-amber-800' },
  { title: 'Total Entitlement', key: 'total', tone: 'bg-emerald-50 text-emerald-800' },
];

function Kpi({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className={`${CARD} p-4`}>
      <div className={`inline-block px-2 py-0.5 rounded-lg text-[11px] font-black ${tone}`}>{label}</div>
      <div className="mt-2 text-2xl font-black text-slate-900 tabular-nums">{money(value)}</div>
    </div>
  );
}

export type ExportFn = (() => Promise<void>) | null;

export default function SummaryTab({ data, period, exportRef }: { data: StaffEntData; period: ReturnType<typeof usePeriod>; exportRef: MutableRefObject<ExportFn> }) {
  const { months } = period;
  const totals = useMemo(() => totalsFor(data.employees, months, data.settings), [data, months]);
  const grand = (k: (typeof GROUPS)[number]['key']): Split3 => sumSplit(totals.map((t) => t[k]));
  useEffect(() => {
    exportRef.current = () => exportSummaryExcel(data, months);
    return () => {
      exportRef.current = null;
    };
  }, [exportRef, data, months]);

  if (data.employees.length === 0) return <NoData title="No employees" />;

  const cell = 'px-3 py-2 tabular-nums whitespace-nowrap';
  return (
    <div className="space-y-5">
      <PeriodPicker {...period} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {GROUPS.map((g) => (
          <Kpi key={g.key} label={g.title} value={grand(g.key).total} tone={g.tone} />
        ))}
      </div>

      <div className={`${CARD} overflow-x-auto`}>
        <table className="text-sm text-center table-fixed" style={{ width: '100%', minWidth: 110 + 100 + GROUPS.length * 3 * 125 }}>
          <colgroup>
            <col style={{ width: 110 }} />
            <col style={{ width: 100 }} />
            {GROUPS.flatMap((g) => [0, 1, 2].map((i) => <col key={g.key + i} style={{ width: 125 }} />))}
          </colgroup>
          <thead>
            <tr className={TH_ROW}>
              <th className={TH} rowSpan={2}>Month</th>
              <th className={TH} rowSpan={2}>Employees</th>
              {GROUPS.map((g) => (
                <th key={g.key} colSpan={3} className={`${TH} border-l border-[#C9A84C]/60`}>{g.title}</th>
              ))}
            </tr>
            <tr className={TH_ROW}>
              {GROUPS.map((g) => ['Total', 'G&A', 'Operations'].map((h, i) => (
                <th key={g.key + h} className={`${TH} ${i === 0 ? 'border-l border-[#C9A84C]/60' : ''}`}>{h}</th>
              )))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {totals.map((t) => (
              <tr key={t.month} className="hover:bg-slate-50">
                <td className="px-3 py-2 font-bold text-slate-800 whitespace-nowrap">{monthLabel(t.month)}</td>
                <td className={cell}>{t.count}</td>
                {GROUPS.map((g) => (
                  <Cells key={g.key} s={t[g.key]} cell={cell} />
                ))}
              </tr>
            ))}
            <tr className="bg-slate-100 font-black">
              <td className="px-3 py-2">Total</td>
              <td className={cell} />
              {GROUPS.map((g) => (
                <Cells key={g.key} s={grand(g.key)} cell={cell} />
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Cells({ s, cell }: { s: Split3; cell: string }) {
  return (
    <>
      <td className={`${cell} border-l border-slate-100 font-bold`}>{money(s.total)}</td>
      <td className={`${cell} text-slate-500`}>{money(s.ga)}</td>
      <td className={`${cell} text-slate-500`}>{money(s.ops)}</td>
    </>
  );
}
