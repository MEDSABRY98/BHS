// P&L Excel: one workbook, two sheets - the statement as shown (accounts closed) and the same statement with every line's accounts opened under it.

import { exportStyledExcelWorkbook } from '@/app/Components/Export/ExcelExport';
import { hasBalance } from './IncomeStatement';
import type { Statement } from './IncomeStatement';
import type { MappingAccount } from './FinancialReportsTypes';

const r2 = (n: number) => Math.round(n * 100) / 100;
const safeName = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

export async function exportPnlExcel(statement: Statement, accounts: MappingAccount[], monthId: number, monthName: string) {
  const amountKey = `${monthName} (AED)`;
  const pctKey = '% of Net Sales';
  const pctOf = (n: number) => (statement.netSales ? r2((n / statement.netSales) * 100) : 0);

  const shown = statement.rows.filter((r) => r.kind === 'total' || hasBalance(r.amount));
  const closed: Record<string, unknown>[] = shown.map((r) => ({
    'Financial Item': r.label,
    [amountKey]: r2(r.amount),
    [pctKey]: r2(r.pct * 100),
  }));

  const opened: Record<string, unknown>[] = [];
  for (const r of shown) {
    opened.push({ 'Financial Item': r.label, [amountKey]: r2(r.amount), [pctKey]: r2(r.pct * 100) });
    if (r.kind === 'line' && r.line) {
      accounts
        .filter((a) => a.line === r.line && a.amounts[monthId] !== undefined && hasBalance(a.amounts[monthId]))
        .sort((a, b) => a.order - b.order || a.account.localeCompare(b.account))
        .forEach((a) => {
          const v = a.amounts[monthId] || 0;
          opened.push({ 'Financial Item': `   ${a.account}`, [amountKey]: r2(v), [pctKey]: pctOf(v) });
        });
    }
  }

  const options = { columnWidth: 26, numericColumns: [amountKey, pctKey] };
  const day = new Date().toISOString().split('T')[0];
  await exportStyledExcelWorkbook(
    [
      { name: 'P&L', data: closed, options },
      { name: 'P&L with Accounts', data: opened, options },
    ],
    `PnL_${safeName(monthName)}_${day}`
  );
}
