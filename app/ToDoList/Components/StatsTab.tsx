'use client';

// Statistics: how many tasks, how many are done, who is late. The admin sees everyone, the others only their own.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { listTasksForStats } from '../Service/TodoService';
import { addDays, uaeToday, type TodoContext, type TodoTask } from '../Utils/TodoTypes';

const CARD = 'bg-white rounded-2xl border border-slate-100 shadow-sm';
const C_DONE = '#16a34a';
const C_OPEN = '#C4A052';
const C_LATE = '#dc2626';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const uaeDay = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)) : '');
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function Kpi({ label, value, tone }: { label: string; value: string | number; tone: string }) {
  return (
    <div className={`${CARD} p-4`}>
      <div className={`inline-block px-2 py-0.5 rounded-lg text-[11px] font-black ${tone}`}>{label}</div>
      <div className="mt-2 text-2xl font-black text-slate-900 tabular-nums">{value}</div>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={`${CARD} p-4`}>
      <div className="mb-3 text-sm font-black text-slate-700">{title}</div>
      <div className="h-64">{children}</div>
    </div>
  );
}

export default function StatsTab({ ctx, reloadKey }: { ctx: TodoContext; reloadKey: number }) {
  const admin = ctx.permissions.admin;
  const today = uaeToday();
  const [tasks, setTasks] = useState<TodoTask[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setTasks(await listTasksForStats());
    } catch (e: any) {
      setError(e?.message || 'Could not load the statistics');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const list = useMemo(() => tasks || [], [tasks]);

  const s = useMemo(() => {
    const done = list.filter((t) => t.IS_DONE);
    const late = list.filter((t) => !t.IS_DONE && t.TASK_DATE < today);
    const onTime = done.filter((t) => uaeDay(t.DONE_AT) <= t.TASK_DATE);
    return { total: list.length, done: done.length, open: list.length - done.length, late: late.length, onTime: onTime.length };
  }, [list, today]);

  const perMonth = useMemo(() => {
    const m = new Map<string, { done: number; open: number }>();
    for (const t of list) {
      const k = t.TASK_DATE.slice(0, 7);
      const r = m.get(k) || { done: 0, open: 0 };
      if (t.IS_DONE) r.done++;
      else r.open++;
      m.set(k, r);
    }
    return [...m.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, r]) => ({ name: `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`, Done: r.done, Open: r.open }));
  }, [list]);

  const last14 = useMemo(() => {
    const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
    return days.map((d) => {
      const day = (tasks || []).filter((t) => t.TASK_DATE === d);
      return { name: d.slice(8) + '/' + d.slice(5, 7), Done: day.filter((t) => t.IS_DONE).length, Open: day.filter((t) => !t.IS_DONE).length };
    });
  }, [tasks, today]);

  const people = useMemo(() => {
    const m = new Map<string, { name: string; total: number; done: number; late: number }>();
    for (const t of list) {
      const r = m.get(t.ASSIGNEE_ID) || { name: t.ASSIGNEE_NAME || '—', total: 0, done: 0, late: 0 };
      r.total++;
      if (t.IS_DONE) r.done++;
      else if (t.TASK_DATE < today) r.late++;
      m.set(t.ASSIGNEE_ID, r);
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [list, today]);

  if (error && !tasks) return <TabFetchError message={error} onRetry={() => void load()} className="min-h-[60vh]" />;
  if (!tasks) return <TabLoader className="!min-h-[70vh] flex-1" />;

  const donut = [
    { name: 'Done', value: s.done, color: C_DONE },
    { name: 'Open', value: s.open - s.late, color: C_OPEN },
    { name: 'Late', value: s.late, color: C_LATE },
  ].filter((d) => d.value > 0);
  const TH = 'px-3 py-2.5 text-[11px] font-black uppercase tracking-wider text-center whitespace-nowrap bg-black text-white border-b-2 border-[#C4A052]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Statistics</h1>
      </div>

      {list.length === 0 ? (
        <NoData title="No tasks in this period" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            <Kpi label="Tasks" value={s.total} tone="bg-slate-100 text-slate-700" />
            <Kpi label="Done" value={s.done} tone="bg-emerald-50 text-emerald-800" />
            <Kpi label="Open" value={s.open} tone="bg-amber-50 text-amber-800" />
            <Kpi label="Late" value={s.late} tone="bg-red-50 text-red-700" />
            <Kpi label="Completion" value={`${pct(s.done, s.total)}%`} tone="bg-slate-100 text-slate-700" />
            <Kpi label="Done On Time" value={`${pct(s.onTime, s.done)}%`} tone="bg-slate-100 text-slate-700" />
          </div>

          {admin && people.length > 0 && (
            <div className={`${CARD} overflow-x-auto`}>
              <table className="w-full text-sm text-center">
                <thead>
                  <tr>
                    {['Person', 'Tasks', 'Done', 'Open', 'Late', 'Completion'].map((h) => (
                      <th key={h} className={TH}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {people.map((p) => (
                    <tr key={p.name} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-bold text-slate-800">{p.name}</td>
                      <td className="px-3 py-2 tabular-nums">{p.total}</td>
                      <td className="px-3 py-2 tabular-nums text-emerald-700 font-bold">{p.done}</td>
                      <td className="px-3 py-2 tabular-nums">{p.total - p.done}</td>
                      <td className={`px-3 py-2 tabular-nums ${p.late ? 'text-red-600 font-bold' : 'text-slate-400'}`}>{p.late}</td>
                      <td className="px-3 py-2 tabular-nums font-black">{pct(p.done, p.total)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="xl:col-span-2">
              <ChartCard title="Tasks per Month">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={perMonth} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={32} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Done" stackId="a" fill={C_DONE} />
                    <Bar dataKey="Open" stackId="a" fill={C_OPEN} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
            <ChartCard title="Status">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={donut} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="80%" paddingAngle={2}>
                    {donut.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          <ChartCard title="Last 14 Days">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={last14} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={32} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Done" stackId="a" fill={C_DONE} />
                <Bar dataKey="Open" stackId="a" fill={C_OPEN} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </>
      )}
    </div>
  );
}
