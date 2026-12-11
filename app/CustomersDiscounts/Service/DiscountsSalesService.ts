'use server';

// Customers Discounts: net sales come from the Sales module (the same sales data cache as Sales Analysis),
// not from the debit ledger. Returned compact: one row per customer per day.

import { requireSession } from '@/app/Admin/Utils/session';
import { getSalesDataServer } from '@/app/SalesAnalysis/Cache/SalesCache';

export interface DailyCustomerSales {
  customerId: string;
  date: string; // yyyy-mm-dd
  amount: number; // invoices minus returns (returns are negative in the sales data)
}

const toIso = (value: unknown): string => {
  const s = String(value ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function getSalesByCustomerDay(): Promise<DailyCustomerSales[]> {
  await requireSession();
  const rows = await getSalesDataServer();
  const map = new Map<string, DailyCustomerSales>();
  for (const r of rows || []) {
    const customerId = String(r.customerId || '').trim();
    const date = toIso(r.invoiceDate);
    if (!customerId || !date) continue;
    const key = `${customerId}|${date}`;
    const cur = map.get(key) || { customerId, date, amount: 0 };
    cur.amount += Number(r.amount) || 0;
    map.set(key, cur);
  }
  return Array.from(map.values()).map((x) => ({ ...x, amount: Math.round(x.amount * 100) / 100 }));
}
