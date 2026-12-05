import type { DailyCustomerSales } from '../Service/DiscountsSalesService';

/**
 * Net sales per customer ID from the Sales module data (invoices minus returns),
 * for invoice dates within [dateFrom, dateTo] (inclusive, yyyy-mm-dd).
 */
export function buildNetSalesByCustomerId(
  salesRows: DailyCustomerSales[],
  dateFrom: string,
  dateTo: string,
): Map<string, number> {
  const from = String(dateFrom || '').slice(0, 10);
  const to = String(dateTo || '').slice(0, 10);
  const map = new Map<string, number>();

  for (const row of salesRows || []) {
    if (from && row.date < from) continue;
    if (to && row.date > to) continue;
    map.set(row.customerId, (map.get(row.customerId) || 0) + (Number(row.amount) || 0));
  }

  return map;
}
