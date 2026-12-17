// Financial Reports — monthly account balances mapped to Income Statement sections.
// Tables: web_FINREP_MONTHS (a card = a month), web_FINREP_ENTRIES (account amounts per month),
//         web_FINREP_ACCOUNTS (account → section + order), web_FINREP_SECTIONS (the sections of the statement).

export const FIN_REPORTS_SYSTEM_ID = 'financial-reports';

export type FinReportsTabId = 'upload' | 'mapping' | 'manage' | 'pnl' | 'comparison' | 'breakeven';
export const FIN_REPORTS_TABS: FinReportsTabId[] = ['upload', 'mapping', 'manage', 'pnl', 'comparison', 'breakeven'];

export type FinReportsPermissions = { tabs: FinReportsTabId[]; canEdit: boolean };

/** Where a section sits in the statement: its lines are added up into the subtotal that follows the block. */
export type SectionBlock = 'gross' | 'opex' | 'below' | 'tax';
export const BLOCK_ORDER: SectionBlock[] = ['gross', 'opex', 'below', 'tax'];
export const BLOCK_LABELS: Record<SectionBlock, string> = {
  gross: 'Before Gross Profit',
  opex: 'Before EBITDA',
  below: 'Before Profit Before Tax',
  tax: 'Before Net Profit',
};
/** income adds to the subtotal, expense subtracts from it (amounts are always shown as uploaded). */
export type SectionSign = 'income' | 'expense';

export type Section = { key: string; name: string; block: SectionBlock; sign: SectionSign; order: number };

/** The % of net sales column is always measured against this section. */
export const NET_SALES_KEY = 'Net Sales';

const d = (name: string, block: SectionBlock, sign: SectionSign, order: number): Section => ({ key: name, name, block, sign, order });
export const DEFAULT_SECTIONS: Section[] = [
  d('Net Sales', 'gross', 'income', 1),
  d('Cost of Goods Sold', 'gross', 'expense', 2),
  d('Trade Spend', 'opex', 'expense', 3),
  d('Salaries & Wages', 'opex', 'expense', 4),
  d('Selling & Distribution Expenses', 'opex', 'expense', 5),
  d('Marketing Expenses', 'opex', 'expense', 6),
  d('General & Administrative Expenses', 'opex', 'expense', 7),
  d('Other Operating Income / Expenses', 'opex', 'income', 8),
  d('Management Fees', 'opex', 'expense', 9),
  d('Depreciation & Amortization', 'below', 'expense', 10),
  d('Finance Costs', 'below', 'expense', 11),
  d('Corporate Tax', 'tax', 'expense', 12),
];

/** Sections in statement order: by block, then by the order you set inside the block. */
export function sortSections(list: Section[]): Section[] {
  return [...list].sort((a, b) => BLOCK_ORDER.indexOf(a.block) - BLOCK_ORDER.indexOf(b.block) || a.order - b.order || a.name.localeCompare(b.name));
}

export type MonthCard = {
  id: number;
  name: string;
  accounts: number;
  unmapped: number;
  createdAt: string;
};

export type UploadRow = { account: string; amount: number; line?: string | null };

export type MappingAccount = {
  account: string;
  line: string | null; // section key
  order: number;
  amounts: Record<number, number>; // month id → amount (a share of Net Sales is already worked out into an amount)
  pcts: Record<number, number>; // month id → % of that month's Net Sales, for the months where the account is a share
};
export type MappingData = {
  months: { id: number; name: string }[];
  sections: Section[]; // sorted like the statement
  accounts: MappingAccount[];
};

// ── Month cards are named like "SEP 26" / "Oct 2026": they are always shown in calendar order ──
const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** year*12 + month of a card name, or null when the name has no month in it. */
export function monthKey(name: string): number | null {
  const lower = String(name || '').toLowerCase();
  const m = lower.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  if (!m) return null;
  const y = lower.match(/\b(\d{4}|\d{2})\b/);
  let year = y ? Number(y[1]) : 0;
  if (y && y[1].length === 2) year += 2000;
  return year * 12 + MONTH_NAMES.indexOf(m[1]);
}

/** Calendar order; names without a month go last (in the order they were added). */
export function sortByMonth<T extends { id: number; name: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const ka = monthKey(a.name);
    const kb = monthKey(b.name);
    if (ka === null && kb === null) return a.id - b.id;
    if (ka === null) return 1;
    if (kb === null) return -1;
    return ka - kb || a.id - b.id;
  });
}

/** One account row of one month card (Upload tab → open a card). */
export type MonthEntry = { account: string; amount: number; pct: number | null; line: string | null; order: number };
export type MonthDetail = {
  id: number;
  name: string;
  sections: Section[];
  entries: MonthEntry[];
  /** every existing account (with its shared mapping) - the add row picks from these */
  accounts: { account: string; line: string | null }[];
};
