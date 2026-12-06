// Server-side helpers for Financial Categories: the hand-entered monthly expenses (each line charged to a category) and the customers' discount / rent configs.
// (Not a 'use server' file: plain helpers used by the services.)
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { parseSettlementId } from '@/app/CustomersDiscounts/Utils/settlementUtils';

export const EXPENSES_TABLE = 'web_FINCAT_EXPENSES';
const DISCOUNTS_TABLE = 'web_CUSTOMERS_DISCOUNTS';
const SETTLEMENTS_TABLE = 'web_CUSTOMERS_DISCOUNTS_SETTLEMENTS';

/** category = the category's English name the expense is charged to ('' on old lines = the water categories) */
export type ExpenseLine = { name: string; category: string; amount: number };
export type ExpenseRow = { month: string; lines: ExpenseLine[]; total: number };
export type DiscountDef = { id: string; customerId: string; type: 'percentage' | 'fixed_amount'; value: number; /** 'YYYY-MM' the discount / rent starts from ('' = unknown) */ start: string };
export type Extras = { expenseRows: ExpenseRow[]; /** month -> (category -> amount); the '' category is the old water-only lines */ expenseByMonth: Map<string, Map<string, number>>; discounts: DiscountDef[]; fp: string };

async function fetchAll(table: string, columns: string, orderBy: string): Promise<any[]> {
  const out: any[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await getSupabaseAdmin().from(table).select(columns).order(orderBy, { ascending: true }).range(from, from + size - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return out;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pad2 = (n: number) => String(n).padStart(2, '0');

let cache: { at: number; value: Extras } | null = null;
const TTL_MS = 60_000;
/** Call after the expenses were saved so the next report sees them at once. */
export function bustFinSalesExtras() {
  cache = null;
}

export async function loadFinSalesExtras(): Promise<Extras> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;

  let expenseRows: ExpenseRow[] = [];
  try {
    const rows = await fetchAll(EXPENSES_TABLE, '"MONTH","LINES"', 'MONTH');
    expenseRows = rows.map((r: any) => {
      const lines: ExpenseLine[] = (Array.isArray(r.LINES) ? r.LINES : [])
        .map((l: any) => ({ name: String(l?.name ?? '').trim(), category: String(l?.category ?? '').trim(), amount: num(l?.amount) }))
        .filter((l: ExpenseLine) => l.name || l.amount);
      return { month: String(r.MONTH || ''), lines, total: lines.reduce((t, l) => t + l.amount, 0) };
    }).filter((r) => /^\d{4}-\d{2}$/.test(r.month));
  } catch (e) {
    console.error('FinSales expenses not available (run create_fincat_expenses.sql)', e);
  }
  const expenseByMonth = new Map<string, Map<string, number>>();
  for (const r of expenseRows) {
    const byCat = new Map<string, number>();
    for (const l of r.lines) if (l.amount > 0) byCat.set(l.category, (byCat.get(l.category) || 0) + l.amount);
    expenseByMonth.set(r.month, byCat);
  }

  let discounts: DiscountDef[] = [];
  try {
    const [d, s] = await Promise.all([
      fetchAll(DISCOUNTS_TABLE, '"ID","CUSTOMER_ID","DISCOUNT_TYPE","DISCOUNT_VALUE"', 'ID'),
      fetchAll(SETTLEMENTS_TABLE, '"ID","MONTH","YEAR"', 'ID'),
    ]);
    const startById = new Map<string, string>();
    for (const r of s) {
      const p = parseSettlementId(String(r.ID || ''));
      if (!p) continue;
      const year = Number(r.YEAR) || p.year || 0;
      const month = Number(r.MONTH) || p.month || 0;
      if (!year || !month) continue;
      const key = `${year}-${pad2(month)}`;
      const cur = startById.get(p.discountId);
      if (!cur || key < cur) startById.set(p.discountId, key);
    }
    discounts = d.map((r: any) => ({
      id: String(r.ID || ''),
      customerId: String(r.CUSTOMER_ID || '').trim(),
      type: (String(r.DISCOUNT_TYPE) === 'percentage' ? 'percentage' : 'fixed_amount') as DiscountDef['type'],
      value: num(r.DISCOUNT_VALUE),
      start: startById.get(String(r.ID || '')) || '',
    })).filter((r) => r.customerId && r.value > 0);
  } catch (e) {
    console.error('FinSales: customers discounts not available', e);
  }

  const fp = JSON.stringify([expenseRows, discounts.map((x) => [x.id, x.customerId, x.type, x.value, x.start])]);
  const value: Extras = { expenseRows, expenseByMonth, discounts, fp: String(fp.length) + ':' + hash(fp) };
  cache = { at: Date.now(), value };
  return value;
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
