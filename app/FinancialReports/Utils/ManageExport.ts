// Excel export of the Manage tab: one workbook, one sheet per view (Sections, Accounts, Mapping).

import { exportStyledExcelWorkbook } from '@/app/Components/Export/ExcelExport';
import { BLOCK_LABELS, type MappingData } from './FinancialReportsTypes';

const NOT_MAPPED = 'Not mapped';

export async function exportManageWorkbook(data: MappingData): Promise<void> {
  const nameOf = (key: string | null) => (key ? data.sections.find((s) => s.key === key)?.name || '—' : NOT_MAPPED);
  const count = new Map<string, number>();
  data.accounts.forEach((a) => a.line && count.set(a.line, (count.get(a.line) || 0) + 1));

  const sections = data.sections.map((s) => ({
    Section: s.name,
    Position: BLOCK_LABELS[s.block],
    Type: s.sign === 'income' ? 'Income' : 'Expense',
    Accounts: count.get(s.key) || 0,
  }));

  // like the Accounts view: by section (statement order, not mapped last), then by account name
  const idx = new Map(data.sections.map((s, i) => [s.key, i]));
  const pos = (line: string | null) => (line && idx.has(line) ? (idx.get(line) as number) : Number.MAX_SAFE_INTEGER);
  const accounts = [...data.accounts]
    .sort((a, b) => pos(a.line) - pos(b.line) || a.account.localeCompare(b.account))
    .map((a) => ({ Account: a.account, Section: nameOf(a.line), Months: Object.keys(a.amounts).length }));

  // like the Mapping view: not mapped first (A-Z), then each section with its accounts in their order
  const mapping: Record<string, unknown>[] = [];
  data.accounts
    .filter((a) => !a.line)
    .sort((a, b) => a.account.localeCompare(b.account, 'en', { sensitivity: 'base', numeric: true }))
    .forEach((a) => mapping.push({ Account: a.account, 'Income Statement Line': NOT_MAPPED, Order: '' }));
  data.sections.forEach((s) => {
    data.accounts
      .filter((a) => a.line === s.key)
      .sort((a, b) => a.order - b.order || a.account.localeCompare(b.account))
      .forEach((a, i) => mapping.push({ Account: a.account, 'Income Statement Line': s.name, Order: i + 1 }));
  });

  await exportStyledExcelWorkbook(
    [
      { name: 'Sections', data: sections, options: { columnWidth: 34 } },
      { name: 'Accounts', data: accounts, options: { columnWidth: 40 } },
      { name: 'Mapping', data: mapping, options: { columnWidth: 40 } },
    ],
    'Financial_Reports_Manage',
  );
}
