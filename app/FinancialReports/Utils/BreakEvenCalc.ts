// Break-even maths for one month (shared by the Break-Even tab and its PDF).
//
//   variable costs        = the sections marked as variable (COGS and Trade Spend by default)
//   contribution margin   = 1 − variable costs ÷ revenue
//   fixed costs           = total expenses − variable costs
//   net fixed costs       = fixed costs − other operating income (+ an extra amount typed in the tab, to try a scenario)
//   break-even revenue    = net fixed costs ÷ contribution margin
//
// "Other operating income" is every income section except Net Sales. Amounts keep the sign of the uploaded file,
// the same way the Income Statement adds them up.

import { lineTotals } from './IncomeStatement';
import { NET_SALES_KEY, type MappingAccount, type Section } from './FinancialReportsTypes';

export type BreakEvenLine = { key: string; name: string; amount: number; pct: number };

export type BreakEvenCalc = {
  monthName: string;
  revenue: number;
  variable: BreakEvenLine[];
  variableTotal: number;
  variablePct: number; // variable ÷ revenue
  contributionMargin: number; // amount
  contributionPct: number; // 1 − variablePct
  totalExpenses: number;
  otherIncome: number;
  expensesNetOfOther: number;
  fixedCosts: number;
  baseNetFixed: number; // net fixed costs from the data, before the extra amount
  extraFixed: number; // the extra fixed cost typed in the tab (0 = none)
  netFixedCosts: number; // base + extra: what the break-even uses
  result: number; // revenue − expenses net of other income (negative = loss)
  /** null when it can't be reached (no revenue, or the contribution margin is zero or negative) */
  breakEven: number | null;
  gap: number | null; // break-even − revenue (positive = revenue still has to grow)
  gapPct: number | null; // gap ÷ revenue
  /** Variable costs that were treated as fixed because, as picked, they ate more than all the revenue (no break-even exists then). */
  treatedAsFixed: BreakEvenLine[];
  /** The variable costs % of revenue as picked (before anything was moved to fixed). */
  requestedVariablePct: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The sections that are treated as variable costs unless the user picks others. */
export function defaultVariableKeys(sections: Section[]): string[] {
  return sections.filter((s) => s.sign === 'expense' && /cost of goods|\bcogs\b|trade\s*spend/i.test(s.name)).map((s) => s.key);
}

export function expenseSections(sections: Section[]): Section[] {
  return sections.filter((s) => s.sign === 'expense');
}

function compute(accounts: MappingAccount[], monthId: number, monthName: string, sections: Section[], variableKeys: string[], extraFixed: number): BreakEvenCalc {
  const t = lineTotals(accounts, monthId);
  const v = (key: string) => t[key] || 0;
  const revenue = v(NET_SALES_KEY);
  const pct = (n: number) => (revenue ? n / revenue : 0);

  const expenses = expenseSections(sections);
  const variable: BreakEvenLine[] = expenses
    .filter((s) => variableKeys.includes(s.key))
    .map((s) => ({ key: s.key, name: s.name, amount: v(s.key), pct: pct(v(s.key)) }));
  const variableTotal = r2(variable.reduce((sum, l) => sum + l.amount, 0));
  const totalExpenses = r2(expenses.reduce((sum, s) => sum + v(s.key), 0));
  const otherIncome = r2(sections.filter((s) => s.sign === 'income' && s.key !== NET_SALES_KEY).reduce((sum, s) => sum + v(s.key), 0));
  const fixedCosts = r2(totalExpenses - variableTotal);
  const baseNetFixed = r2(fixedCosts - otherIncome);
  const netFixedCosts = r2(baseNetFixed + extraFixed);
  const variablePct = pct(variableTotal);
  const contributionPct = 1 - variablePct;
  const contributionMargin = r2(revenue - variableTotal);
  const expensesNetOfOther = r2(totalExpenses - otherIncome + extraFixed); // the scenario amount counts as an extra expense, so the result moves with it

  let breakEven: number | null = null;
  if (revenue > 0 && contributionPct > 1e-9) breakEven = Math.max(0, netFixedCosts / contributionPct);
  const gap = breakEven === null ? null : breakEven - revenue;

  return {
    monthName,
    revenue,
    variable,
    variableTotal,
    variablePct,
    contributionMargin,
    contributionPct,
    totalExpenses,
    otherIncome,
    expensesNetOfOther,
    fixedCosts,
    baseNetFixed,
    extraFixed,
    netFixedCosts,
    result: r2(revenue - expensesNetOfOther),
    breakEven,
    gap,
    gapPct: gap === null ? null : pct(gap),
    treatedAsFixed: [],
    requestedVariablePct: variablePct,
  };
}

/**
 * Break-even for one month. When the picked variable costs are 100% of revenue or more there is no break-even, so the
 * smallest of them (never cost of goods first) are treated as fixed costs, one by one, until a contribution margin is left.
 */
export function calcBreakEven(accounts: MappingAccount[], monthId: number, monthName: string, sections: Section[], variableKeys: string[], extraFixed = 0): BreakEvenCalc {
  const first = compute(accounts, monthId, monthName, sections, variableKeys, extraFixed);
  if (first.breakEven !== null || first.revenue <= 0 || first.variable.length < 2) return first;
  const cogs = (n: string) => /cost of goods|\bcogs\b/i.test(n);
  // keep order: cost of goods first, then the biggest; the tail is moved to fixed first
  const ranked = [...first.variable].sort((a, b) => Number(cogs(b.name)) - Number(cogs(a.name)) || b.amount - a.amount);
  for (let keep = ranked.length - 1; keep >= 1; keep--) {
    const next = compute(accounts, monthId, monthName, sections, ranked.slice(0, keep).map((l) => l.key), extraFixed);
    if (next.breakEven !== null) return { ...next, treatedAsFixed: ranked.slice(keep), requestedVariablePct: first.variablePct };
  }
  return first;
}

// ───────────── formats ─────────────
export const fmt2 = (n: number) => {
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < -0.004 ? `(${s})` : s;
};
export const fmtInt = (n: number) => {
  const v = Math.round(n);
  return `${v < 0 ? '-' : ''}${Math.abs(v).toLocaleString('en-US')}`;
};
export const fmtPct2 = (n: number) => `${(n * 100).toFixed(2)}%`;
export const fmtSignedInt = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
export const fmtSignedPct1 = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n * 100).toFixed(1)}%`;
export const fmtMillions = (n: number) => `${(n / 1e6).toFixed(2)} million`;

// ───────────── chart geometry (same numbers for the screen chart and the PDF chart) ─────────────
export type ChartScale = { max: number; step: number; ticks: number[] };

export function chartScale(c: BreakEvenCalc): ChartScale {
  const need = Math.max(c.breakEven ?? 0, c.revenue, c.netFixedCosts, 1) * 1.06;
  const raw = need / 5;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const max = Math.ceil(need / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step / 1000; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { max, step, ticks };
}

export const tickLabel = (v: number) => {
  if (v === 0) return '0';
  if (v < 1e5) return `${Number((v / 1e3).toFixed(1))}K`;
  const s = (v / 1e6).toFixed(2); // 0.5M, 1.0M, 0.25M
  return `${s.endsWith('0') ? s.slice(0, -1) : s}M`;
};

/** Revenue line: y = x. Total cost line: y = net fixed costs + variable% × x. */
export const costAt = (c: BreakEvenCalc, x: number) => c.netFixedCosts + c.variablePct * x;
