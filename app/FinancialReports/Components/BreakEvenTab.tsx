'use client';

// Break-Even Point tab: pick one or more months (and which costs count as variable) and see the contribution margin,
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
  const [monthIds, setMonthIds] = useState<number[]>([]); // one or more months, shown side by side
  const [picked, setPicked] = useState<string[] | null>(null); // null = the default variable costs
  const [exporting, setExporting] = useState(false);
  const [extraText, setExtraText] = useState(''); // free scenario box: an amount added to the net fixed costs

  const load = useCallback(async () => {
    try {
      const d = await getComparisonData();
      setData(d);
      setMonthIds((cur) => {
        const keep = cur.filter((id) => d.months.some((m) => m.id === id));
        return keep.length ? keep : d.months.length ? [d.months[d.months.length - 1].id] : [];
      });
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the data');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const expenses = useMemo(() => (data ? expenseSections(data.sections) : []), [data]);
  const variableKeys = useMemo(() => {
    if (!data) return [];
    const keys = picked ?? defaultVariableKeys(data.sections);
    return keys.filter((k) => expenses.some((s) => s.key === k));
  }, [data, picked, expenses]);
  const extra = useMemo(() => {
    const n = Number(extraText.replace(/,/g, '').trim());
    return extraText.trim() !== '' && Number.isFinite(n) ? n : 0;
  }, [extraText]);
  // the chosen months in calendar order (data.months is sorted)
  const calcs = useMemo(
    () => (data ? data.months.filter((m) => monthIds.includes(m.id)).map((m) => calcBreakEven(data.accounts, m.id, m.name, data.sections, variableKeys, extra)) : []),
    [data, monthIds, variableKeys, extra],
  );
  const unmapped = data ? data.accounts.filter((a) => !a.line && monthIds.some((id) => a.amounts[id] !== undefined)).length : 0;

  if (error && !data) return <TabFetchError message={error} onRetry={() => void load()} />;
  if (!data) return <TabLoader />;
  if (data.months.length === 0) return <NoData title="NO MONTHS" message="Add a month card and upload its accounts first." />;

  const hasData = !!data && data.accounts.some((a) => monthIds.some((id) => a.amounts[id] !== undefined));

  const downloadPdf = async () => {
    if (!calcs.length || !hasData || exporting) return;
    setExporting(true);
    try {
      // one PDF with every selected month (calculation + chart pages of each)
      await exportBreakEvenPdf(calcs.map((calc) => ({ c: calc, variableNames: calc.variable.map((l) => shortName(l.name)).join(' and ') })));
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
            value={monthIds.map(String)}
            onChange={(v) => v.length && setMonthIds(v.map(Number))}
            options={data.months.map((m) => ({ value: String(m.id), label: m.name }))}
            allLabel="Select months"
            hideAll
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
          disabled={!calcs.length || !hasData || exporting}
          className="flex items-center justify-center w-10 h-10 shrink-0 text-[#991b1b] bg-[#fee2e2] hover:bg-[#fecaca] border border-[#fca5a5] rounded-xl transition-all duration-200 shadow-sm hover:shadow active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          title="Download PDF"
          aria-label="Download PDF"
        >
          {exporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
        </button>
      </div>

      {unmapped > 0 && hasData && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          Some accounts are not mapped yet and are not included. Map them in the Mapping tab.
        </div>
      )}

      {!hasData && <NoData title="NO DATA FOUND" message="The selected months have no accounts yet." />}

      {hasData && calcs.length === 1 && (
        <>
          <Calculation c={calcs[0]} variableNames={calcs[0].variable.map((l) => shortName(l.name)).join(' and ')} extraText={extraText} onExtra={setExtraText} />
          <ChartSection c={calcs[0]} />
        </>
      )}
      {hasData && calcs.length > 1 && <CompareView cs={calcs} extraText={extraText} onExtra={setExtraText} />}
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

/** The free box under Net fixed costs: whatever is typed is added to them, to try a scenario. */
function ExtraFixedInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      value={value}
      inputMode="decimal"
      onChange={(e) => onChange(e.target.value.replace(/[^\d.,-]/g, ''))}
      placeholder="0.00"
      aria-label="Extra fixed costs (scenario)"
      className="w-full max-w-[200px] mx-auto block px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-center text-sm font-bold tabular-nums outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20"
    />
  );
}

function Calculation({ c, variableNames, extraText, onExtra }: { c: BreakEvenCalc; variableNames: string; extraText: string; onExtra: (v: string) => void }) {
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
    { cells: ['Net fixed costs', fmt2(c.baseNetFixed), ''], strong: true },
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
            <tr className="text-slate-800">
              <td className="px-4 py-2.5 text-center border border-slate-200">Extra fixed costs (scenario)</td>
              <td className="px-4 py-2 text-center border border-slate-200">
                <ExtraFixedInput value={extraText} onChange={onExtra} />
              </td>
              <td className="px-4 py-2.5 border border-slate-200" />
            </tr>
            {c.extraFixed !== 0 && (
              <tr className="bg-[#faf7eb] font-bold text-slate-900">
                <td className="px-4 py-2.5 text-center border border-slate-200 tabular-nums">Net fixed costs incl. scenario</td>
                <td className="px-4 py-2.5 text-center border border-slate-200 tabular-nums">{fmt2(c.netFixedCosts)}</td>
                <td className="px-4 py-2.5 border border-slate-200" />
              </tr>
            )}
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
    <div className="space-y-1">
      <p className="text-sm font-bold text-slate-800">
        {done
          ? `Revenue is above break-even by ${fmtInt(c.revenue - be)}.`
          : `Revenue has to grow by ${fmtInt(be - c.revenue)}${c.gapPct !== null ? ` (${fmtSignedPct1(c.gapPct)})` : ''} to reach break-even.`}
      </p>
      <div className="relative h-[68px]">
        <div className="absolute top-0 text-xs text-slate-600 whitespace-nowrap" style={place(revPct)}>
          {c.monthName} revenue <b className="text-slate-900">{fmtInt(c.revenue)}</b>
        </div>
        <div className="absolute top-5 left-0 right-0 h-4 rounded-full bg-slate-200 overflow-hidden">
          <div className={`h-full rounded-full ${done ? 'bg-green-600' : 'bg-[#d97757]'}`} style={{ width: `${Math.max(0.8, revPct)}%` }} />
        </div>
        <div className="absolute top-[14px] h-6 w-[3px] bg-black rounded" style={{ left: `calc(${bePct}% - 1.5px)` }} />
        <div className="absolute top-[42px] text-xs text-slate-600 whitespace-nowrap" style={place(bePct)}>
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


/** One chart over time: months left to right (oldest first), a separate lane for revenue, total costs and break-even revenue. */
function MultiBreakEvenSvg({ cs }: { cs: BreakEvenCalc[] }) {
  const n = cs.length;
  const VW = Math.max(700, n * 150 + 100); // roomy gap between one month and the next
  const laneH = 150;
  const laneGap = 34;
  const padL = 64;
  const padR = 24;
  const top = 14;
  const lanes = [
    { name: 'Revenue', color: '#0d0d0d', vals: cs.map((c) => c.revenue as number | null) },
    { name: 'Total costs', color: '#64748b', vals: cs.map((c) => costAt(c, c.revenue) as number | null) },
    { name: 'Break-even revenue', color: '#d97757', vals: cs.map((c) => c.breakEven as number | null) },
  ];
  const VH = top + lanes.length * laneH + (lanes.length - 1) * laneGap + 40;
  const w = VW - padL - padR;
  const px = (i: number) => padL + (n === 1 ? w / 2 : (i / (n - 1)) * w * 0.8 + w * 0.1);
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${VW} ${VH}`} className="w-full h-auto" style={{ minWidth: Math.min(VW, n * 130 + 80) }} role="img" aria-label="Break-even by month">
        {lanes.map((lane, li) => {
          const y0 = top + li * (laneH + laneGap);
          const vals = lane.vals.filter((v): v is number => v !== null);
          const sc = chartScale({ ...cs[0], breakEven: Math.max(...vals, 1), revenue: 0, netFixedCosts: 0 } as BreakEvenCalc);
          const innerTop = y0 + 22; // room for the value labels above the highest point
          const innerH = laneH - 22;
          const py = (v: number) => innerTop + innerH - (v / sc.max) * innerH;
          const pts = lane.vals.map((v, i) => (v === null ? null : { x: px(i), y: py(v), v })).filter((q): q is { x: number; y: number; v: number } => q !== null);
          return (
            <g key={lane.name}>
              <rect x={padL} y={y0} width={w} height={laneH} rx={10} fill="#faf9f5" stroke="#eceae0" />
              <text x={padL + 12} y={y0 + 16} fontSize={11} fontWeight={800} fill={lane.color}>{lane.name}</text>
              {sc.ticks.map((t) => (
                <g key={t}>
                  <line x1={padL} y1={py(t)} x2={padL + w} y2={py(t)} stroke="#eceae0" strokeWidth={1} />
                  <text x={padL - 8} y={py(t) + 3.5} textAnchor="end" fontSize={10} fill="#64748b">{tickLabel(t)}</text>
                </g>
              ))}
              {pts.length > 1 && <polyline points={pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={lane.color} strokeWidth={3} strokeLinejoin="round" />}
              {pts.map((q, k) => (
                <g key={k}>
                  <circle cx={q.x} cy={q.y} r={5} fill={lane.color} stroke="#fff" strokeWidth={2} />
                  <text x={q.x} y={q.y - 11} textAnchor="middle" fontSize={10.5} fontWeight={700} fill={lane.color}>{fmtInt(q.v)}</text>
                </g>
              ))}
            </g>
          );
        })}
        {cs.map((c, i) => (
          <text key={c.monthName} x={px(i)} y={VH - 14} textAnchor="middle" fontSize={11} fontWeight={700} fill="#334155">{c.monthName}</text>
        ))}
      </svg>
      <p className="text-center text-xs text-slate-500 mt-2">Oldest month on the left. Each line has its own lane and scale. Revenue above the break-even value means that month is in profit.</p>
    </div>
  );
}

// ───────────────────────── two months side by side ─────────────────────────

/** A card with one value per month (the month name on the left, the number on the right). */
function KpiMulti({ label, rows }: { label: string; rows: { name: string; value: string; tone?: 'bad' | 'good' }[] }) {
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4">
      <div className="text-xs font-bold text-slate-500 text-center mb-3">{label}</div>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={r.name} className={`flex items-baseline justify-between gap-3 ${i > 0 ? 'border-t border-slate-200 pt-2' : ''}`}>
            <span className="text-xs text-slate-500 font-semibold">{r.name}</span>
            <span className={`text-xl sm:text-2xl font-extrabold tabular-nums ${r.tone === 'bad' ? 'text-red-700' : r.tone === 'good' ? 'text-green-700' : 'text-slate-800'}`}>{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function CompareView({ cs, extraText, onExtra }: { cs: BreakEvenCalc[]; extraText: string; onExtra: (v: string) => void }) {
  const names = cs.map((c) => c.monthName);
  const gapText = (c: BreakEvenCalc) => (c.gap === null ? 'n/a' : `${fmtSignedInt(c.gap)} (${fmtSignedPct1(c.gapPct as number)})`);

  // cost lines matched by name (a line is listed for a month even when it was moved to fixed)
  const lineOf = (c: BreakEvenCalc) => new Map([...c.variable, ...c.treatedAsFixed].map((l) => [l.name, l] as const));
  const maps = cs.map(lineOf);
  const order: string[] = [];
  cs.forEach((c) => [...c.variable, ...c.treatedAsFixed].forEach((l) => !order.includes(l.name) && order.push(l.name)));
  const pair = (f: (c: BreakEvenCalc) => [string, string]) => cs.flatMap((c) => f(c));
  const rows: { cells: string[]; strong?: boolean }[] = [
    ...order.map((n) => ({ cells: [shortName(n), ...cs.flatMap((_, k) => (maps[k].get(n) ? [fmt2(maps[k].get(n)!.amount), fmtPct2(maps[k].get(n)!.pct)] : ['-', '-']))] })),
    { cells: ['Total variable costs', ...pair((c) => [fmt2(c.variableTotal), fmtPct2(c.variablePct)])], strong: true },
    { cells: ['Contribution margin (1 − variable %)', ...pair((c) => [fmt2(c.contributionMargin), fmtPct2(c.contributionPct)])], strong: true },
    { cells: ['Fixed costs (total expenses − variable)', ...pair((c) => [fmt2(c.fixedCosts), ''])] },
    { cells: ['Less: other operating income', ...pair((c) => [fmt2(-c.otherIncome), ''])] },
    { cells: ['Net fixed costs', ...pair((c) => [fmt2(c.baseNetFixed), ''])], strong: true },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-extrabold text-slate-900">Break-Even Calculation</h2>
          <span className="text-xs text-slate-500">{names.join(' vs ')} · AED</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KpiMulti label="Revenue" rows={cs.map((c) => ({ name: c.monthName, value: fmtInt(c.revenue) }))} />
          <KpiMulti label="Total expenses net of other income" rows={cs.map((c) => ({ name: c.monthName, value: fmtInt(c.expensesNetOfOther) }))} />
          <KpiMulti label="Profit / (loss) after other income" rows={cs.map((c) => ({ name: c.monthName, value: fmtInt(c.result), tone: c.result < 0 ? 'bad' : 'good' }))} />
        </div>

        <Heading>Contribution Margin</Heading>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-black text-white text-xs">
                <th rowSpan={2} className="px-4 py-3 text-center font-bold border border-slate-300">Item</th>
                {names.map((n) => (
                  <th key={n} colSpan={2} className="px-4 py-2.5 text-center font-bold border border-slate-300">
                    {n}
                  </th>
                ))}
              </tr>
              <tr className="bg-black text-white text-xs">
                {names.flatMap((n) => [
                  <th key={`${n}-a`} className="px-3 py-2 text-center font-bold border border-slate-300 w-36">
                    Amount (AED)
                  </th>,
                  <th key={`${n}-p`} className="px-3 py-2 text-center font-bold border border-slate-300 w-28">
                    % of Revenue
                  </th>,
                ])}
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
              <tr className="text-slate-800">
                <td className="px-4 py-2.5 text-center border border-slate-200">Extra fixed costs (scenario, added to every month)</td>
                <td colSpan={cs.length * 2} className="px-4 py-2 text-center border border-slate-200">
                  <ExtraFixedInput value={extraText} onChange={onExtra} />
                </td>
              </tr>
              {cs.some((c) => c.extraFixed !== 0) && (
                <tr className="bg-[#faf7eb] font-bold text-slate-900">
                  <td className="px-4 py-2.5 text-center border border-slate-200">Net fixed costs incl. scenario</td>
                  {cs.map((c) => (
                    <td key={c.monthName} colSpan={2} className="px-4 py-2.5 text-center border border-slate-200 tabular-nums">
                      {fmt2(c.netFixedCosts)}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-slate-100 rounded-xl px-4 py-3 text-sm font-bold text-slate-800 space-y-1">
          {cs.map((c) => (
            <div key={c.monthName}>
              {c.breakEven !== null
                ? `${c.monthName}: Break-even revenue = ${fmt2(c.netFixedCosts)} ÷ ${fmtPct2(c.contributionPct)} ≈ ${fmtInt(c.breakEven)}`
                : `${c.monthName}: break-even revenue cannot be reached (the contribution margin is zero or negative).`}
            </div>
          ))}
        </div>

        <Heading>Result</Heading>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-black text-white text-xs">
                <th className="px-4 py-3 text-center font-bold border border-slate-300">Item</th>
                {names.map((n) => (
                  <th key={n} className="px-4 py-3 text-center font-bold border border-slate-300 w-56">
                    {n}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="text-slate-800">
                <td className="px-4 py-2.5 border border-slate-200 text-center">Revenue</td>
                {cs.map((c) => (
                  <td key={c.monthName} className="px-4 py-2.5 border border-slate-200 text-center tabular-nums">
                    {fmtInt(c.revenue)}
                  </td>
                ))}
              </tr>
              <tr className="bg-[#faf7eb] font-bold text-slate-900">
                <td className="px-4 py-2.5 border border-slate-200 text-center">Monthly break-even revenue</td>
                {cs.map((c) => (
                  <td key={c.monthName} className="px-4 py-2.5 border border-slate-200 text-center tabular-nums">
                    {c.breakEven !== null ? fmtInt(c.breakEven) : 'n/a'}
                  </td>
                ))}
              </tr>
              <tr className="text-slate-800">
                <td className="px-4 py-2.5 border border-slate-200 text-center">Gap vs revenue</td>
                {cs.map((c) => (
                  <td key={c.monthName} className="px-4 py-2.5 border border-slate-200 text-center tabular-nums">
                    {gapText(c)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="space-y-1 text-sm text-slate-700">
          {cs.map((c) =>
            c.breakEven !== null ? (
              <p key={c.monthName}>
                <b>{c.monthName}:</b> monthly revenue needs to reach about <b>AED {fmtMillions(c.breakEven)}</b> for revenue after {c.variable.map((l) => shortName(l.name)).join(' and ') || 'variable costs'} to cover the net fixed costs.
              </p>
            ) : null,
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-extrabold text-slate-900">Break-Even Chart</h2>
          <span className="text-xs text-slate-500">{names.join(' vs ')} · AED</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KpiMulti label="Break-even revenue" rows={cs.map((c) => ({ name: c.monthName, value: c.breakEven !== null ? fmtInt(c.breakEven) : 'n/a' }))} />
          <KpiMulti label="Revenue" rows={cs.map((c) => ({ name: c.monthName, value: fmtInt(c.revenue) }))} />
          <KpiMulti
            label="Gap to break-even"
            rows={cs.map((c) => ({ name: c.monthName, value: c.gap === null ? 'n/a' : fmtSignedInt(c.gap), tone: c.gap !== null && c.gap > 0 ? 'bad' : c.gap !== null && c.gap < 0 ? 'good' : undefined }))}
          />
        </div>

        <Heading>Where you are against break-even</Heading>
        <div className="space-y-1">
          {cs.map((c) => (
            <div key={c.monthName}>
              <div className="text-sm font-extrabold text-slate-900">{c.monthName}</div>
              <Progress c={c} />
            </div>
          ))}
        </div>

        <Heading>Revenue vs total costs</Heading>
        <div className={cs.length > 3 ? 'w-full' : 'max-w-3xl mx-auto'}>
          <MultiBreakEvenSvg cs={cs} />
        </div>
      </div>
    </div>
  );
}
