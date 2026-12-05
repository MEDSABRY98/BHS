'use client';

// Comparison tab: pick two or more months and see the Income Statement side by side
// (AED and % of net sales for each month, plus the change from the first to the last month picked).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, CalendarDays, FileSpreadsheet, FileText, Loader2, X } from 'lucide-react';
import { Bar, Cell, ComposedChart, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import MultiSelect from '@/app/Reports/Scheduled/Components/MultiSelect';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import { getComparisonData } from '../Service/FinancialReportsService';
import { buildStatement, visibleRowIndexes } from '../Utils/IncomeStatement';
import { exportComparisonExcel, exportComparisonPdf } from '../Utils/ComparisonExport';
import type { MappingData } from '../Utils/FinancialReportsTypes';

const fmt = (n: number) => {
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? `(${s})` : s;
};
const fmtPct = (n: number) => {
  const s = `${Math.abs(n * 100).toFixed(1)}%`;
  return n < 0 ? `(${s})` : s;
};
const fmtChange = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtChangePct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n * 100).toFixed(1)}%`;

export default function ComparisonTab({ reloadKey }: { reloadKey: number }) {
  const [data, setData] = useState<MappingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<number[] | null>(null);
  const [chartRow, setChartRow] = useState<number | null>(null); // index of the row whose chart is open
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await getComparisonData();
      setData(d);
      setPicked((cur) => {
        const ids = d.months.map((m) => m.id);
        if (cur === null) return ids.slice(-2);
        return cur.filter((id) => ids.includes(id));
      });
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the data');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  // months keep the order of the cards, whatever order you clicked them in
  const months = useMemo(() => (data && picked ? data.months.filter((m) => picked.includes(m.id)) : []), [data, picked]);
  const statements = useMemo(() => (data ? months.map((m) => ({ month: m, st: buildStatement(data.accounts, m.id, data.sections) })) : []), [data, months]);
  const shownRows = useMemo(() => visibleRowIndexes(statements.map((s) => s.st)), [statements]);
  const unmapped = Math.max(0, ...statements.map((s) => s.st.unmappedAccounts));

  if (error && !data) return <TabFetchError message={error} onRetry={() => void load()} />;
  if (!data) return <TabLoader />;
  if (data.months.length === 0) return <NoData title="NO MONTHS" message="Add a month card and upload its accounts first." />;

  const first = statements[0];
  const last = statements[statements.length - 1];
  const showChange = statements.length >= 2;

  const runExport = async (kind: 'excel' | 'pdf') => {
    if (exporting || statements.length === 0) return;
    setExporting(kind);
    try {
      if (kind === 'excel') await exportComparisonExcel(statements);
      else await exportComparisonPdf(statements, data.sections);
    } catch (e) {
      console.error(`${kind} export failed:`, e);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Comparison</h1>
        <div className="w-64">
          <MultiSelect
            value={(picked || []).map(String)}
            onChange={(v) => setPicked(v.map(Number))}
            options={data.months.map((m) => ({ value: String(m.id), label: m.name }))}
            allLabel="Select months"
            hideAll
            noun="months"
            hideFooter
            icon={<CalendarDays className="w-4 h-4 shrink-0 text-slate-500" />}
            searchPlaceholder="Search month..."
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void runExport('excel')}
            disabled={!!exporting || statements.length === 0}
            className="h-10 w-10 shrink-0 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group disabled:opacity-40"
            title="Export to Excel"
            aria-label="Export to Excel"
          >
            {exporting === 'excel' ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />}
          </button>
          <button
            type="button"
            onClick={() => void runExport('pdf')}
            disabled={!!exporting || statements.length === 0}
            className="flex items-center justify-center w-10 h-10 shrink-0 text-[#991b1b] bg-[#fee2e2] hover:bg-[#fecaca] border border-[#fca5a5] rounded-xl transition-all duration-200 shadow-sm hover:shadow active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            title="Export to PDF"
            aria-label="Export to PDF"
          >
            {exporting === 'pdf' ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {unmapped > 0 && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          Some accounts are not mapped yet and are not included. Map them in the Mapping tab.
        </div>
      )}

      {statements.length === 0 ? (
        <NoData title="PICK MONTHS" message="Choose two or more months to compare." />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-black text-[#D4AF37] text-xs uppercase tracking-wider">
                <th rowSpan={2} className="px-5 py-3.5 text-center font-bold min-w-[260px] border-b border-[#D4AF37]/30">Financial Item</th>
                {statements.map(({ month }) => (
                  <th key={month.id} colSpan={2} className="px-4 py-3 text-center font-bold border-l border-white/10">{month.name}</th>
                ))}
                {showChange && <th colSpan={2} className="px-4 py-3 text-center font-bold border-l border-white/10">Change</th>}
              </tr>
              <tr className="bg-black text-[#D4AF37]/80 text-[11px] uppercase tracking-wider">
                {statements.map(({ month }) => (
                  <HeadPair key={month.id} a="AED" b="% of Sales" />
                ))}
                {showChange && <HeadPair a="AED" b="%" />}
              </tr>
            </thead>
            <tbody>
              {shownRows.map((i) => {
                const row = first.st.rows[i];
                const isTotal = row.kind === 'total';
                const a = first.st.rows[i];
                const z = last.st.rows[i];
                const diff = z.amount - a.amount;
                return (
                  <tr key={row.key} className={`border-t border-slate-100 ${isTotal ? 'bg-slate-100 font-black text-slate-900' : 'text-slate-800'}`}>
                    <td className="px-5 py-3 text-center">
                      <span className="inline-flex items-center justify-center gap-2">
                        {row.label}
                        <button
                          type="button"
                          onClick={() => setChartRow(i)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#B8932F] hover:bg-amber-50 transition-colors"
                          title={`Chart: ${row.label}`}
                        >
                          <BarChart3 className="w-4 h-4" />
                        </button>
                      </span>
                    </td>
                    {statements.map(({ month, st }) => {
                      const r = st.rows[i];
                      return (
                        <Pair key={month.id} amount={r.amount} pct={r.pct} />
                      );
                    })}
                    {showChange && (
                      <>
                        <td className="px-4 py-3 text-center tabular-nums border-l border-slate-100">{fmtChange(diff)}</td>
                        <td className="px-4 py-3 text-center tabular-nums">{a.amount === 0 ? '–' : fmtChangePct(diff / Math.abs(a.amount))}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {chartRow !== null && first && (
        <ChartModal
          label={first.st.rows[chartRow].label}
          expense={data.sections.find((x) => x.key === first.st.rows[chartRow].line)?.sign === 'expense'}
          points={statements.map(({ month, st }) => ({ name: month.name, aed: st.rows[chartRow].amount, pct: st.rows[chartRow].pct * 100 }))}
          onClose={() => setChartRow(null)}
        />
      )}
    </div>
  );
}

function ChartModal({ label, points, expense, onClose }: { label: string; points: { name: string; aed: number; pct: number }[]; expense: boolean; onClose: () => void }) {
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

function HeadPair({ a, b }: { a: string; b: string }) {
  return (
    <>
      <th className="px-4 py-2 text-center font-bold border-l border-white/10 min-w-[120px]">{a}</th>
      <th className="px-4 py-2 text-center font-bold min-w-[90px]">{b}</th>
    </>
  );
}

function Pair({ amount, pct }: { amount: number; pct: number }) {
  return (
    <>
      <td className={`px-4 py-3 text-center tabular-nums border-l border-slate-100 ${amount < 0 ? 'text-red-600' : ''}`}>{fmt(amount)}</td>
      <td className={`px-4 py-3 text-center tabular-nums ${pct < 0 ? 'text-red-600' : ''}`}>{fmtPct(pct)}</td>
    </>
  );
}
