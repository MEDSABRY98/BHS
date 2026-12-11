'use server';

// Mair Group debit reports — Sales DB invoice numbers (to spot the meat invoices that are not in Sales).

import { requireSession } from '@/app/Admin/Utils/session';
import { bhs_supabas } from '@/app/api/Supabase/supabase'; // the same client the Sales module reads web_Sales_DB with

const key = (n: unknown) => String(n ?? '').trim().split(/\s+/)[0].toUpperCase();

/**
 * Every invoice number in the Sales DB dated from `fromDate`, cut at the first space (SAL0/2026/00123 …).
 * The ledger invoice that is NOT in this list (dated from the same day on) is a meat invoice.
 */
export async function getSalesInvoiceKeys(fromDate: string): Promise<string[]> {
  await requireSession();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) throw new Error('Invalid date');
  const db = bhs_supabas;
  const size = 1000;

  const { count, error: cErr } = await db.from('web_Sales_DB').select('ID', { count: 'exact', head: true }).gte('INVOICE DATE', fromDate);
  if (cErr) throw new Error(cErr.message);
  const total = count || 0;

  const keys = new Set<string>();
  const pages = Math.ceil(total / size);
  for (let p = 0; p < pages; p += 8) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(8, pages - p) }, (_, i) =>
        db
          .from('web_Sales_DB')
          .select('"INVOICE NUMBER"')
          .gte('INVOICE DATE', fromDate)
          .order('ID', { ascending: true })
          .range((p + i) * size, (p + i) * size + size - 1),
      ),
    );
    for (const r of batch) {
      if (r.error) throw new Error(r.error.message);
      for (const row of (r.data || []) as any[]) {
        const k = key(row['INVOICE NUMBER']);
        if (k) keys.add(k);
      }
    }
  }
  return Array.from(keys);
}
