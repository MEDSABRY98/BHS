// Total "Discount Value" of the Values tab for each month (the same calculation: net sales × discount %,
// by main customer when it has a single config). Used by Cash Flow → Monthly Summary. The rent part is not included.

import { bhs_supabase, fetchAllData } from '@/app/api/Supabase/secureDb';
import { getSalesByCustomerDay } from '../Service/DiscountsSalesService';

/** monthKeys = 'YYYY-MM'. Returns 'YYYY-MM' → total discount value (AED). */
export async function loadDiscountValueByMonth(monthKeys: string[]): Promise<Record<string, number>> {
  const wanted = new Set(monthKeys);
  const out: Record<string, number> = {};
  monthKeys.forEach((k) => (out[k] = 0));
  if (!wanted.size) return out;

  const [discounts, customers, sales] = await Promise.all([
    fetchAllData(() => bhs_supabase.from('web_CUSTOMERS_DISCOUNTS').select('CUSTOMER_ID, DISCOUNT_TYPE, DISCOUNT_VALUE')),
    fetchAllData(() => bhs_supabase.from('bhs_CUSTOMERS').select('"CUSTOMER ID", "CUSTOMER MAIN NAME"')),
    getSalesByCustomerDay(),
  ]);

  const mainNameById = new Map<string, string>();
  (customers || []).forEach((d: any) => {
    const id = String(d['CUSTOMER ID'] ?? '').trim();
    const name = String(d['CUSTOMER MAIN NAME'] ?? '').trim();
    if (id && name) mainNameById.set(id, name);
  });

  // discount % per customer that has a config
  const percentById = new Map<string, number>();
  (discounts || []).forEach((d: any) => {
    const id = String(d.CUSTOMER_ID ?? '').trim();
    if (!id) return;
    percentById.set(id, percentById.get(id) || 0);
    if (d.DISCOUNT_TYPE === 'percentage') percentById.set(id, (percentById.get(id) || 0) + (Number(d.DISCOUNT_VALUE) || 0));
  });

  // two configs on the same main customer: keep each on its own ID (no double counting)
  const configsPerMain = new Map<string, number>();
  percentById.forEach((_, id) => {
    const main = mainNameById.get(id);
    if (main) configsPerMain.set(main, (configsPerMain.get(main) || 0) + 1);
  });

  // net sales per month per customer ID
  const netByMonth = new Map<string, Map<string, number>>();
  (sales || []).forEach((r) => {
    const key = String(r.date || '').slice(0, 7);
    if (!wanted.has(key)) return;
    const m = netByMonth.get(key) || new Map<string, number>();
    m.set(r.customerId, (m.get(r.customerId) || 0) + (Number(r.amount) || 0));
    netByMonth.set(key, m);
  });

  netByMonth.forEach((byId, key) => {
    const byMain = new Map<string, number>();
    byId.forEach((net, id) => {
      const main = mainNameById.get(id);
      if (main) byMain.set(main, (byMain.get(main) || 0) + net);
    });
    let total = 0;
    percentById.forEach((pct, id) => {
      const main = mainNameById.get(id);
      const useGroup = !!main && configsPerMain.get(main) === 1;
      const net = (useGroup ? byMain.get(main!) : byId.get(id)) || 0;
      if (net > 0) total += net * (pct / 100);
    });
    out[key] = Math.round(total * 100) / 100;
  });
  return out;
}
