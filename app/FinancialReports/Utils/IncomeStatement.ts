// Income Statement maths shared by the P&L, Comparison and Break-Even tabs.
// Amounts keep the sign of the uploaded file. A section either adds (income) or subtracts (expense) in its block's subtotal.

import { NET_SALES_KEY, type MappingAccount, type Section } from './FinancialReportsTypes';

export type StatementRow = {
  key: string;
  label: string;
  amount: number;
  pct: number;
  kind: 'line' | 'total';
  line?: string; // section key a 'line' row stands for (its accounts can be listed)
};

export type Statement = { rows: StatementRow[]; netSales: number; grossProfit: number; ebitda: number; netProfit: number; unmappedAccounts: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Total of every section (by section key) for one month. */
export function lineTotals(accounts: MappingAccount[], monthId: number): Record<string, number> {
  const t: Record<string, number> = {};
  for (const a of accounts) {
    if (!a.line) continue;
    t[a.line] = r2((t[a.line] || 0) + (a.amounts[monthId] || 0));
  }
  return t;
}

/** `sections` must be sorted like the statement (blocks in order, then the order you set). */
export function buildStatement(accounts: MappingAccount[], monthId: number, sections: Section[]): Statement {
  const t = lineTotals(accounts, monthId);
  const v = (key: string) => t[key] || 0;
  const netSales = v(NET_SALES_KEY);
  const pct = (n: number) => (netSales ? n / netSales : 0);

  const inBlock = (b: Section['block']) => sections.filter((s) => s.block === b);
  const net = (b: Section['block']) => r2(inBlock(b).reduce((sum, s) => sum + (s.sign === 'income' ? v(s.key) : -v(s.key)), 0));
  const lines = (b: Section['block']): StatementRow[] =>
    inBlock(b).map((s) => ({ key: s.key, label: s.name, amount: v(s.key), pct: pct(v(s.key)), kind: 'line', line: s.key }));
  const total = (label: string, n: number): StatementRow => ({ key: label, label, amount: n, pct: pct(n), kind: 'total' });

  const grossProfit = net('gross');
  const ebitda = r2(grossProfit + net('opex'));
  const pbt = r2(ebitda + net('below'));
  const netProfit = r2(pbt + net('tax'));

  const rows: StatementRow[] = [
    ...lines('gross'),
    total('Gross Profit', grossProfit),
    ...lines('opex'),
    total('EBITDA', ebitda),
    ...lines('below'),
    total('Profit Before Tax', pbt),
    ...lines('tax'),
    total('Net Profit', netProfit),
  ];
  return { rows, netSales, grossProfit, ebitda, netProfit, unmappedAccounts: accounts.filter((a) => !a.line && a.amounts[monthId] !== undefined).length };
}

/** Indexes of the statement rows to show: totals always; a line only when it has an amount in at least one of the given months (zero lines are hidden). */
export function visibleRowIndexes(statements: Statement[]): number[] {
  const first = statements[0];
  if (!first) return [];
  return first.rows.flatMap((row, i) => (row.kind === 'total' || statements.some((st) => Math.abs(st.rows[i].amount) > 0.004) ? [i] : []));
}

/** Accounts with a zero balance in the month are not shown. */
export const hasBalance = (amount: number | undefined) => Math.abs(amount || 0) > 0.004;
