'use server';

import { getSessionUser, isAdminUser, UnauthorizedError } from '@/app/Admin/Utils/session';
import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { isMissingTable, NEEDS_SQL, PAYMENT_MONTHS_TABLE, readPaymentMonths } from './payment_months_store';
import type { PaymentMonth } from '../Utils/PaymentMonths';

const TAB = 'payment-months';
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function requireTab() {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (isAdminUser(user, 'debit')) return user;
  let allowed: unknown;
  try {
    const perms = JSON.parse(String(user.role || '').trim() || '{}');
    allowed = perms?.debit || perms?.debit_tabs;
  } catch {
    return user; // unparsable role -> full access (same as the UI)
  }
  if (Array.isArray(allowed) && !allowed.includes(TAB)) throw new UnauthorizedError("You don't have permission for this action.");
  return user;
}

export async function getPaymentMonths(): Promise<{ success: true; items: PaymentMonth[] } | { success: false; error: string }> {
  try {
    await requireTab();
    return { success: true, items: await readPaymentMonths() };
  } catch (e: any) {
    return { success: false, error: isMissingTable(e) ? NEEDS_SQL : e?.message || 'Failed to load the payment months.' };
  }
}

export async function savePaymentMonths(input: PaymentMonth[]): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const user = await requireTab();
    const items = Array.isArray(input) ? input.slice(0, 2000) : [];
    const db = getSupabaseAdmin();
    const rows: Record<string, unknown>[] = [];
    for (const i of items) {
      const key = { NUMBER: String(i.number || '').trim(), CUSTOMER_ID: String(i.customerId || '').trim(), ENTRY_DATE: String(i.entryDate || '') };
      if (!key.NUMBER || !DATE_RE.test(key.ENTRY_DATE)) return { success: false, error: 'A payment has no number or date.' };
      const months = (Array.isArray(i.months) ? i.months : []).slice(0, 36).map((m) => ({ month: String(m.month || ''), amount: Number(m.amount) || 0 }));
      if (!months.length) {
        const { error } = await db.from(PAYMENT_MONTHS_TABLE).delete().match(key);
        if (error) throw error;
        continue;
      }
      const badMonth = months.some((m) => !MONTH_RE.test(m.month) || m.amount <= 0) || new Set(months.map((m) => m.month)).size !== months.length;
      if (badMonth || !DATE_RE.test(i.paymentDate)) return { success: false, error: `Check the months, amounts and date of ${key.NUMBER}.` };
      rows.push({ ...key, PAID_MONTH: months[0].month, SPLITS: months, PAYMENT_DATE: i.paymentDate, UPDATED_BY: String(user.id ?? ''), UPDATED_AT: new Date().toISOString() });
    }
    if (rows.length) {
      const { error } = await db.from(PAYMENT_MONTHS_TABLE).upsert(rows, { onConflict: 'NUMBER,CUSTOMER_ID,ENTRY_DATE' });
      if (error) throw error;
    }
    return { success: true };
  } catch (e: any) {
    console.error('savePaymentMonths', e);
    return { success: false, error: isMissingTable(e) ? NEEDS_SQL : e?.message || 'Failed to save.' };
  }
}
