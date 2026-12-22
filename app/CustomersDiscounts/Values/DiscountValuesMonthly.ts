// The "Discount Value" of the Values tab, per customer and month (the same calculation: net sales × discount %,
// by main customer when it has a single config). Used by Cash Flow → Monthly Summary. The rent part is not included.
// A month marked Settled is already on the customer's account (the open balance is net of it), so it is left out.

import { bhs_supabase, fetchAllData } from '@/app/api/Supabase/secureDb';
import { getSalesByCustomerDay } from '../Service/DiscountsSalesService';
import { parseSettlementId } from '../Utils/settlementUtils';

/** The discount of one config (a customer ID, or all the IDs of a main customer) on the sales of one month. */
export interface MonthDiscount {
  month: string; // 'YYYY-MM'
  customerIds: string[];
  value: number;
}

/** monthKeys = sales months, 'YYYY-MM'. */
export async function loadMonthDiscounts(monthKeys: string[]): Promise<MonthDiscount[]> {
  const wanted = new Set(monthKeys);
  const out: MonthDiscount[] = [];
  if (!wanted.size) return out;

  const [discounts, settlements, customers, sales] = await Promise.all([
    fetchAllData(() => bhs_supabase.from('web_CUSTOMERS_DISCOUNTS').select('ID, CUSTOMER_ID, DISCOUNT_TYPE, DISCOUNT_VALUE')),
    fetchAllData(() => bhs_supabase.from('web_CUSTOMERS_DISCOUNTS_SETTLEMENTS').select('ID, MONTH, YEAR, STATUS')),
    fetchAllData(() => bhs_supabase.from('bhs_CUSTOMERS').select('"CUSTOMER ID", "CUSTOMER MAIN NAME"')),
    getSalesByCustomerDay(),
  ]);

  const mainNameById = new Map<string, string>();
  (customers || []).forEach((d: any) => {
    const id = String(d['CUSTOMER ID'] ?? '').trim();
    const name = String(d['CUSTOMER MAIN NAME'] ?? '').trim();
    if (id && name) mainNameById.set(id, name);
  });

  // per discount: its first month and the months already settled
  const firstMonth = new Map<string, string>();
  const settled = new Set<string>(); // 'discountId|YYYY-MM'
  (settlements || []).forEach((r: any) => {
    const discountId = parseSettlementId(String(r.ID || ''))?.discountId;
    if (!discountId) return;
    const month = `${Number(r.YEAR)}-${String(Number(r.MONTH)).padStart(2, '0')}`;
    if (!firstMonth.has(discountId) || month < firstMonth.get(discountId)!) firstMonth.set(discountId, month);
    if (r.STATUS === 'Settled') settled.add(`${discountId}|${month}`);
  });

  // percentage configs per customer that has a config
  const configsById = new Map<string, { discountId: string; pct: number }[]>();
  (discounts || []).forEach((d: any) => {
    const id = String(d.CUSTOMER_ID ?? '').trim();
    if (!id) return;
    const list = configsById.get(id) || [];
    if (d.DISCOUNT_TYPE === 'percentage') list.push({ discountId: String(d.ID), pct: Number(d.DISCOUNT_VALUE) || 0 });
    configsById.set(id, list);
  });

  // two configs on the same main customer: keep each on its own ID (no double counting)
  const configsPerMain = new Map<string, number>();
  configsById.forEach((_, id) => {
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
    configsById.forEach((configs, id) => {
      // only what is still pending for this month (nothing before the discount started)
      const pct = configs
        .filter((c) => !settled.has(`${c.discountId}|${key}`) && !(key < (firstMonth.get(c.discountId) || '')))
        .reduce((a, c) => a + c.pct, 0);
      const main = mainNameById.get(id);
      const useGroup = !!main && configsPerMain.get(main) === 1;
      const net = (useGroup ? byMain.get(main!) : byId.get(id)) || 0;
      if (net <= 0 || pct <= 0) return;
      const customerIds = useGroup ? Array.from(mainNameById).filter(([, name]) => name === main).map(([cid]) => cid) : [id];
      out.push({ month: key, customerIds, value: net * (pct / 100) });
    });
  });
  return out;
}
