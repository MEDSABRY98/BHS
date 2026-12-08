// Mair Group debit reports — data + calculation (no UI).
//   Al Ain report : open items dated up to 31/08/2026  +  the meat invoices (any date)
//   Dubai report  : open items dated from 01/09/2026   −  the meat invoices
// Meat invoice = a SAL/INV/RSAL/RINV ledger line of the group dated from 01/09/2026 whose number (up to the first space)
// is not in the Sales DB (only our own invoices are uploaded there; the meat invoices are not).
// Open amount of a line follows the Customers Analysis rule (residual of matched lines, debit − credit of unmatched ones).

import type { InvoiceRow } from '@/types';
import { isReturnInvoiceNo, isSalesInvoiceNo } from '@/app/SalesAnalysis/Utils/InvoiceNumber';

export type MairVariant = 'al-ain' | 'dxb';
export type AgingBasis = 'invoice' | 'term';

export const CUSTOMER_NAME = 'MAIR GROUP - P.J.S.C'; // the customer whose lines hold the meat invoices
export const CUTOFF = '2026-08-31'; // Al Ain: up to this day
export const SPLIT = '2026-09-01'; // Dubai: from this day

export const VARIANTS: Record<MairVariant, { id: string; title: string; short: string; scope: string }> = {
  'al-ain': {
    id: 'mair-al-ain-debit',
    title: 'Al Marai Al Ain · Debit up to 31/08/2026',
    short: 'AL AIN',
    scope: 'Open items dated up to 31/08/2026, plus the meat invoices',
  },
  dxb: {
    id: 'mair-dxb-debit',
    title: 'Al Marai Dubai · Debit from 01/09/2026',
    short: 'DUBAI',
    scope: 'Open items dated from 01/09/2026, without the meat invoices',
  },
};

export const BUCKETS: Record<AgingBasis, string[]> = {
  invoice: ['0-30', '31-60', '61-90', '91-120', 'Over 120'],
  term: ['Not due', '1-30', '31-60', '61-90', '91-120', 'Over 120'],
};
export const BASIS_LABEL: Record<AgingBasis, string> = { invoice: 'Invoice age (days since invoice date)', term: 'Payment term (days past due date)' };

export interface OpenLine {
  customerKey: string;
  customerName: string;
  city: string;
  tag: string;
  term: number;
  date: string; // yyyy-mm-dd ('' = unknown)
  dueDate: string;
  number: string;
  open: number;
  meat: boolean;
}

export interface CustomerRow {
  key: string;
  name: string;
  city: string;
  tag: string;
  term: number;
  items: number;
  balance: number;
  overdue: number;
  buckets: number[];
  meat: number;
}

export interface MairReport {
  variant: MairVariant;
  basis: AgingBasis;
  asOf: string;
  customers: CustomerRow[];
  bucketLabels: string[];
  bucketTotals: number[];
  total: number;
  overdue: number;
  items: number;
  avgAgeDays: number; // weighted by the open amount of the invoices
  meatLines: OpenLine[]; // meat invoices (all of them, wherever they are shown)
  meatTotal: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const norm = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Invoice number up to the first space, upper case (the key used to compare with the Sales DB). */
export const invoiceKey = (n: unknown) => String(n ?? '').trim().split(/\s+/)[0].toUpperCase();

export function toDay(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const dayNum = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
};
const daysBetween = (fromIso: string, toIso: string) => (fromIso && toIso ? dayNum(toIso) - dayNum(fromIso) : 0);

/** Is this ledger row of the customer "Mair Group"? (by name, ignoring case/spaces/punctuation). Only its lines can be meat invoices. */
const compact = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '');
export function inGroup(r: InvoiceRow): boolean {
  return compact(r.customerName) === compact(CUSTOMER_NAME);
}

/** Every open line of the group, with the meat flag. */
export function buildOpenLines(rows: InvoiceRow[], salesKeys: Set<string>): OpenLine[] {
  const out: OpenLine[] = [];
  for (const r of rows) {
    const net = (Number(r.debit) || 0) - (Number(r.credit) || 0);
    let open: number;
    if (r.matching) open = Math.abs(Number(r.residualAmount) || 0) > 0.01 ? Number(r.residualAmount) : 0;
    else open = net;
    open = round2(open);
    if (Math.abs(open) <= 0.01) continue;

    const date = toDay(r.date);
    const doc = isSalesInvoiceNo(r.number) || isReturnInvoiceNo(r.number);
    const meat = inGroup(r) && doc && !!date && date >= SPLIT && !salesKeys.has(invoiceKey(r.number));
    out.push({
      customerKey: String(r.customerId || r.customerName || '').trim(),
      customerName: String(r.customerName || r.customerId || '').trim(),
      city: String(r.city || '').trim(),
      tag: String(r.customerTag || '').trim(),
      term: Number(r.paymentTerm) || 0,
      date,
      dueDate: toDay(r.dueDate),
      number: String(r.number || '').trim(),
      open,
      meat,
    });
  }
  return out;
}

const inVariant = (l: OpenLine, v: MairVariant) => (v === 'al-ain' ? !l.date || l.date <= CUTOFF || l.meat : !!l.date && l.date >= SPLIT && !l.meat);

// Same rule as the Overdue tab of the customer details (Customers Analysis): due date, otherwise the invoice date.
function dueOf(l: OpenLine): string {
  return l.dueDate || l.date || '';
}

function bucketOf(basis: AgingBasis, l: OpenLine, asOf: string): number {
  if (basis === 'invoice') {
    const d = daysBetween(l.date, asOf);
    return d <= 30 ? 0 : d <= 60 ? 1 : d <= 90 ? 2 : d <= 120 ? 3 : 4;
  }
  const d = daysBetween(dueOf(l), asOf);
  return d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : d <= 90 ? 3 : d <= 120 ? 4 : 5;
}

export function buildMairReport(lines: OpenLine[], variant: MairVariant, basis: AgingBasis, asOf: string): MairReport {
  const labels = BUCKETS[basis];
  const selected = lines.filter((l) => inVariant(l, variant));
  const map = new Map<string, CustomerRow>();
  let ageNum = 0;
  let ageDen = 0;

  for (const l of selected) {
    const k = l.customerKey || l.customerName;
    const c = map.get(k) || { key: k, name: l.customerName, city: l.city, tag: l.tag, term: l.term, items: 0, balance: 0, overdue: 0, buckets: labels.map(() => 0), meat: 0 };
    c.items++;
    c.balance = round2(c.balance + l.open);
    const bi = bucketOf(basis, l, asOf);
    c.buckets[bi] = round2(c.buckets[bi] + l.open);
    const due = dueOf(l);
    if (due && daysBetween(due, asOf) > 0) c.overdue = round2(c.overdue + l.open);
    if (l.meat) c.meat = round2(c.meat + l.open);
    if (l.open > 0 && l.date) {
      ageNum += l.open * Math.max(0, daysBetween(l.date, asOf));
      ageDen += l.open;
    }
    map.set(k, c);
  }

  const customers = Array.from(map.values())
    .filter((c) => Math.abs(c.balance) > 0.01)
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const bucketTotals = labels.map((_, i) => round2(customers.reduce((s, c) => s + c.buckets[i], 0)));
  const meatLines = lines.filter((l) => l.meat).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));

  return {
    variant,
    basis,
    asOf,
    customers,
    bucketLabels: labels,
    bucketTotals,
    total: round2(customers.reduce((s, c) => s + c.balance, 0)),
    overdue: round2(customers.reduce((s, c) => s + c.overdue, 0)),
    items: customers.reduce((s, c) => s + c.items, 0),
    avgAgeDays: ageDen > 0 ? Math.round(ageNum / ageDen) : 0,
    meatLines,
    meatTotal: round2(meatLines.reduce((s, l) => s + l.open, 0)),
  };
}
