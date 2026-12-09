// Adcoop open debit: the open invoices of three customers up to a chosen date, grouped by customer, oldest invoice first.
// Open amount of a line follows the Customers Analysis rule (residual of matched lines, debit − credit of unmatched ones).

import type { InvoiceRow } from '@/types';
import { toDay } from '../MairDebit/MairDebitData';

export const ADCOOP_CUSTOMERS = ['MAIR GROUP - P.J.S.C', 'Earth Super Market LLC', 'Coops Super Market Sole Proprietorship LLC'];

export interface AdcoopLine {
  customer: string;
  date: string; // yyyy-mm-dd ('' = unknown)
  number: string;
  open: number;
}

export interface AdcoopReport {
  upTo: string;
  lines: AdcoopLine[]; // every customer together, oldest invoice first
  total: number;
  missing: string[]; // customers with no open line in the period
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const compact = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9؀-ۿ]/g, '');

export function buildAdcoopReport(rows: InvoiceRow[], upTo: string): AdcoopReport {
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
    if (date && date > upTo) continue;
    lines.push({ customer, date, number: String(r.number || '').trim(), open });
  }

  lines.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.customer.localeCompare(b.customer) || a.number.localeCompare(b.number));
  const present = new Set(lines.map((l) => l.customer));
  return { upTo, lines, total: round2(lines.reduce((s, l) => s + l.open, 0)), missing: ADCOOP_CUSTOMERS.filter((n) => !present.has(n)) };
}

export const shortDate = (iso: string) => {
  const [y, m, d] = (iso || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : '—';
};
