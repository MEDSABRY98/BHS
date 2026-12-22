'use client';

import { useEffect, useMemo, type MutableRefObject } from 'react';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { exportEmployeeHistoryExcel } from '../Utils/StaffEntitlementsExcel';
import { accrueMonth, fmtDate, money, monthLabel, monthsBetween, round2, type StaffEmployee, type StaffEntSettings } from '../Utils/StaffEntitlementsTypes';
import { nowMonth, TH, TH_ROW, type ExportFn } from './SummaryTab';

const CARD = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';

export interface MonthRow {
  month: string;
  label: string;
  days: string;
  leave: number;
  eosb: number;
  total: number;
  cumulative: number;
}
export interface YearRow {
  year: string;
  months: number;
  leave: number;
  eosb: number;
  total: number;
}

/** Month by month from the first accruing month to the current month (or the last working month), then totals per year. */
export function historyOf(e: StaffEmployee, s: StaffEntSettings): { months: MonthRow[]; years: YearRow[] } {
  const first = [e.join, e.from, s.companyStart].reduce((a, b) => (a > b ? a : b)).slice(0, 7);
  const now = nowMonth();
  const end = e.last && e.last.slice(0, 7) < now ? e.last.slice(0, 7) : now;
  const list = first <= end ? monthsBetween(first, end) : [];
  let cumulative = 0;
  const months: MonthRow[] = list.map((m) => {
    const a = accrueMonth(e, m, s);
    const [y, mo] = m.split('-').map(Number);
    const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const total = round2(a.leave + a.eosb);
    cumulative = round2(cumulative + total);
    return { month: m, label: monthLabel(m), days: `${Math.round(a.share * dim)} / ${dim}`, leave: a.leave, eosb: a.eosb, total, cumulative };
  });
  const byYear = new Map<string, YearRow>();
  for (const m of months) {
    const y = m.month.slice(0, 4);
    const r = byYear.get(y) || { year: y, months: 0, leave: 0, eosb: 0, total: 0 };
    r.months++;
    r.leave = round2(r.leave + m.leave);
    r.eosb = round2(r.eosb + m.eosb);
    r.total = round2(r.total + m.total);
    byYear.set(y, r);
  }
  return { months, years: [...byYear.values()].sort((a, b) => a.year.localeCompare(b.year)) };
}

function Kpi({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className={`${CARD} p-4`}>
      <div className={`inline-block px-2 py-0.5 rounded-lg text-[11px] font-black ${tone}`}>{label}</div>
      <div className="mt-2 text-2xl font-black text-slate-900 tabular-nums">{value}</div>
    </div>
  );
}

export default function EmployeeHistory({ employee: e, settings, onBack, onEdit, onDelete, exportRef }: { employee: StaffEmployee; settings: StaffEntSettings; onBack: () => void; onEdit: () => void; onDelete?: () => void; exportRef: MutableRefObject<ExportFn> }) {
  const history = useMemo(() => historyOf(e, settings), [e, settings]);
  const sum = (k: 'leave' | 'eosb' | 'total') => round2(history.months.reduce((a, m) => a + m[k], 0));

  useEffect(() => {
    exportRef.current = () => exportEmployeeHistoryExcel(e, history);
    return () => {
      exportRef.current = null;
    };
  }, [exportRef, e, history]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} title="Back" aria-label="Back" className="w-10 h-10 shrink-0 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-2xl font-black text-slate-900 tracking-tight truncate">{e.name}</h2>
            <div className="text-xs font-bold text-slate-400">
              {e.code} · {e.dept} · Joined {fmtDate(e.join)}
              {e.last ? ` · Last day ${fmtDate(e.last)}` : ''}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={onEdit} title="Edit" aria-label="Edit" className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">
            <Pencil className="w-4 h-4" />
          </button>
          {onDelete && (
            <button onClick={onDelete} title="Delete" aria-label="Delete" className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-rose-600 hover:bg-rose-50">
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Kpi label="Full Salary" value={money(e.full)} tone="bg-slate-100 text-slate-700" />
        <Kpi label="Basic Salary" value={money(e.basic)} tone="bg-slate-100 text-slate-700" />
        <Kpi label="Annual Leave" value={money(sum('leave'))} tone="bg-sky-50 text-sky-800" />
        <Kpi label="End of Service" value={money(sum('eosb'))} tone="bg-amber-50 text-amber-800" />
        <Kpi label="Total Entitlement" value={money(sum('total'))} tone="bg-emerald-50 text-emerald-800" />
      </div>

      <h3 className="text-lg font-black text-slate-900">Yearly</h3>
      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full text-sm text-center table-fixed" style={{ minWidth: 640 }}>
          <thead>
            <tr className={TH_ROW}>
              {['Year', 'Months', 'Annual Leave', 'End of Service', 'Total'].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {history.years.length === 0 ? (
              <NoData isTable colSpan={5} />
            ) : (
              history.years.map((y) => (
                <tr key={y.year} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-bold text-slate-800">{y.year}</td>
                  <td className="px-3 py-2 tabular-nums">{y.months}</td>
                  <td className="px-3 py-2 tabular-nums">{money(y.leave)}</td>
                  <td className="px-3 py-2 tabular-nums">{money(y.eosb)}</td>
                  <td className="px-3 py-2 tabular-nums font-black">{money(y.total)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <h3 className="text-lg font-black text-slate-900">Monthly</h3>
      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full text-sm text-center table-fixed" style={{ minWidth: 760 }}>
          <thead>
            <tr className={TH_ROW}>
              {['Month', 'Days', 'Annual Leave', 'End of Service', 'Total', 'Cumulative'].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {history.months.length === 0 ? (
              <NoData isTable colSpan={6} />
            ) : (
              [...history.months].reverse().map((m) => (
                <tr key={m.month} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-bold text-slate-800 whitespace-nowrap">{m.label}</td>
                  <td className="px-3 py-2 tabular-nums text-slate-500">{m.days}</td>
                  <td className="px-3 py-2 tabular-nums">{money(m.leave)}</td>
                  <td className="px-3 py-2 tabular-nums">{money(m.eosb)}</td>
                  <td className="px-3 py-2 tabular-nums font-black">{money(m.total)}</td>
                  <td className="px-3 py-2 tabular-nums text-slate-500">{money(m.cumulative)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
