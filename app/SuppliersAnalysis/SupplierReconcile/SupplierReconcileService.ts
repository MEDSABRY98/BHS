'use server';

// Supplier Reconciliation — "our statement" straight from the Suppliers DB (web_SUPPLIERS_ANALYSIS):
// the supplier's open items (RESIDUAL AMOUNT ≠ 0) dated inside the chosen period. Read only.

import { getSessionUser, UnauthorizedError } from '@/app/Admin/Utils/session';
import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { getSupplierTableFor } from '@/app/api/Supabase/supabase';
import { formsOf } from '@/app/Forms/Shared/FormsPermissions';

const FORM_ID = 'supplier-reconcile';

export type ReconcileSupplier = { id: string; name: string };
/** one open item: amount + = we owe the supplier (invoice), - = payment / return still open */
export type OpenItem = { date: string; amount: number; number: string; reference: string };

async function requireUser() {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!formsOf(user).includes(FORM_ID)) throw new UnauthorizedError("You don't have permission to use this form.");
  return user;
}

const num = (v: unknown) => Number(String(v ?? 0).replace(/,/g, '')) || 0;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** any date the table may hold (2026-10-31, 2026-10-31T.., 31/10/2026) → yyyy-mm-dd */
function isoDate(v: unknown): string {
  const s = String(v ?? '').trim();
  const a = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (a) return `${a[1]}-${a[2]}-${a[3]}`;
  const b = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (b) return `${b[3]}-${b[2].padStart(2, '0')}-${b[1].padStart(2, '0')}`;
  return '';
}

/** Every supplier (id + name), A-Z. */
export async function listReconcileSuppliers(): Promise<ReconcileSupplier[]> {
  await requireUser();
  const out: ReconcileSupplier[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await getSupabaseAdmin()
      .from('bhs_SUPPLIERS')
      .select('ID, "SUPPLIER ID", "SUPPLIER NAME"')
      .order('ID', { ascending: true })
      .range(from, from + size - 1);
    if (error) throw new Error(error.message);
    for (const r of (data || []) as any[]) {
      const name = String(r['SUPPLIER NAME'] || '').trim();
      if (!name) continue;
      out.push({ id: String(r['SUPPLIER ID'] ?? '').trim(), name });
    }
    if (!data || data.length < size) break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** The supplier's open items between from and to (yyyy-mm-dd, both included; empty = no limit). */
export async function getOurOpenItems(supplierId: string, from: string, to: string): Promise<OpenItem[]> {
  await requireUser();
  const id = String(supplierId || '').trim();
  if (!id) return [];
  const out: OpenItem[] = [];
  const size = 1000;
  const table = await getSupplierTableFor('suppliers-analysis');
  for (let start = 0; ; start += size) {
    const { data, error } = await getSupabaseAdmin()
      .from(table)
      .select('*') // REFERENCE / REF are optional columns
      .eq('SUPPLIER ID', id)
      .order('ID', { ascending: true })
      .range(start, start + size - 1);
    if (error) {
      if ((error as any).code === '42P01') return [];
      throw new Error(error.message);
    }
    for (const r of (data || []) as any[]) {
      const residual = r2(num(r['RESIDUAL AMOUNT']));
      if (Math.abs(residual) < 0.005) continue; // closed
      const date = isoDate(r.DATE);
      if (!date || (from && date < from) || (to && date > to)) continue;
      const text = String(r.NUMBER ?? '').trim();
      const cut = text.search(/\s/);
      const number = cut < 0 ? text : text.slice(0, cut);
      const reference = String(r.REFERENCE ?? r.REF ?? '').trim() || (cut < 0 ? '' : text.slice(cut).trim());
      out.push({ date, amount: -residual, number, reference });
    }
    if (!data || data.length < size) break;
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, undefined, { numeric: true }));
}
