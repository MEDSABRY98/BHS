'use client';

import { useEffect, useMemo } from 'react';
import { FileDown, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { SupplierTransaction } from '../Service/suppliers_service';
import { buildMonthly, changePercent, round2 } from './AnalyticsData';
import { generateMonthlyChartPdf } from './MonthlyChartPdf';

interface Props {
  supplier: { id: string; name: string; term: string | number };
  transactions: SupplierTransaction[];
  year: number;
  onClose: () => void;
}

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (n: number) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
// empty months get no label; the exact amount stays in the tooltip
const barLabel = (v: unknown) => (Number(v) ? short(Number(v)) : '');

/** Net purchases of one supplier, January → December: last year beside this year. */
export default function MonthlyChartModal({ supplier, transactions, year, onClose }: Props) {
  const months = useMemo(() => buildMonthly(transactions, supplier.id, year), [transactions, supplier.id, year]);
  const total = (key: 'previous' | 'current') => months.reduce((s, m) => s + m[key], 0);

  const previous = round2(total('previous'));
  const current = round2(total('current'));
  const difference = round2(current - previous);
  const percent = changePercent(previous, current);
  const tone = (n: number | null) => (!n ? 'text-slate-900' : n > 0 ? 'text-emerald-600' : 'text-rose-600');
  // the running year is averaged over the months that have started, a finished one over 12
  const now = new Date();
  const elapsed = year === now.getFullYear() ? now.getMonth() + 1 : 12;
  const cards: { label: string; value: string; color: string; average?: number }[] = [
    { label: `Purchases ${year - 1}`, value: money(previous), color: 'text-slate-900', average: previous / 12 },
    { label: `Purchases ${year}`, value: money(current), color: 'text-slate-900', average: current / elapsed },
    { label: 'Difference', value: money(difference), color: tone(difference) },
    { label: 'Change %', value: percent === null ? '—' : `${percent > 0 ? '+' : ''}${percent.toFixed(1)}%`, color: tone(percent) },
  ];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-7xl max-h-[92vh] overflow-y-auto bg-white rounded-3xl shadow-2xl animate-in fade-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-black text-slate-900" dir="auto">{supplier.name}</h3>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-xs font-bold text-slate-600 whitespace-nowrap">Payment Term: {supplier.term} Days</span>
            </div>
            <p className="text-xs font-semibold text-slate-400 mt-0.5">Monthly purchases {year - 1} / {year}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => generateMonthlyChartPdf({ name: supplier.name, term: supplier.term, year, months, cards })}
              className="p-2 rounded-xl text-slate-400 hover:text-[#B8860B] hover:bg-slate-100"
              title="Download PDF"
            >
              <FileDown className="w-5 h-5" />
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Close">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {cards.map((c) => (
              <div key={c.label} className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-center">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">{c.label}</p>
                <p className={`mt-1 text-xl font-black ${c.color}`}>{c.value}</p>
                {c.average !== undefined && (
                  <p className="mt-1 text-xs font-bold text-slate-500">Monthly Avg: {money(c.average)}</p>
                )}
              </div>
            ))}
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[640px] h-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={months} margin={{ top: 24, right: 8, left: 8, bottom: 0 }} barGap={2}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="month" interval={0} tickLine={false} axisLine={false} tick={{ fontSize: 12, fontWeight: 700, fill: '#64748b' }} />
                  <YAxis tickFormatter={short} tickLine={false} axisLine={false} width={56} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip formatter={(v) => money(Number(v))} cursor={{ fill: '#f8fafc' }} />
                  <Legend />
                  <ReferenceLine y={0} stroke="#cbd5e1" />
                  <Bar dataKey="previous" name={String(year - 1)} fill="#94a3b8" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="previous" position="top" formatter={barLabel} style={{ fontSize: 10, fontWeight: 800, fill: '#64748b' }} />
                  </Bar>
                  <Bar dataKey="current" name={String(year)} fill="#B8860B" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="current" position="top" formatter={barLabel} style={{ fontSize: 10, fontWeight: 800, fill: '#8a6508' }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
