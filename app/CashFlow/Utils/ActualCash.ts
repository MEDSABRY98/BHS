// Cash Flow — what was actually collected and paid, per month of the entry date (net of debit / credit).
// Customers: the payment entries, same rule as the collections in Debit Insights (refunds / bounced are taken off).
// Suppliers: the saved Supplier Payment forms — a cheque counts in the month of its due date, a bank transfer in the month of the form.
// Only what is already due (today or earlier) is actual money out; later cheques are still forecast. Forms in another currency are left out (no rate here).
import { parseDate } from '@/app/CustomersAnalysis/DebitInsightsTab/Utils/DateUtils';
import { getInvoiceType } from '@/app/CustomersAnalysis/Utils/InvoiceType';
import type { CollectionFilters, MonthTotals } from './MonthlyProjection';
import type { SupplierPaymentCash } from '../Service/CashFlowSupplierPaymentsService';

export interface ActualCash {
  collected: MonthTotals;
  paid: MonthTotals;
}

const toNum = (v: unknown) => Number(String(v ?? 0).replace(/,/g, '')) || 0;

export function actualCash(customerRows: any[], supplierPayments: SupplierPaymentCash[], f: CollectionFilters): ActualCash {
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

  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  (supplierPayments || []).forEach((p) => {
    if ((p.currency || 'AED') !== 'AED') return;
    if (p.day > todayKey || !inRange(p.day)) return;
    add(out.paid, p.day.slice(0, 7), p.amount);
  });

  return out;
}
