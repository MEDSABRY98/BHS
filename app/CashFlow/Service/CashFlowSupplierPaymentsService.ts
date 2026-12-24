'use server';

// Cash Flow → Actual: what really went out to suppliers = the saved Supplier Payment forms (Suppliers Analysis → Supplier Payment).
// Read only. Anyone who may open the Actual tab sees every saved form here (not only his own), because the totals are company wide.

import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/session';

const SYSTEM_ID = 'expected-cash';
const TAB = 'actual';
const SUPPLIER_PAYMENT_FORM_ID = 'supplier-payment'; // same id as SuppliersAnalysis/SupplierPayment/SupplierPaymentTypes.ts

export interface SupplierPaymentCash {
  refNo: string;
  supplier: string;
  method: 'cheque' | 'transfer';
  /** yyyy-mm-dd: the cheque due date, or the form date for a bank transfer (no due date) */
  day: string;
  amount: number;
  currency: string;
}

function canViewActual(user: SessionUserRecord): boolean {
  if (isAdminUser(user, SYSTEM_ID)) return true;
  const raw = String(user.role || '').trim();
  if (!raw) return true;
  let perms: Record<string, unknown> = {};
  try {
    perms = JSON.parse(raw);
  } catch {
    return true;
  }
  if (Array.isArray(perms.systems) && !perms.systems.includes(SYSTEM_ID)) return false;
  const list = perms[SYSTEM_ID];
  return Array.isArray(list) ? list.includes(TAB) : true;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}/;

export async function getSupplierPaymentsCash(): Promise<SupplierPaymentCash[]> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!canViewActual(user)) throw new UnauthorizedError("You don't have permission for this action.");

  const db = getSupabaseAdmin();
  const out: SupplierPaymentCash[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('web_FORMS_ARCHIVE')
      .select('ID, REF_NO, DATA')
      .eq('FORM_ID', SUPPLIER_PAYMENT_FORM_ID)
      .order('ID', { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const r of (data || []) as any[]) {
      const d = r.DATA || {};
      const method = d.METHOD === 'transfer' ? 'transfer' : 'cheque';
      const raw = method === 'cheque' ? d.DUE_DATE || d.DATE : d.DATE;
      const day = DATE_RE.test(String(raw || '')) ? String(raw).slice(0, 10) : '';
      const amount = Number(String(d.AMOUNT ?? 0).replace(/,/g, '')) || 0;
      if (!day || !amount) continue;
      out.push({ refNo: String(r.REF_NO || ''), supplier: String(d.SUPPLIER_NAME || '').trim(), method, day, amount, currency: String(d.CURRENCY || 'AED') });
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}
