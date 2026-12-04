// Server-side helpers for Financial Categories: the hand-entered monthly water expenses and the customers' discount / rent configs.
// (Not a 'use server' file: plain helpers used by the services.)
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { parseSettlementId } from '@/app/CustomersDiscounts/Utils/settlementUtils';

export const EXPENSES_TABLE = 'web_FINCAT_EXPENSES';
const DISCOUNTS_TABLE = 'web_CUSTOMERS_DISCOUNTS';
const SETTLEMENTS_TABLE = 'web_CUSTOMERS_DISCOUNTS_SETTLEMENTS';

export type ExpenseRow = { month: string; salaries: number; petrol: number; maintenance: number; mobileLines: number };
export type DiscountDef = { id: string; customerId: string; type: 'percentage' | 'fixed_amount'; value: number; /** 'YYYY-MM' the discount / rent starts from ('' = unknown) */ start: string };
export type Extras = { expenseRows: ExpenseRow[]; expenseByMonth: Map<string, number>; discounts: DiscountDef[]; fp: string };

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
export function bustFinCatExtras() {
  cache = null;
}

export async function loadFinCatExtras(): Promise<Extras> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;

  let expenseRows: ExpenseRow[] = [];
  try {
    const rows = await fetchAll(EXPENSES_TABLE, '"MONTH","SALARIES","PETROL","MAINTENANCE","MOBILE_LINES"', 'MONTH');
    expenseRows = rows.map((r: any) => ({
      month: String(r.MONTH || ''), salaries: num(r.SALARIES), petrol: num(r.PETROL), maintenance: num(r.MAINTENANCE), mobileLines: num(r.MOBILE_LINES),
    })).filter((r) => /^\d{4}-\d{2}$/.test(r.month));
  } catch (e) {
    console.error('FinCat expenses not available (run plans/create_fincat_expenses.sql)', e);
  }
  const expenseByMonth = new Map<string, number>();
  for (const r of expenseRows) expenseByMonth.set(r.month, r.salaries + r.petrol + r.maintenance + r.mobileLines);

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
    console.error('FinCat: customers discounts not available', e);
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
