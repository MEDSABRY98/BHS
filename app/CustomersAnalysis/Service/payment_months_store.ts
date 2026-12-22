// Server only (no 'use server'): reads the hand-picked payment months.
import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { paymentKey, type PaymentMonth } from '../Utils/PaymentMonths';

export const PAYMENT_MONTHS_TABLE = 'web_PAYMENT_MONTHS';
export const NEEDS_SQL = 'Run Plan/payment_months.sql in Supabase first (again if you ran the old version).';
export const isMissingTable = (e: any) => ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(e?.code);

export async function readPaymentMonths(): Promise<PaymentMonth[]> {
  const out: PaymentMonth[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await getSupabaseAdmin()
      .from(PAYMENT_MONTHS_TABLE)
      .select('NUMBER, CUSTOMER_ID, ENTRY_DATE, PAID_MONTH, PAYMENT_DATE, SPLITS')
      .order('ID', { ascending: true })
      .range(from, from + size - 1);
    if (error) throw error;
    for (const r of (data || []) as any[]) {
      out.push({
        number: r.NUMBER,
        customerId: r.CUSTOMER_ID,
        entryDate: String(r.ENTRY_DATE).slice(0, 10),
        months: Array.isArray(r.SPLITS) && r.SPLITS.length ? r.SPLITS : [{ month: r.PAID_MONTH, amount: 0 }],
        paymentDate: String(r.PAYMENT_DATE).slice(0, 10),
      });
    }
    if (!data || data.length < size) break;
  }
  return out;
}

/** For the reports: by payment key. Empty until the SQL has been run. */
export async function loadPaymentMonthMap(): Promise<Map<string, PaymentMonth>> {
  try {
    return new Map((await readPaymentMonths()).map((p) => [paymentKey(p.number, p.customerId, p.entryDate), p]));
  } catch (e) {
    if (!isMissingTable(e)) console.error('loadPaymentMonthMap', e);
    return new Map();
  }
}
