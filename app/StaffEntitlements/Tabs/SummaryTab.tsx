'use client';

import { useMemo, useState, type MutableRefObject } from 'react';
import { useEffect } from 'react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { exportSummaryExcel } from '../Utils/StaffEntitlementsExcel';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MONTH_NAMES, monthLabel, monthsBetween, money, round2, sumSplit, totalsFor, yearTotals, type Split3, type StaffEntData } from '../Utils/StaffEntitlementsTypes';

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
  const defTo = nowMonth() < start ? start : nowMonth();
  const defFrom = (() => {
    if (!lastMonths) return start;
    const [y, m] = defTo.split('-').map(Number);
    const d = new Date(y, m - 1 - (lastMonths - 1), 1); // the current month and the ones before it
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return ym < start ? start : ym;
  })();
  const [to, setTo] = useState(defTo);
  const [from, setFrom] = useState(defFrom);
  const isDefault = from === defFrom && to === defTo;
  const reset = () => {
    setFrom(defFrom);
    setTo(defTo);
  };
  const months = useMemo(() => {
    const f = from <= to ? from : to;
    const t = from <= to ? to : from;
    return monthsBetween(f, t).slice(0, 36);
  }, [from, to]);
  return { from, to, setFrom, setTo, months, isDefault, reset };
}

export function PeriodPicker({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      <input type="month" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className={`${INPUT} w-full min-w-0 h-11`} />
      <span className="text-slate-400 font-bold">→</span>
      <input type="month" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className={`${INPUT} w-full min-w-0 h-11`} />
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

type View = 'yearly' | 'monthly';
const VIEWS: { id: View; label: string }[] = [
  { id: 'yearly', label: 'Years' },
  { id: 'monthly', label: 'Months' },
];
const C_LEAVE = '#0284c7';
const C_EOSB = '#C9A84C';
const C_GA = '#0f172a';
const C_OPS = '#0ea5a4';
const compact = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n));

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={`${CARD} p-4`}>
      <div className="mb-3 text-sm font-black text-slate-700">{title}</div>
      <div className="h-64">{children}</div>
    </div>
  );
}

export default function SummaryTab({ data, period, exportRef }: { data: StaffEntData; period: ReturnType<typeof usePeriod>; exportRef: MutableRefObject<ExportFn> }) {
  const { months } = period;
  const [view, setView] = useState<View>('monthly');
  const yearly = view === 'yearly';
  const monthTotals = useMemo(() => totalsFor(data.employees, months, data.settings), [data, months]);
  const totals = useMemo(() => (yearly ? yearTotals(monthTotals) : monthTotals), [yearly, monthTotals]);
  const label = (m: string) => (yearly ? m : monthLabel(m));
  const grand = (k: (typeof GROUPS)[number]['key']): Split3 => sumSplit(monthTotals.map((t) => t[k]));

  useEffect(() => {
    exportRef.current = () => exportSummaryExcel(data, months, yearly);
    return () => {
      exportRef.current = null;
    };
  }, [exportRef, data, months, yearly]);

  const bars = useMemo(() => totals.map((t) => ({ name: yearly ? t.month : `${MONTH_NAMES[Number(t.month.slice(5, 7)) - 1]} ${t.month.slice(2, 4)}`, 'Annual Leave': t.leave.total, 'End of Service': t.eosb.total })), [totals, yearly]);
  const cumulative = useMemo(() => {
    let run = 0;
    return totals.map((t) => {
      run = round2(run + t.total.total);
      return { name: label(t.month), Cumulative: run };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totals, yearly]);
  const dept = useMemo(() => {
    const g = grand('total');
    return [
      { name: 'G&A', value: g.ga, color: C_GA },
      { name: 'Operations', value: g.ops, color: C_OPS },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthTotals]);

  if (data.employees.length === 0) return <NoData title="No employees" />;

  const last = monthTotals[monthTotals.length - 1];
  const headcount = last?.count ?? 0;
  const grandTotal = grand('total').total;
  const cell = 'px-3 py-2 tabular-nums whitespace-nowrap';
  const tip = (v: unknown) => money(Number(v));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Summary</h2>
        <div className="flex gap-1 p-1 bg-slate-100 rounded-xl">
          {VIEWS.map((v) => (
            <button key={v.id} onClick={() => setView(v.id)} className={`px-4 py-1.5 rounded-lg text-sm font-bold transition ${view === v.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {GROUPS.map((g) => (
          <Kpi key={g.key} label={g.title} value={grand(g.key).total} tone={g.tone} />
        ))}
        <div className={`${CARD} p-4`}>
          <div className="inline-block px-2 py-0.5 rounded-lg text-[11px] font-black bg-slate-100 text-slate-700">Employees Accruing</div>
          <div className="mt-2 text-2xl font-black text-slate-900 tabular-nums">{headcount}</div>
        </div>
        <Kpi label="Avg per Employee" value={grandTotal && headcount ? round2(grandTotal / headcount) : 0} tone="bg-slate-100 text-slate-700" />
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
              <th className={TH} rowSpan={2}>{yearly ? 'Year' : 'Month'}</th>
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
                <td className="px-3 py-2 font-bold text-slate-800 whitespace-nowrap">{label(t.month)}</td>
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

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2">
          <ChartCard title={yearly ? 'Entitlement per Year' : 'Entitlement per Month'}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bars} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={48} />
                <Tooltip formatter={tip} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Annual Leave" stackId="a" fill={C_LEAVE} />
                <Bar dataKey="End of Service" stackId="a" fill={C_EOSB} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
        <ChartCard title="By Department">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={dept} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="80%" paddingAngle={2}>
                {dept.map((d) => (
                  <Cell key={d.name} fill={d.color} />
                ))}
              </Pie>
              <Tooltip formatter={tip} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <ChartCard title="Cumulative Entitlement">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={cumulative} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={48} />
            <Tooltip formatter={tip} />
            <Line type="monotone" dataKey="Cumulative" stroke={C_GA} strokeWidth={2.5} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>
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
