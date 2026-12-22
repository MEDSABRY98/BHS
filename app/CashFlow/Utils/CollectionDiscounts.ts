// Cash Flow — the customers discount is taken when the money is collected, so it sits in the collection month.
// For each customer and sales month: discount × (still open ÷ invoiced), split over the months those open amounts are due.
import { parseDate } from '@/app/CustomersAnalysis/DebitInsightsTab/Utils/DateUtils';
import { getInvoiceType } from '@/app/CustomersAnalysis/Utils/InvoiceType';
import type { MonthDiscount } from '@/app/CustomersDiscounts/Values/DiscountValuesMonthly';
import type { MonthTotals, OpenCollection } from './MonthlyProjection';

/** Each open amount's share of the discount. */
export function discountItems(ledger: any[], open: OpenCollection[], discounts: MonthDiscount[]): (OpenCollection & { discount: number })[] {
  const invoiced = new Map<string, number>(); // 'id|YYYY-MM' → sales invoices amount
  ledger.forEach((r) => {
    const debit = Number(r.debit) || 0;
    if (debit <= 0 || getInvoiceType(r) !== 'Sales') return;
    const d = r.date ? parseDate(r.date) : null;
    if (!d) return;
    const key = `${String(r.customerId || '').trim()}|${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    invoiced.set(key, (invoiced.get(key) || 0) + debit);
  });

  const openBy = new Map<string, OpenCollection[]>();
  open.forEach((o) => {
    const key = `${o.customerId}|${o.invoiceMonth}`;
    openBy.set(key, [...(openBy.get(key) || []), o]);
  });

  const out: (OpenCollection & { discount: number })[] = [];
  discounts.forEach((disc) => {
    const keys = disc.customerIds.map((id) => `${id}|${disc.month}`);
    const items = keys.flatMap((k) => openBy.get(k) || []);
    const openTotal = items.reduce((a, o) => a + o.amount, 0);
    if (openTotal <= 0.01) return;
    const invoicedTotal = keys.reduce((a, k) => a + (invoiced.get(k) || 0), 0);
    const value = disc.value * (invoicedTotal > 0.01 ? Math.min(1, openTotal / invoicedTotal) : 1);
    items.forEach((o) => out.push({ ...o, discount: value * (o.amount / openTotal) }));
  });
  return out;
}

export function discountByDueMonth(ledger: any[], open: OpenCollection[], discounts: MonthDiscount[]): MonthTotals {
  const out: MonthTotals = {};
  discountItems(ledger, open, discounts).forEach((o) => {
    out[o.dueMonth] = (out[o.dueMonth] || 0) + o.discount;
  });
  return out;
}
