'use server';

// Supplier Payment form — suppliers list for the dropdown (read only, from bhs_SUPPLIERS).

import { getSessionUser, UnauthorizedError } from '@/app/Admin/Utils/session';
import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { formsOf } from '@/app/Forms/Shared/FormsPermissions';
import { SUPPLIER_PAYMENT_FORM_ID } from '../SupplierPaymentTypes';
import { extraPaymentMessage, findMonthPayments, openValueOf } from './SupplierPaymentRules';

export type PaymentSupplier = { id: string; name: string; paymentTerm: number };

/** Every supplier (name + payment term in days), A-Z. */
export async function listPaymentSuppliers(): Promise<PaymentSupplier[]> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!formsOf(user).includes(SUPPLIER_PAYMENT_FORM_ID)) throw new UnauthorizedError("You don't have permission to use this form.");

  const out: PaymentSupplier[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await getSupabaseAdmin()
      .from('bhs_SUPPLIERS')
      .select('ID, "SUPPLIER ID", "SUPPLIER NAME", "PAYMENT TERM"')
      .order('ID', { ascending: true })
      .range(from, from + size - 1);
    if (error) throw new Error(error.message);
    for (const r of (data || []) as any[]) {
      const name = String(r['SUPPLIER NAME'] || '').trim();
      if (!name) continue;
      out.push({ id: String(r['SUPPLIER ID'] || r.ID || name).trim(), name, paymentTerm: Number(r['PAYMENT TERM']) || 0 });
    }
    if (!data || data.length < size) break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

async function requireFormUser() {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!formsOf(user).includes(SUPPLIER_PAYMENT_FORM_ID)) throw new UnauthorizedError("You don't have permission to use this form.");
  return user;
}

/** Open value owed to this supplier for the chosen month (periodFrom = yyyy-mm-01), from Suppliers Analysis (web_SUPPLIERS_ANALYSIS). */
export async function getSupplierOpenValue(supplierId: string, periodFrom: string): Promise<number> {
  await requireFormUser();
  return openValueOf(getSupabaseAdmin(), supplierId, periodFrom);
}

/** Notice for the form: does this supplier already have saved forms in this month? (several are allowed — it is only a heads-up) */
export async function checkPaymentDuplicate(
  supplierId: string,
  supplierName: string,
  periodFrom: string,
  excludeId?: string | null,
): Promise<{ exists: boolean; count?: number; refNo?: string; message?: string }> {
  await requireFormUser();
  if (!supplierName || !/^\d{4}-\d{2}-01$/.test(periodFrom)) return { exists: false };
  const list = await findMonthPayments(getSupabaseAdmin(), SUPPLIER_PAYMENT_FORM_ID, { id: supplierId, name: supplierName }, periodFrom, excludeId);
  if (!list.length) return { exists: false };
  const refs = list.map((x) => x.refNo);
  return { exists: true, count: list.length, refNo: refs[0], message: extraPaymentMessage(supplierName, periodFrom, list.length, refs) };
}
