import type { SupplierRecord, SupplierTransaction } from '../Service/suppliers_service';

export interface AnalyticsRow {
  id: string;
  name: string;
  term: number;
  previous: number; // net sales of last year
  current: number; // net sales of this year
  difference: number;
  percent: number | null; // null = nothing in either year
}

// "BILL/…" and "Bil0/…" ("BIL/…") are invoices; the same with an R in front ("RBILL/…") is a return.
const INVOICE = /^\s*BILL?\d*\//i;
const RETURN = /^\s*RBILL?\d*\//i;

const num = (v: unknown) => Number(String(v ?? 0).replace(/,/g, '')) || 0;
export const round2 = (n: number) => Math.round(n * 100) / 100;

export const changePercent = (previous: number, current: number) => {
  // nothing last year: anything this year counts as 100%
  if (Math.abs(previous) < 0.005) return Math.abs(current) < 0.005 ? null : Math.sign(current) * 100;
  return ((current - previous) / Math.abs(previous)) * 100;
};

/** A purchase line (invoice or return) of `year - 1` or `year`; null for anything else. */
function purchaseOf(t: SupplierTransaction, year: number) {
  const id = t['SUPPLIER ID'];
  const number = String(t.NUMBER ?? '');
  const isReturn = RETURN.test(number);
  if (!id || (!isReturn && !INVOICE.test(number))) return null;
  const date = String(t.DATE ?? '');
  const y = Number(date.slice(0, 4));
  if (y !== year && y !== year - 1) return null;
  // an invoice is a credit to the supplier, a return is a debit
  const amount = isReturn ? -(num(t.DEBIT) - num(t.CREDIT)) : num(t.CREDIT) - num(t.DEBIT);
  return { id, amount, month: Number(date.slice(5, 7)), isCurrent: y === year };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** One supplier, January → December: net purchases of `year - 1` and `year`. */
export function buildMonthly(transactions: SupplierTransaction[], supplierId: string, year: number) {
  const months = MONTHS.map((month) => ({ month, previous: 0, current: 0 }));
  for (const t of transactions) {
    const p = purchaseOf(t, year);
    const slot = p && p.id === supplierId ? months[p.month - 1] : undefined;
    if (p && slot) slot[p.isCurrent ? 'current' : 'previous'] += p.amount;
  }
  return months.map((m) => ({ ...m, previous: round2(m.previous), current: round2(m.current) }));
}

/** Net purchases (invoices − returns) of each supplier in `year - 1` and `year`. */
export function buildAnalytics(suppliers: SupplierRecord[], transactions: SupplierTransaction[], year: number): AnalyticsRow[] {
  const sums = new Map<string, { previous: number; current: number }>();
  for (const t of transactions) {
    const p = purchaseOf(t, year);
    if (!p) continue;
    const s = sums.get(p.id) || { previous: 0, current: 0 };
    s[p.isCurrent ? 'current' : 'previous'] += p.amount;
    sums.set(p.id, s);
  }

  const byId = new Map(suppliers.map((s) => [s['SUPPLIER ID'], s]));
  return Array.from(sums, ([id, s]) => {
    const previous = round2(s.previous);
    const current = round2(s.current);
    const supplier = byId.get(id);
    return {
      id,
      name: supplier?.['SUPPLIER NAME'] || id,
      term: Number(supplier?.['PAYMENT TERM']) || 0,
      previous,
      current,
      difference: round2(current - previous),
      percent: changePercent(previous, current),
    };
  });
}
