'use server';

// Invoices Tracking: the sales invoices of a date range (from - to), read from the Sales module (web_Sales_DB),
// without the invoices of the cash sales rep. Admin / Module Admin of Invoices Tracking,
// or a user given "Pull Invoices from Sales" in Admin → permissions → Invoices Tracking → Actions.

import { getSessionUser, isAdminUser, UnauthorizedError } from '@/app/Admin/Utils/session';
import { bhs_supabas } from '@/app/api/Supabase/supabase';
import { getGlobalMappings } from '@/app/SalesAnalysis/Cache/SalesMappingCache';
import { isSalesInvoiceNo } from '@/app/SalesAnalysis/Utils/InvoiceNumber';
import { hasPullSalesPermission } from '../Utils/PullPermission';

export interface PulledInvoice {
  invoiceNumber: string;
  date: string; // yyyy-mm-dd
  customerId: string;
  amount: number;
  salesRep: string;
}

export interface PullResult {
  invoices: PulledInvoice[]; // without the cash rep
  cashSkipped: number; // invoices left out because of the cash rep
  returnsSkipped: number; // return invoices (RSAL / RINV) are not pulled
}

const CASH_REP = 'cash rep';
const compact = (v: unknown) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const key = (n: unknown) => String(n ?? '').trim().split(/\s+/)[0].toUpperCase();
const round2 = (n: number) => Math.round(n * 100) / 100;

const MAX_DAYS = 62;

export async function pullSalesInvoices(fromDay: string, toDay: string): Promise<PullResult> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!isAdminUser(user, 'lpo-management') && !hasPullSalesPermission(user.role)) {
    throw new UnauthorizedError("You don't have permission to pull invoices from Sales.");
  }
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(fromDay) || !re.test(toDay)) throw new Error('Invalid date');
  if (fromDay > toDay) throw new Error('"From" date is after "To" date');
  if ((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86400000 >= MAX_DAYS) throw new Error(`Choose a range of up to ${MAX_DAYS} days`);

  const size = 1000;
  const rows: any[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await bhs_supabas
      .from('web_Sales_DB')
      .select('"INVOICE NUMBER", "INVOICE DATE", "CUSTOMER ID", AMOUNT')
      .gte('INVOICE DATE', fromDay)
      .lt('INVOICE DATE', nextDay(toDay))
      .order('ID', { ascending: true })
      .range(from, from + size - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < size) break;
  }

  const mappings = await getGlobalMappings();
  const byInvoice = new Map<string, PulledInvoice>();
  let returnsSkipped = 0;
  const returnKeys = new Set<string>();

  for (const r of rows) {
    const k = key(r['INVOICE NUMBER']);
    if (!k) continue;
    if (!isSalesInvoiceNo(k)) {
      if (!returnKeys.has(k)) { returnKeys.add(k); returnsSkipped++; }
      continue;
    }
    const customerId = String(r['CUSTOMER ID'] ?? '').trim();
    const rep = String(mappings.get(customerId.toUpperCase())?.salesRep || '');
    const cur = byInvoice.get(k) || { invoiceNumber: k, date: String(r['INVOICE DATE'] ?? '').slice(0, 10) || fromDay, customerId, amount: 0, salesRep: rep };
    cur.amount += Number(r.AMOUNT) || 0;
    byInvoice.set(k, cur);
  }

  const invoices: PulledInvoice[] = [];
  let cashSkipped = 0;
  for (const inv of byInvoice.values()) {
    if (compact(inv.salesRep) === CASH_REP) { cashSkipped++; continue; }
    invoices.push({ ...inv, amount: round2(inv.amount) });
  }
  invoices.sort((a, b) => a.invoiceNumber.localeCompare(b.invoiceNumber));
  return { invoices, cashSkipped, returnsSkipped };
}

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
