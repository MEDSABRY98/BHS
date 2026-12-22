// Cash Flow — what was actually collected and paid, per month of the entry date (net of debit / credit).
// Customers: the payment entries, same rule as the collections in Debit Insights (refunds / bounced are taken off).
// Suppliers: every entry that is not a bill, a return bill, a JV or an opening balance (money returned to us is taken off).
import { parseDate } from '@/app/CustomersAnalysis/DebitInsightsTab/Utils/DateUtils';
import { getInvoiceType } from '@/app/CustomersAnalysis/Utils/InvoiceType';
import type { CollectionFilters, MonthTotals } from './MonthlyProjection';

export interface ActualCash {
  collected: MonthTotals;
  paid: MonthTotals;
}

const NOT_A_PAYMENT = /^(BIL|RBIL|JV|OB)/;
const toNum = (v: unknown) => Number(String(v ?? 0).replace(/,/g, '')) || 0;

export function actualCash(customerRows: any[], supplierRows: any[], f: CollectionFilters): ActualCash {
  const out: ActualCash = { collected: {}, paid: {} };
  const inRange = (day: string) => (!f.from || day >= f.from) && (!f.to || day <= f.to);
  const add = (totals: MonthTotals, key: string, amount: number) => {
    totals[key] = (totals[key] || 0) + amount;
  };

  (customerRows || []).forEach((row) => {
    const type = getInvoiceType(row);
    if (type !== 'Payment' && type !== 'R-Payment') return;
    if (f.tags.length > 0) {
      const rowTags = String(row.customerTag || '').split(',').map((t) => t.trim()).filter(Boolean);
      if (!rowTags.some((tag) => f.tags.includes(tag))) return;
    }
    if (f.classes.length > 0 && !f.classes.includes(String(row.customerClass || '').trim())) return;
    if (f.cities.length > 0 && !f.cities.includes(String(row.city || '').trim())) return;
    const d = row.date ? parseDate(row.date) : null;
    if (!d) return;
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (!inRange(`${month}-${String(d.getDate()).padStart(2, '0')}`)) return;
    const amount = toNum(row.credit) - toNum(row.debit);
    add(out.collected, month, amount);
  });

  (supplierRows || []).forEach((t) => {
    const num = String(t.NUMBER || '').toUpperCase().trim();
    if (NOT_A_PAYMENT.test(num)) return;
    const day = t.DATE ? String(t.DATE).split('T')[0] : '';
    if (!day || !inRange(day)) return;
    const amount = toNum(t.DEBIT) - toNum(t.CREDIT);
    add(out.paid, day.slice(0, 7), amount);
  });

  return out;
}
