'use client';

// Break-Even Point tab: pick a month (and which costs count as variable) and see the contribution margin,
// the break-even revenue and the revenue-vs-costs chart. The PDF icon downloads the same two pages as a file.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CalendarDays, FileText, Layers, Loader2 } from 'lucide-react';
import MultiSelect from '@/app/Reports/Scheduled/Components/MultiSelect';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import { getComparisonData } from '../Service/FinancialReportsService';
import type { MappingData } from '../Utils/FinancialReportsTypes';
import {
  calcBreakEven,
  chartScale,
  costAt,
  defaultVariableKeys,
  expenseSections,
  fmt2,
  fmtInt,
  fmtMillions,
  fmtPct2,
  fmtSignedInt,
  fmtSignedPct1,
  tickLabel,
  type BreakEvenCalc,
} from '../Utils/BreakEvenCalc';
import { exportBreakEvenPdf } from '../Utils/BreakEvenExport';

const shortName = (n: string) => (/cost of goods sold/i.test(n) ? 'COGS' : n);

export default function BreakEvenTab({ reloadKey }: { reloadKey: number }) {
  const [data, setData] = useState<MappingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [monthId, setMonthId] = useState<number | null>(null);
  const [picked, setPicked] = useState<string[] | null>(null); // null = the default variable costs
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await getComparisonData();
      setData(d);
      setMonthId((cur) => (cur !== null && d.months.some((m) => m.id === cur) ? cur : d.months.length ? d.months[d.months.length - 1].id : null));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the data');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const month = data?.months.find((m) => m.id === monthId) ?? null;
  const expenses = useMemo(() => (data ? expenseSections(data.sections) : []), [data]);
  const variableKeys = useMemo(() => {
    if (!data) return [];
    const keys = picked ?? defaultVariableKeys(data.sections);
    return keys.filter((k) => expenses.some((s) => s.key === k));
  }, [data, picked, expenses]);
  const calc = useMemo(() => (data && month ? calcBreakEven(data.accounts, month.id, month.name, data.sections, variableKeys) : null), [data, month, variableKeys]);
  const unmapped = data && month ? data.accounts.filter((a) => !a.line && a.amounts[month.id] !== undefined).length : 0;

  if (error && !data) return <TabFetchError message={error} onRetry={() => void load()} />;
  if (!data) return <TabLoader />;
  if (data.months.length === 0) return <NoData title="NO MONTHS" message="Add a month card and upload its accounts first." />;

  const downloadPdf = async () => {
    if (!calc || exporting) return;
    setExporting(true);
    try {
      await exportBreakEvenPdf(calc, calc.variable.map((l) => shortName(l.name)).join(' and '));
    } catch (e) {
      console.error('pdf export failed:', e);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Break-Even Point</h1>
        <div className="w-64">
          <MultiSelect
            value={monthId === null ? [] : [String(monthId)]}
            onChange={(v) => v.length && setMonthId(Number(v[v.length - 1]))}
            options={data.months.map((m) => ({ value: String(m.id), label: m.name }))}
            allLabel="Select month"
            hideAll
            single
            noun="months"
            hideFooter
            icon={<CalendarDays className="w-4 h-4 shrink-0 text-slate-500" />}
            searchPlaceholder="Search month..."
          />
        </div>
        <div className="w-64">
          <MultiSelect
            value={variableKeys}
            onChange={(v) => setPicked(v)}
            options={expenses.map((s) => ({ value: s.key, label: s.name }))}
            allLabel="Variable costs"
            hideAll
            noun="costs"
            hideFooter
            icon={<Layers className="w-4 h-4 shrink-0 text-slate-500" />}
            searchPlaceholder="Search cost..."
          />
        </div>
        <button
          type="button"
          onClick={() => void downloadPdf()}
          disabled={!calc || exporting}
          className="flex items-center justify-center w-10 h-10 shrink-0 text-[#991b1b] bg-[#fee2e2] hover:bg-[#fecaca] border border-[#fca5a5] rounded-xl transition-all duration-200 shadow-sm hover:shadow active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          title="Download PDF"
          aria-label="Download PDF"
        >
          {exporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
        </button>
      </div>

      {unmapped > 0 && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          Some accounts are not mapped yet and are not included. Map them in the Mapping tab.
        </div>
      )}

      {calc && <Calculation c={calc} variableNames={calc.variable.map((l) => shortName(l.name)).join(' and ')} />}
      {calc && <ChartSection c={calc} />}
    </div>
  );
}

// ───────────────────────── calculation ─────────────────────────

function Kpi({ value, label, tone }: { value: string; label: string; tone?: 'bad' | 'good' }) {
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-center">
      <div className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${tone === 'bad' ? 'text-red-700' : tone === 'good' ? 'text-green-700' : 'text-slate-800'}`}>{value}</div>
      <div className="text-xs text-slate-500 mt-1.5">{label}</div>
    </div>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-1 h-5 bg-[#D4AF37] rounded-sm" />
      <h2 className="text-base font-extrabold text-slate-800">{children}</h2>
    </div>
  );
}

function Calculation({ c, variableNames }: { c: BreakEvenCalc; variableNames: string }) {
  const reachable = c.breakEven !== null;
  const barMax = Math.max(c.revenue, c.breakEven ?? 0, 1);
  const rows: { cells: string[]; strong?: boolean }[] = [
    ...c.variable.map((l) => ({ cells: [shortName(l.name), fmt2(l.amount), fmtPct2(l.pct)] })),
    // picked as variable but moved to fixed so a break-even exists: still listed, not counted in the total
    ...c.treatedAsFixed.map((l) => ({ cells: [shortName(l.name), fmt2(l.amount), fmtPct2(l.pct)] })),
    { cells: ['Total variable costs', fmt2(c.variableTotal), fmtPct2(c.variablePct)], strong: true },
    { cells: [`Contribution margin = 1 − ${fmtPct2(c.variablePct)}`, fmt2(c.contributionMargin), fmtPct2(c.contributionPct)], strong: true },
    { cells: [`Fixed costs (${fmt2(c.totalExpenses)} − ${fmt2(c.variableTotal)})`, fmt2(c.fixedCosts), ''] },
    { cells: ['Less: other operating income', fmt2(-c.otherIncome), ''] },
    { cells: ['Net fixed costs', fmt2(c.netFixedCosts), ''], strong: true },
  ];
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 space-y-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-extrabold text-slate-900">Break-Even Calculation</h2>
        <span className="text-xs text-slate-500">{c.monthName} · AED</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Kpi value={fmtInt(c.revenue)} label="Revenue" />
        <Kpi value={fmtInt(c.expensesNetOfOther)} label="Total expenses net of other income" />
        <Kpi value={fmtInt(c.result)} label={c.result < 0 ? 'Loss after other income' : 'Profit after other income'} tone={c.result < 0 ? 'bad' : 'good'} />
      </div>

      <Heading>Contribution Margin</Heading>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-black text-white text-xs">
              <th className="px-4 py-3 text-center font-bold border border-slate-300">Item</th>
              <th className="px-4 py-3 text-center font-bold border border-slate-300 w-36">Amount (AED)</th>
              <th className="px-4 py-3 text-center font-bold border border-slate-300 w-28">% of Revenue</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={r.strong ? 'bg-[#faf7eb] font-bold text-slate-900' : 'text-slate-800'}>
                {r.cells.map((cell, j) => (
                  <td key={j} className="px-4 py-2.5 text-center border border-slate-200 tabular-nums">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-slate-100 rounded-xl px-4 py-3 text-sm font-bold text-slate-800">
        {reachable ? `Break-even revenue = ${fmt2(c.netFixedCosts)} ÷ ${fmtPct2(c.contributionPct)} ≈ ${fmtInt(c.breakEven as number)}` : 'Break-even revenue cannot be reached: the contribution margin is zero or negative.'}
      </div>

      <Heading>Result</Heading>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-black text-white text-xs">
              <th className="px-4 py-3 text-left font-bold border border-slate-300">Item</th>
              <th className="px-4 py-3 text-right font-bold border border-slate-300 w-64">Amount (AED)</th>
            </tr>
          </thead>
          <tbody>
            <tr className="text-slate-800">
              <td className="px-4 py-2.5 border border-slate-200">{c.monthName} revenue</td>
              <td className="px-4 py-2.5 border border-slate-200 text-right tabular-nums">{fmtInt(c.revenue)}</td>
            </tr>
            <tr className="bg-[#faf7eb] font-bold text-slate-900">
              <td className="px-4 py-2.5 border border-slate-200">Monthly break-even revenue</td>
              <td className="px-4 py-2.5 border border-slate-200 text-right tabular-nums">{reachable ? fmtInt(c.breakEven as number) : 'n/a'}</td>
            </tr>
            <tr className="text-slate-800">
              <td className="px-4 py-2.5 border border-slate-200">Gap vs {c.monthName} revenue</td>
              <td className="px-4 py-2.5 border border-slate-200 text-right tabular-nums">{c.gap === null ? 'n/a' : `${fmtSignedInt(c.gap)} (${fmtSignedPct1(c.gapPct as number)})`}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="space-y-2 text-sm text-slate-700">
        <div className="flex items-center gap-3">
          <span className="w-40 shrink-0">{c.monthName} revenue</span>
          <div className="flex-1 h-3.5 relative">
            <div className="h-full bg-slate-400 rounded-sm" style={{ width: `${Math.max(0.5, (c.revenue / barMax) * 100)}%` }} />
          </div>
          <span className="w-24 text-right text-xs tabular-nums">{fmtInt(c.revenue)}</span>
        </div>
        {reachable && (
          <div className="flex items-center gap-3">
            <span className="w-40 shrink-0">Break-even</span>
            <div className="flex-1 h-3.5 relative">
              <div className="h-full bg-black rounded-sm" style={{ width: `${Math.max(0.5, ((c.breakEven as number) / barMax) * 100)}%` }} />
            </div>
            <span className="w-24 text-right text-xs tabular-nums">{fmtInt(c.breakEven as number)}</span>
          </div>
        )}
      </div>
      <p className="text-sm text-slate-700">
        {reachable && (
          <>
            Monthly revenue needs to reach about <b>AED {fmtMillions(c.breakEven as number)}</b> for revenue after {variableNames || 'variable costs'} to cover the net fixed costs.
          </>
        )}
      </p>
    </div>
  );
}

// ───────────────────────── chart ─────────────────────────

function ChartSection({ c }: { c: BreakEvenCalc }) {
  const reachable = c.breakEven !== null;
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 space-y-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-extrabold text-slate-900">Break-Even Chart</h2>
        <span className="text-xs text-slate-500">{c.monthName} · AED</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Kpi value={reachable ? fmtInt(c.breakEven as number) : 'n/a'} label="Break-even revenue" />
        <Kpi value={fmtInt(c.revenue)} label={`${c.monthName} revenue`} />
        <Kpi
          value={c.gap === null ? 'n/a' : fmtSignedInt(c.gap)}
          label={c.gapPct === null ? 'Gap to break-even' : `Gap to break-even (${fmtSignedPct1(c.gapPct)})`}
          tone={c.gap !== null && c.gap > 0 ? 'bad' : c.gap !== null && c.gap < 0 ? 'good' : undefined}
        />
      </div>

      <Heading>Where you are against break-even</Heading>
      <Progress c={c} />

      <Heading>Revenue vs total costs</Heading>
      <div className="max-w-3xl mx-auto">
        <BreakEvenSvg c={c} />
      </div>
    </div>
  );
}

/** One bar from 0 to the break-even revenue: how far this month's revenue has got. */
function Progress({ c }: { c: BreakEvenCalc }) {
  const be = c.breakEven;
  if (be === null) return null;
  const max = Math.max(be, c.revenue, 1);
  const revPct = (c.revenue / max) * 100;
  const bePct = (be / max) * 100;
  const done = c.revenue >= be;
  const place = (p: number) => ({ left: `${p}%`, transform: `translateX(-${p > 80 ? 100 : p < 20 ? 0 : 50}%)` });
  return (
    <div className="space-y-3">
      <p className="text-sm font-bold text-slate-800">
        {done
          ? `Revenue is above break-even by ${fmtInt(c.revenue - be)}.`
          : `Revenue has to grow by ${fmtInt(be - c.revenue)}${c.gapPct !== null ? ` (${fmtSignedPct1(c.gapPct)})` : ''} to reach break-even.`}
      </p>
      <div className="relative h-24">
        <div className="absolute top-0 text-xs text-slate-600 whitespace-nowrap" style={place(revPct)}>
          {c.monthName} revenue <b className="text-slate-900">{fmtInt(c.revenue)}</b>
        </div>
        <div className="absolute top-6 left-0 right-0 h-5 rounded-full bg-slate-200 overflow-hidden">
          <div className={`h-full rounded-full ${done ? 'bg-green-600' : 'bg-[#d97757]'}`} style={{ width: `${Math.max(0.8, revPct)}%` }} />
        </div>
        <div className="absolute top-[18px] h-9 w-[3px] bg-black rounded" style={{ left: `calc(${bePct}% - 1.5px)` }} />
        <div className="absolute top-[60px] text-xs text-slate-600 whitespace-nowrap" style={place(bePct)}>
          Break-even <b className="text-slate-900">{fmtInt(be)}</b>
        </div>
      </div>
    </div>
  );
}

function BreakEvenSvg({ c }: { c: BreakEvenCalc }) {
  const VW = 620;
  const VH = 540;
  const box = { x: 58, y: 16, w: VW - 58 - 16, h: VH - 16 - 50 };
  const sc = chartScale(c);
  const px = (v: number) => box.x + (v / sc.max) * box.w;
  const py = (v: number) => box.y + box.h - (v / sc.max) * box.h;
  const be = c.breakEven;
  const rev = c.revenue;
  const xCostEnd = costAt(c, sc.max) <= sc.max ? sc.max : (sc.max - c.netFixedCosts) / c.variablePct;
  const tag = (x: number, y: number, text: string, anchor: 'middle' | 'end' = 'middle') => {
    const w = text.length * 6.1 + 16;
    const left = anchor === 'middle' ? x - w / 2 : x - w;
    return (
      <g>
        <rect x={left} y={y - 12} width={w} height={17} rx={3} fill="#0d0d0d" />
        <text x={left + w / 2} y={y} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="#fff">
          {text}
        </text>
      </g>
    );
  };

  return (
    <svg viewBox={`0 0 ${VW} ${VH}`} className="w-full h-auto" role="img" aria-label="Break-even chart">
      {sc.ticks.map((t) => (
        <g key={t}>
          <line x1={px(t)} y1={box.y} x2={px(t)} y2={box.y + box.h} stroke="#eceae0" strokeWidth={1} />
          <line x1={box.x} y1={py(t)} x2={box.x + box.w} y2={py(t)} stroke="#eceae0" strokeWidth={1} />
          <text x={px(t)} y={box.y + box.h + 16} textAnchor="middle" fontSize={10} fill="#64748b">
            {tickLabel(t)}
          </text>
          <text x={box.x - 8} y={py(t) + 3.5} textAnchor="end" fontSize={10} fill="#64748b">
            {tickLabel(t)}
          </text>
        </g>
      ))}
      <text x={box.x + box.w / 2} y={VH - 8} textAnchor="middle" fontSize={11} fill="#64748b">
        Monthly revenue (AED)
      </text>

      {/* loss zone (left of break-even) and profit zone (right of it) */}
      {be !== null && be > 0 && c.netFixedCosts > 0 && <polygon points={`${px(0)},${py(0)} ${px(be)},${py(be)} ${px(0)},${py(c.netFixedCosts)}`} fill="#fbdad2" />}
      {be !== null && be < sc.max && <polygon points={`${px(be)},${py(be)} ${px(sc.max)},${py(sc.max)} ${px(sc.max)},${py(costAt(c, sc.max))}`} fill="#d6efdd" />}
      {be === null && <polygon points={`${px(0)},${py(0)} ${px(sc.max)},${py(sc.max)} ${px(xCostEnd)},${py(costAt(c, xCostEnd))} ${px(0)},${py(costAt(c, 0))}`} fill="#fbdad2" />}

      <line x1={px(0)} y1={py(costAt(c, 0))} x2={px(xCostEnd)} y2={py(costAt(c, xCostEnd))} stroke="#d97757" strokeWidth={3} />
      <line x1={px(0)} y1={py(0)} x2={px(sc.max)} y2={py(sc.max)} stroke="#0d0d0d" strokeWidth={3} />

      {/* this month: a dot on the revenue line */}
      <circle cx={px(rev)} cy={py(rev)} r={6} fill="#0d0d0d" stroke="#fff" strokeWidth={2} />
      {tag(px(rev) + 8, py(rev) + 28, `${c.monthName} ${fmtInt(rev)}`, px(rev) > box.x + box.w * 0.6 ? 'end' : 'middle')}

      {/* break-even point */}
      {be !== null && be <= sc.max && (
        <g>
          <circle cx={px(be)} cy={py(be)} r={9} fill="#fff" stroke="#0d0d0d" strokeWidth={2.5} />
          <circle cx={px(be)} cy={py(be)} r={5} fill="#d97757" />
          {tag(Math.min(px(be) + 24, box.x + box.w), py(be) - 22, `Break-even ${fmtInt(be)}`, 'end')}
        </g>
      )}
    </svg>
  );
}
