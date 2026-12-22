'use client';

import { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { COLORS, f0, f2, pct1, compact, monthLabel } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';
import { Panel, Pills, Badge, gpTone, TableCard, THEAD, Delta, tooltipStyle } from '@/app/SalesAnalysis/Financial/Components/FinSalesUi';
import type { DetailsMonth } from './EntityDetailsTypes';

const axis = { fill: '#64748B', fontSize: 12, fontWeight: 500 };

export default function MonthlyTrendPanel({ months, showCosts }: { months: DetailsMonth[]; showCosts: boolean }) {
  const [metric, setMetric] = useState<'sales' | 'gp' | 'gpPct'>('sales');
  const curYear = new Date().getFullYear(), prevYear = curYear - 1;
  const yoy = useMemo(() => {
    const byM = new Map(months.map(m => [m.m, m]));
    const val = (y: number, mo: number) => {
      const m = byM.get(`${y}-${String(mo).padStart(2, '0')}`);
      if (!m) return 0;
      return metric === 'sales' ? m.sales : metric === 'gp' ? m.gp : Number(m.gpPct.toFixed(1));
    };
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return names.map((n, i) => ({ month: n, [String(prevYear)]: Math.round(val(prevYear, i + 1) * 10) / 10, [String(curYear)]: Math.round(val(curYear, i + 1) * 10) / 10 }));
  }, [months, metric, curYear, prevYear]);

  return (
    <Panel title="Monthly Trend" subtitle={`${prevYear} vs ${curYear}, January to December`}
      right={<Pills items={(showCosts ? [['sales', 'Net Sales'], ['gp', 'Gross Profit'], ['gpPct', 'GP %']] : [['sales', 'Net Sales']]) as any} value={showCosts ? metric : 'sales'} onChange={setMetric as any} />}>
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={yoy} margin={{ top: 10, right: 10, left: -10, bottom: 0 }} barGap={4}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
            <XAxis dataKey="month" axisLine={false} tickLine={false} tick={axis} dy={10} />
            <YAxis axisLine={false} tickLine={false} tick={axis} tickFormatter={v => metric === 'gpPct' ? `${v}%` : compact(v)} />
            <Tooltip cursor={{ fill: '#F1F5F9' }} contentStyle={tooltipStyle} formatter={(v: any) => metric === 'gpPct' ? `${v}%` : f0(Number(v))} />
            <Legend iconType="circle" wrapperStyle={{ paddingTop: 16 }} />
            <Bar dataKey={String(prevYear)} fill={COLORS.soft} radius={[4, 4, 0, 0]} maxBarSize={32} />
            <Bar dataKey={String(curYear)} fill={metric === 'sales' ? COLORS.ink : metric === 'gp' ? COLORS.green : COLORS.gold} radius={[4, 4, 0, 0]} maxBarSize={32} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4"><TableCard>
        <table className="w-full text-sm">
          <thead className={THEAD}><tr><th className="px-4 py-3">Month</th><th>Paid</th><th>Free</th><th>Net Sales</th><th>vs Prev</th>{showCosts && <><th>GP</th><th>GP %</th></>}<th>Returns</th></tr></thead>
          <tbody className="text-center divide-y divide-slate-50">
            {months.map(m => (
              <tr key={m.m} className="hover:bg-slate-50/60">
                <td className="px-4 py-3 font-bold text-slate-800">{monthLabel(m.m)}</td><td className="font-mono">{f0(m.paid)}</td><td className="font-mono">{f0(m.free)}</td>
                <td className="font-mono font-bold text-[#B8860B]">{f2(m.sales)}</td>
                <td>{m.mom == null ? <span className="text-slate-300">—</span> : <Delta value={m.mom} />}</td>
                {showCosts && <><td className={`font-mono ${m.gp < 0 ? 'text-red-600' : ''}`}>{f2(m.gp)}</td><td><Badge tone={gpTone(m.gpPct)}>{pct1(m.gpPct)}</Badge></td></>}
                <td className="font-mono">{f2(m.returns)}</td>
              </tr>))}
          </tbody>
        </table>
      </TableCard></div>
    </Panel>
  );
}
