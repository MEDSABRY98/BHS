'use server';

// Supplier Clearance form — suppliers list for the dropdown (read only, from bhs_SUPPLIERS).

import { getSessionUser, UnauthorizedError } from '@/app/Admin/Utils/session';
import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { formsOf } from '@/app/Forms/Shared/FormsPermissions';
import { SUPPLIER_CLEARANCE_FORM_ID } from '../SupplierClearanceTypes';

export type ClearanceSupplier = { id: string; name: string };

/** Every supplier name, A-Z. */
export async function listClearanceSuppliers(): Promise<ClearanceSupplier[]> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!formsOf(user).includes(SUPPLIER_CLEARANCE_FORM_ID)) throw new UnauthorizedError("You don't have permission to use this form.");

  const out: ClearanceSupplier[] = [];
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
      out.push({ id: String(r['SUPPLIER ID'] || r.ID || name).trim(), name });
    }
    if (!data || data.length < size) break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}
