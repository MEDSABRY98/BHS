// Supplier Payment rules (server side, plain module — NOT a server action file).
// 1) A supplier may have several forms in the same due month (PERIOD_FROM = first day of the month); the form just warns that it is the 2nd, 3rd… payment.
// 2) Open value owed to a supplier = −(sum of RESIDUAL AMOUNT) from web_SUPPLIERS_ANALYSIS
//    (same rule as Suppliers Analysis / Suppliers Payables).

import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupplierTableFor } from '@/app/api/Supabase/supabase';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const norm = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

export const periodText = (periodFrom: string) => {
  const [y, m] = String(periodFrom).split('-');
  return `${MONTHS[Number(m) - 1] || m} ${y}`;
};

/** The saved forms that already cover this supplier + month (oldest first). `excludeId` = the form being edited. */
export async function findMonthPayments(
  db: SupabaseClient,
  formId: string,
  supplier: { id?: string | null; name: string },
  periodFrom: string,
  excludeId?: string | null,
): Promise<{ id: string; refNo: string }[]> {
  const { data, error } = await db
    .from('web_FORMS_ARCHIVE')
    .select('ID, REF_NO, DATA')
    .eq('FORM_ID', formId)
    .eq('DATA->>PERIOD_FROM', periodFrom)
    .order('CREATED_AT', { ascending: true });
  if (error) throw new Error(error.message);
  const name = norm(supplier.name);
  const sid = norm(supplier.id);
  const out: { id: string; refNo: string }[] = [];
  for (const r of (data || []) as any[]) {
    if (excludeId && String(r.ID) === String(excludeId)) continue;
    const d = r.DATA || {};
    if ((sid && norm(d.SUPPLIER_ID) === sid) || (name && norm(d.SUPPLIER_NAME) === name)) {
      out.push({ id: String(r.ID), refNo: String(r.REF_NO || '') });
    }
  }
  return out;
}

const ORDINALS = ['', '1st', '2nd', '3rd'];
/** Notice shown on the form: `existing` = how many forms this supplier already has in that month. */
export const extraPaymentMessage = (name: string, periodFrom: string, existing: number, refNos: string[]) =>
  `Note: ${name} already has ${existing} payment form${existing > 1 ? 's' : ''} for ${periodText(periodFrom)} (${refNos.join(', ')}). This will be the ${ORDINALS[existing + 1] || `${existing + 1}th`} payment of the month.`;

/**
 * Open value owed to the supplier (AED) for ONE month, from Suppliers Analysis: only the open lines dated inside that month.
 * periodFrom = first day of the month (yyyy-mm-01). 0 when nothing is owed.
 */
export async function openValueOf(db: SupabaseClient, supplierId: string, periodFrom: string): Promise<number> {
  const id = String(supplierId || '').trim();
  const m = /^(\d{4})-(\d{2})-01$/.exec(periodFrom);
  if (!id || !m) return 0;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const next = mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, '0')}-01`;
  const table = await getSupplierTableFor('suppliers-analysis');
  let sum = 0;
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await db
      .from(table)
      .select('"RESIDUAL AMOUNT"')
      .eq('SUPPLIER ID', id)
      .gte('DATE', periodFrom)
      .lt('DATE', next)
      .order('ID', { ascending: true })
      .range(from, from + size - 1);
    if (error) {
      if ((error as any).code === '42P01') return 0; // table not created yet
      throw new Error(error.message);
    }
    for (const r of (data || []) as any[]) sum += Number(String(r['RESIDUAL AMOUNT'] ?? 0).replace(/,/g, '')) || 0;
    if (!data || data.length < size) break;
  }
  const open = Math.round(-sum * 100) / 100; // invoices are negative, payments positive
  return open > 0.005 ? open : 0;
}
