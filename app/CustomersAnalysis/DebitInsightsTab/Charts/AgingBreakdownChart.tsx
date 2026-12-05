'use client';

import { useMemo } from 'react';
import {
  ComposedChart,
  CartesianGrid,
  Bar,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AgingBreakdown } from '../Utils/InsightsTypes';

interface AgingBreakdownChartProps {
  breakdown: AgingBreakdown;
  totalDebt?: number;
  forPdf?: boolean;
}

interface AgingChartPoint {
  bucket: string;
  amount: number;
  pct: number;
  fill: string;
  stroke: string;
  hint: string;
}

const BUCKET_META = [
  { keys: ['atDate', 'oneToThirty'] as const, label: '0-30', fill: '#BEF264', stroke: '#A3E635', hint: 'Current and early overdue' },
  { keys: ['thirtyOneToSixty'] as const, label: '31-60', fill: '#FDE68A', stroke: '#FCD34D', hint: 'Moderate risk' },
  { keys: ['sixtyOneToNinety'] as const, label: '61-90', fill: '#FDBA74', stroke: '#FB923C', hint: 'High risk' },
  { keys: ['ninetyOneToOneTwenty'] as const, label: '91-120', fill: '#FCA5A5', stroke: '#F87171', hint: 'Critical' },
  { keys: ['older'] as const, label: 'Older', fill: '#F9A8D4', stroke: '#F472B6', hint: 'Severe overdue' },
];

function formatBarAmount(value: number) {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}


function toNumber(value: string | number | undefined, fallback = 0): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function PctDotLabel({
  cx,
  cy,
  index,
  chartData,
}: { cx?: number; cy?: number; index?: number; chartData?: AgingChartPoint[] }) {
  if (index === undefined || !chartData?.[index]) return null;
  const { amount, pct } = chartData[index];
  if (amount <= 0.01) return null;
  const x = cx ?? 0;
  const y = cy ?? 0;
  return (
    <g>
      <text x={x} y={y - 22} textAnchor="middle" fill="#111827" fontSize={13} fontWeight={800}>
        {formatBarAmount(amount)}
      </text>
      <text x={x} y={y - 7} textAnchor="middle" fill="#6366F1" fontSize={12} fontWeight={700}>
        {pct.toFixed(1)}%
      </text>
    </g>
  );
}

export default function AgingBreakdownChart({ breakdown, totalDebt, forPdf = false }: AgingBreakdownChartProps) {
  const chartData = useMemo<AgingChartPoint[]>(() => {
    const sumOf = (b: (typeof BUCKET_META)[number]) => (b.keys as readonly (keyof AgingBreakdown)[]).reduce((sum, k) => sum + (Number(breakdown[k]) || 0), 0);
    const total = BUCKET_META.reduce((sum, b) => sum + sumOf(b), 0);
    return BUCKET_META.map((bucket) => {
      const amount = sumOf(bucket);
      return {
        bucket: bucket.label,
        amount,
        pct: total > 0.01 ? (amount / total) * 100 : 0,
        fill: bucket.fill,
        stroke: bucket.stroke,
        hint: bucket.hint,
      };
    });
  }, [breakdown]);

  const bucketsTotal = useMemo(
    () => chartData.reduce((sum, d) => sum + d.amount, 0),
    [chartData]
  );
  const total = totalDebt ?? bucketsTotal;

  const renderCustomBarLabel = (props: any) => {
    const { x, y, width, index } = props;
    const point = chartData[index];
    if (!point || point.amount <= 0.01) return null;
    const cx = x + width / 2;
    const cy = y;
    return (
      <g>
        <text x={cx} y={cy - 28} textAnchor="middle" fill="#111827" fontSize={13} fontWeight={800}>
          {formatBarAmount(point.amount)}
        </text>
        <text x={cx} y={cy - 8} textAnchor="middle" fill="#6366F1" fontSize={14} fontWeight={700}>
          {point.pct.toFixed(1)}%
        </text>
      </g>
    );
  };

  const chart = (
    <ResponsiveContainer width="100%" height={forPdf ? 620 : 400}>
      <ComposedChart data={chartData} margin={{ top: 80, right: 80, left: 60, bottom: 12 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
        <XAxis
          dataKey="bucket"
          tick={{ fill: '#374151', fontSize: 14, fontWeight: 600 }}
          axisLine={false}
          tickLine={false}
          interval={0}
          height={56}
          dy={10}
        />
        <YAxis hide />
        {!forPdf && (
          <Tooltip
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const point = chartData.find((d) => d.bucket === label);
              return (
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-md text-sm">
                  <p className="font-semibold text-slate-800 mb-2">{label} — {point?.hint}</p>
                  <p className="flex items-center justify-between gap-6 mt-1">
                    <span className="text-slate-600">Amount</span>
                    <span className="font-semibold text-slate-900">{formatBarAmount(point?.amount ?? 0)}</span>
                  </p>
                  <p className="flex items-center justify-between gap-6 mt-1">
                    <span className="text-slate-600">% of Total</span>
                    <span className="font-semibold text-[#B8860B]">{(point?.pct ?? 0).toFixed(1)}%</span>
                  </p>
                </div>
              );
            }}
          />
        )}
        <Bar
          dataKey="amount"
          isAnimationActive={false}
          label={renderCustomBarLabel}
          radius={[4, 4, 0, 0]}
        >
          {chartData.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={entry.fill} stroke={entry.stroke} strokeWidth={2} />
          ))}
        </Bar>
      </ComposedChart>
    </ResponsiveContainer>
  );

  if (forPdf) {
    return <div style={{ width: '100%', height: 620, backgroundColor: '#ffffff' }}>{chart}</div>;
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 h-[500px]">
      <h3 className="text-sm font-semibold text-slate-900 mb-4">
        Aging Breakdown
        <span className="ml-2 text-slate-400 font-normal">({formatBarAmount(total)})</span>
      </h3>
      {chart}
    </div>
  );
}
