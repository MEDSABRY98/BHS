'use client';

// Chart of one Income Statement line across months (bars + change against the previous month). Used by the P&L and Comparison tabs.

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Bar, Cell, ComposedChart, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const fmt = (n: number) => {
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? `(${s})` : s;
};
const fmtPct = (n: number) => {
  const s = `${Math.abs(n * 100).toFixed(1)}%`;
  return n < 0 ? `(${s})` : s;
};

export default function RowChartModal({ label, points, expense, onClose }: { label: string; points: { name: string; aed: number; pct: number }[]; expense: boolean; onClose: () => void }) {
  const [metric, setMetric] = useState<'aed' | 'pct'>('aed');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // change against the previous month: AED → % of the previous amount, % of Sales → percentage points
  const changeText = (i: number): { text: string; up: boolean } | null => {
    if (i === 0) return null;
    const cur = points[i][metric];
    const prev = points[i - 1][metric];
    if (metric === 'pct') {
      const d = cur - prev;
      if (Math.abs(d) < 0.05) return { text: '0.0 pp', up: true };
      return { text: `${d > 0 ? '+' : '-'}${Math.abs(d).toFixed(1)} pp`, up: d > 0 };
    }
    if (!prev) return null;
    const d = ((cur - prev) / Math.abs(prev)) * 100;
    return { text: `${d > 0 ? '+' : d < 0 ? '-' : ''}${Math.abs(d).toFixed(1)}%`, up: d >= 0 };
  };
  const fmtVal = (n: number) => (metric === 'aed' ? fmt(n) : fmtPct(n / 100));
  const short = (n: number) => {
    if (metric === 'pct') return fmtPct(n / 100);
    const a = Math.abs(n);
    const s = a >= 1e6 ? `${(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}K` : a.toFixed(0);
    return n < 0 ? `(${s})` : s;
  };

  return (
    <div className="fixed inset-0 z-[200] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl flex flex-col">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-black text-slate-900">{label}</h3>
          <div className="flex items-center gap-3">
            <div className="inline-flex p-1 bg-slate-100 rounded-xl">
              {([['aed', 'AED'], ['pct', '% of Sales']] as const).map(([id, text]) => (
                <button key={id} type="button" onClick={() => setMetric(id)} className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${metric === id ? 'bg-black text-[#D4AF37]' : 'text-slate-500 hover:text-slate-800'}`}>
                  {text}
                </button>
              ))}
            </div>
            <button type="button" onClick={onClose} className="p-2 rounded-lg text-slate-400 hover:bg-slate-50"><X className="w-5 h-5" /></button>
          </div>
        </div>
        <div className="p-6 h-[380px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={points} margin={{ top: 56, right: 24, left: 8, bottom: 12 }}>
              <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={12} tick={{ fontSize: 14, fontWeight: 700, fill: '#475569' }} />
              <YAxis tickLine={false} axisLine={false} width={64} domain={[(min: number) => (min < 0 ? min * 1.2 : 0), (max: number) => (max > 0 ? max * 1.2 : 0)]} tick={{ fontSize: 13, fill: '#94a3b8' }} tickFormatter={(v: number) => short(v)} />
              <Tooltip cursor={{ fill: 'rgba(212,175,55,0.08)' }} formatter={(v: any) => [fmtVal(Number(v)), metric === 'aed' ? 'AED' : '% of Sales']} labelStyle={{ fontWeight: 800 }} />
              <Bar dataKey={metric} radius={[8, 8, 0, 0]} maxBarSize={80}>
                {points.map((p, i) => (
                  <Cell key={i} fill={p[metric] < 0 ? '#dc2626' : i === points.length - 1 ? '#D4AF37' : '#0a0f1d'} />
                ))}
                <LabelList dataKey={metric} position="top" formatter={(v: any) => short(Number(v))} style={{ fontSize: 15, fontWeight: 800, fill: '#334155' }} />
              </Bar>
              {metric === 'aed' && (
                <Line type="linear" dataKey={metric} stroke="#D4AF37" strokeWidth={3} dot={{ r: 5, fill: '#fff', stroke: '#D4AF37', strokeWidth: 3 }} activeDot={{ r: 7 }} tooltipType="none"
                  isAnimationActive={false}
                  label={(p: any) => {
                    const c = changeText(p.index);
                    if (!c) return <g key={p.index} />;
                    const good = c.up !== expense; // for an expense, an increase is bad (red) and a decrease is good (green)
                    const color = good ? '#059669' : '#dc2626';
                    const w = c.text.length * 8 + 28;
                    return (
                      <g key={p.index}>
                        <rect x={p.x - w / 2} y={p.y - 52} width={w} height={24} rx={12} fill={good ? '#ecfdf5' : '#fef2f2'} stroke={color} strokeWidth={1} />
                        <text x={p.x} y={p.y - 36} textAnchor="middle" fontSize={13} fontWeight={800} fill={color}>
                          {c.up ? '▲' : '▼'} {c.text}
                        </text>
                      </g>
                    );
                  }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
