// Adcoop open debit: the open invoices of three customers up to a chosen date, grouped by customer, oldest invoice first.
// Open amount of a line follows the Customers Analysis rule (residual of matched lines, debit − credit of unmatched ones).

import type { InvoiceRow } from '@/types';
import { toDay, inGroup, invoiceKey, SPLIT } from '../MairDebit/MairDebitData';
import { isReturnInvoiceNo, isSalesInvoiceNo } from '@/app/SalesAnalysis/Utils/InvoiceNumber';

export const ADCOOP_CUSTOMERS = ['MAIR GROUP - P.J.S.C', 'Earth Super Market LLC', 'Coops Super Market Sole Proprietorship LLC'];

export interface AdcoopLine {
  customer: string;
  date: string; // yyyy-mm-dd ('' = unknown)
  number: string;
  open: number;
}

export interface AdcoopReport {
  from: string;
  to: string;
  lines: AdcoopLine[]; // every customer together, oldest invoice first
  total: number;
  missing: string[]; // customers with no open line in the period
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const compact = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9؀-ۿ]/g, '');

/**
 * `meatKeys` = the Sales DB invoice numbers dated from SPLIT. When given, the meat invoices of MAIR GROUP
 * (SAL/INV/RSAL/RINV lines dated from SPLIT that are NOT in the Sales DB) are left out. Without it every open line counts.
 */
export function buildAdcoopReport(rows: InvoiceRow[], from: string, to: string, meatKeys?: Set<string>): AdcoopReport {
  const wanted = new Map(ADCOOP_CUSTOMERS.map((n) => [compact(n), n]));
  const lines: AdcoopLine[] = [];

  for (const r of rows) {
    const customer = wanted.get(compact(r.customerName));
    if (!customer) continue;
    const net = (Number(r.debit) || 0) - (Number(r.credit) || 0);
    let open: number;
    if (r.matching) open = Math.abs(Number(r.residualAmount) || 0) > 0.01 ? Number(r.residualAmount) : 0;
    else open = net;
    open = round2(open);
    if (Math.abs(open) <= 0.01) continue;
    const date = toDay(r.date);
    if (meatKeys && inGroup(r) && date >= SPLIT && (isSalesInvoiceNo(r.number) || isReturnInvoiceNo(r.number)) && !meatKeys.has(invoiceKey(r.number))) continue;
    if (date && (date < from || date > to)) continue;
    if (!date && from) continue; // undated lines only count when no start date is set
    lines.push({ customer, date, number: String(r.number || '').trim(), open });
  }

  lines.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.customer.localeCompare(b.customer) || a.number.localeCompare(b.number));
  const present = new Set(lines.map((l) => l.customer));
  return { from, to, lines, total: round2(lines.reduce((s, l) => s + l.open, 0)), missing: ADCOOP_CUSTOMERS.filter((n) => !present.has(n)) };
}

export const shortDate = (iso: string) => {
  const [y, m, d] = (iso || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : '—';
};
