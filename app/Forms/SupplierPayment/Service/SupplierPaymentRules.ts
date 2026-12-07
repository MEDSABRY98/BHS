// Supplier Payment rules (server side, plain module — NOT a server action file).
// 1) One form per supplier per due month (PERIOD_FROM = first day of the month).
// 2) Open value owed to a supplier = −(sum of RESIDUAL AMOUNT) from web_SUPPLIERS_ANALYSIS
//    (same rule as Suppliers Analysis / Suppliers Payables).

import type { SupabaseClient } from '@supabase/supabase-js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const norm = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

export const periodText = (periodFrom: string) => {
  const [y, m] = String(periodFrom).split('-');
  return `${MONTHS[Number(m) - 1] || m} ${y}`;
};

/** The saved form that already covers this supplier + month, or null. `excludeId` = the form being edited. */
export async function findDuplicatePayment(
  db: SupabaseClient,
  formId: string,
  supplier: { id?: string | null; name: string },
  periodFrom: string,
  excludeId?: string | null,
): Promise<{ id: string; refNo: string } | null> {
  const { data, error } = await db
    .from('web_FORMS_ARCHIVE')
    .select('ID, REF_NO, DATA')
    .eq('FORM_ID', formId)
    .eq('DATA->>PERIOD_FROM', periodFrom);
  if (error) throw new Error(error.message);
  const name = norm(supplier.name);
  const sid = norm(supplier.id);
  for (const r of (data || []) as any[]) {
    if (excludeId && String(r.ID) === String(excludeId)) continue;
    const d = r.DATA || {};
    if ((sid && norm(d.SUPPLIER_ID) === sid) || (name && norm(d.SUPPLIER_NAME) === name)) {
      return { id: String(r.ID), refNo: String(r.REF_NO || '') };
    }
  }
  return null;
}

export const duplicateMessage = (name: string, periodFrom: string, refNo: string) =>
  `A payment form for ${name} — ${periodText(periodFrom)} already exists (${refNo}). Only one form per supplier per month is allowed.`;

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
  let sum = 0;
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await db
      .from('web_SUPPLIERS_ANALYSIS')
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
