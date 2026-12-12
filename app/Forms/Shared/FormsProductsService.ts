'use server';

// The product catalog (bhs_PRODUCTS) for the forms that pick a product by barcode / name.
// Only a user who can open the form gets it.

import { getSessionUser, UnauthorizedError } from '@/app/Admin/Utils/session';
import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { formsOf } from './FormsPermissions';

export interface FormProduct {
  barcode: string;
  name: string;
}

export async function fetchFormProducts(formId: string): Promise<FormProduct[]> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!formsOf(user).includes(formId)) throw new UnauthorizedError("You don't have permission for this form.");

  const db = getSupabaseAdmin();
  const out: FormProduct[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await db
      .from('bhs_PRODUCTS')
      .select('"PRODUCT BARCODE", "PRODUCT NAME"')
      .order('PRODUCT NAME')
      .range(from, from + size - 1);
    if (error) throw new Error(error.message);
    for (const p of data || []) {
      const barcode = String((p as any)['PRODUCT BARCODE'] ?? '').trim();
      const name = String((p as any)['PRODUCT NAME'] ?? '').trim();
      if (barcode || name) out.push({ barcode, name });
    }
    if (!data || data.length < size) break;
  }
  return out;
}
