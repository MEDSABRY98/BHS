// Hiding the meat invoices from Customers Analysis. A meat invoice is the one the Mair debit reports describe:
// a SAL/INV/RSAL/RINV line of MAIR GROUP dated from SPLIT whose number is not in the Sales DB.

import type { InvoiceRow } from '@/types';
import { inGroup, invoiceKey, toDay, SPLIT } from '@/app/Reports/MairDebit/MairDebitData';
import { isReturnInvoiceNo, isSalesInvoiceNo } from '@/app/SalesAnalysis/Utils/InvoiceNumber';
import { openAmountOf, residualOf } from '@/app/CustomersAnalysis/Utils/OpenItems';

const net = (r: InvoiceRow) => (Number(r.debit) || 0) - (Number(r.credit) || 0);
const openOf = (r: InvoiceRow) => residualOf(r) ?? 0;

/**
 * The rows without the meat invoices. A payment matched with a meat invoice is reduced by what it paid of it,
 * so the balance drops only by what is still open on the meat invoices (same figure as the reports).
 */
export function withoutMeatInvoices(rows: InvoiceRow[], salesKeys: Set<string>): InvoiceRow[] {
  const meat = new Set(
    rows.filter((r) => {
      if (!inGroup(r) || !(isSalesInvoiceNo(r.number) || isReturnInvoiceNo(r.number))) return false;
      const date = toDay(r.date);
      return !!date && date >= SPLIT && !salesKeys.has(invoiceKey(r.number));
    }),
  );
  if (!meat.size) return rows;

  const groupKey = (r: InvoiceRow) => (r.matching ? `${r.customerName}|${r.matching}` : '');
  const affected = new Set(Array.from(meat, groupKey).filter(Boolean));
  const groups = new Map<string, InvoiceRow[]>();
  for (const r of rows) {
    const k = groupKey(r);
    if (!affected.has(k) || meat.has(r)) continue;
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }

  const changed = new Map<InvoiceRow, InvoiceRow | null>();
  groups.forEach((others) => {
    // what the remaining lines must add up to: the open amount carried by them
    let excess = others.reduce((s, r) => s + openOf(r) - net(r), 0);
    const side = excess > 0 ? 'credit' : 'debit';
    let left = Math.abs(excess);
    for (const r of others) {
      if (left <= 0.005) break;
      const take = Math.min(left, Number(r[side]) || 0);
      if (take <= 0) continue;
      left -= take;
      const next = { ...r, [side]: Math.round((Number(r[side]) - take) * 100) / 100 };
      const empty = Math.abs(Number(next.debit) || 0) < 0.005 && Math.abs(Number(next.credit) || 0) < 0.005 && !openOf(next);
      changed.set(r, empty ? null : next);
    }
  });

  const result: InvoiceRow[] = [];
  for (const r of rows) {
    if (meat.has(r)) continue;
    const next = changed.has(r) ? changed.get(r) : r;
    if (next) result.push(next);
  }
  return result;
}
