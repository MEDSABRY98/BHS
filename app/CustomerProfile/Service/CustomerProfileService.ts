'use server';

// ═══════════════════════════════════════════════════════════
//  Customer Profile — server side
//  One customer (main name): all his sales lines + all his ledger rows, shaped like
//  Salesperson Analysis data, so the same Sales / Debit / Collections / Quality tabs show it.
//  Who sees what: users with full data access → every customer;
//  everybody else → only the customers of his own salesperson (and his team's), with his share of the ledger.
// ═══════════════════════════════════════════════════════════

import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/session';
import { getManagedReps } from '@/app/Admin/Utils/AreaManagers';
import { getSheetData } from '@/app/api/Supabase/supabase';
import { getSalesDataServer } from '@/app/SalesAnalysis/Cache/SalesCache';
import { applyDebitScope, buildDebitScope, hasFullDebitAccess } from '@/app/CustomersAnalysis/Service/debit_scope';
import { getInvoiceType } from '@/app/CustomersAnalysis/Utils/InvoiceType';
import { loadCustomers, loadUsers } from '@/app/SalespersonAnalysis/Service/DailyReportData';
import type { LedgerRow, Period, SalesCustomerInfo, SalesLine, SalesProductInfo, SalespersonData, SalespersonOption } from '@/app/SalespersonAnalysis/Utils/Types';
import type { InvoiceRow } from '@/types';
import { loadPaymentMonthMap } from '@/app/CustomersAnalysis/Service/payment_months_store';
import { paymentKey } from '@/app/CustomersAnalysis/Utils/PaymentMonths';

const MODULE_ID = 'customer-profile';
const norm = (v: unknown) => String(v ?? '').trim().toUpperCase();
const dayOf = (v: unknown) => String(v ?? '').split('T')[0].trim();
const pad = (n: number) => String(n).padStart(2, '0');
/** a picker id that means 'all the customers of this tag' */
const TAG_PREFIX = 'tag::';
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function shiftYear(iso: string, years: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(y + years, m, 0).getDate();
  return `${y + years}-${pad(m)}-${pad(Math.min(d, last))}`;
}

async function requireUser(): Promise<SessionUserRecord> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!hasModuleAccess(user)) throw new UnauthorizedError("You don't have access to Customer Profile.");
  return user;
}

function hasModuleAccess(user: SessionUserRecord): boolean {
  if (isAdminUser(user, MODULE_ID)) return true;
  try {
    const roleStr = String(user.role || '').trim();
    if (!roleStr || roleStr === 'Admin') return true;
    const perms = JSON.parse(roleStr);
    if (Array.isArray(perms.systems)) return perms.systems.includes(MODULE_ID);
  } catch {
    // no permissions JSON: open (same default as the other modules)
  }
  return true;
}

function canSeeCosts(user: SessionUserRecord): boolean {
  if (isAdminUser(user, MODULE_ID)) return true;
  try {
    const roleStr = String(user.role || '').trim();
    if (!roleStr || roleStr === 'Admin') return true;
    const perms = JSON.parse(roleStr);
    if (perms['sales-actions'] !== undefined) {
      return Array.isArray(perms['sales-actions']) && perms['sales-actions'].includes('view-costs');
    }
  } catch {
    // default: visible
  }
  return true;
}

/** the sales reps (ids) this user may see; null = everybody */
async function allowedReps(user: SessionUserRecord, idByKey: Map<string, string>): Promise<Set<string> | null> {
  if (hasFullDebitAccess(user, MODULE_ID)) return null;
  const resolve = (v: string) => idByKey.get(norm(v)) || norm(v);
  const managed = await getManagedReps(String(user.id));
  return new Set([resolve(user.id), resolve(user.name), ...managed.ids.map(resolve)]);
}

/** Customers (main names) the user can pick. */
export async function ListCustomerProfiles(): Promise<SalespersonOption[]> {
  const user = await requireUser();
  const [{ idByKey }, customers] = await Promise.all([loadUsers(), loadCustomers()]);
  const allowed = await allowedReps(user, idByKey);
  const names = new Map<string, string>();
  customers.forEach((c) => {
    if (allowed && !allowed.has(idByKey.get(c.rep) || c.rep)) return;
    const key = norm(c.mainName);
    if (key && !names.has(key)) names.set(key, c.mainName);
  });
  const tags = new Map<string, string>();
  customers.forEach((c) => {
    if (allowed && !allowed.has(idByKey.get(c.rep) || c.rep)) return;
    const t = String(c.tag || '').trim();
    if (t && !tags.has(norm(t))) tags.set(norm(t), t);
  });
  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  return [
    ...Array.from(tags.values()).sort(byName).map((t) => ({ id: TAG_PREFIX + t, name: t })),
    ...Array.from(names.values()).sort(byName).map((n) => ({ id: n, name: n })),
  ];
}

/** Everything the tabs need for one customer and one period. */
export async function GetCustomerProfileData(input: { customer: string; period: Period }): Promise<SalespersonData> {
  const user = await requireUser();
  const { start, end } = input.period || ({} as Period);
  if (!ISO_DAY.test(String(start)) || !ISO_DAY.test(String(end)) || start > end) throw new Error('Invalid period');
  const pick = String(input.customer || '').trim();
  const tagPick = pick.startsWith(TAG_PREFIX) ? norm(pick.slice(TAG_PREFIX.length)) : '';
  if (!pick || pick === TAG_PREFIX) throw new Error('Pick a customer');

  const [{ idByKey }, customers, salesAll, sheet] = await Promise.all([
    loadUsers(),
    loadCustomers(),
    getSalesDataServer() as Promise<any[]>,
    getSheetData(MODULE_ID) as Promise<InvoiceRow[]>,
  ]);
  const allowed = await allowedReps(user, idByKey);
  const isAllowedSub = (rep: string) => !allowed || allowed.has(idByKey.get(rep) || rep);
  // the main names to show: one customer, or every customer that carries the picked tag
  const targets = new Set<string>();
  if (tagPick) {
    [...customers.values()].forEach((c) => {
      if (norm(c.tag) === tagPick && isAllowedSub(c.rep)) targets.add(norm(c.mainName));
    });
  } else {
    targets.add(norm(pick));
  }
  const mine = [...customers.values()].filter((c) => targets.has(norm(c.mainName)));
  if (!mine.length) throw new Error(tagPick ? 'Tag not found' : 'Customer not found');
  if (!tagPick && allowed && !mine.some((c) => isAllowedSub(c.rep))) {
    throw new UnauthorizedError("You can't see this customer.");
  }
  const customerName = tagPick ? `Tag: ${pick.slice(TAG_PREFIX.length)}` : mine[0].mainName;

  const windowStart = shiftYear(start, -1);
  const showCosts = canSeeCosts(user);

  // ── sales lines of all his sub customers ──
  const sales: SalesLine[] = [];
  const customerInfo: Record<string, SalesCustomerInfo> = {};
  const productInfo: Record<string, SalesProductInfo> = {};
  for (const s of salesAll) {
    const cust = customers.get(norm(s.customerId));
    if (!cust || !targets.has(norm(cust.mainName)) || !isAllowedSub(cust.rep)) continue;
    const date = dayOf(s.invoiceDate);
    if (!date) continue;
    const info =
      customerInfo[cust.id] ||
      (customerInfo[cust.id] = { id: cust.id, name: cust.subName, mainName: cust.mainName, city: cust.city, firstPurchase: date, lastPurchase: date });
    const amount = Number(s.amount) || 0;
    if (amount > 0) {
      if (date < info.firstPurchase) info.firstPurchase = date;
      if (date > info.lastPurchase) info.lastPurchase = date;
    }
    if (date < windowStart || date > end) continue;
    const productId = String(s.productId ?? '').trim();
    if (productId && !productInfo[productId]) {
      productInfo[productId] = {
        id: productId,
        barcode: String(s.barcode || '').trim(),
        name: String(s.product || productId).trim(),
        category: String(s.productTag || 'Uncategorized').trim() || 'Uncategorized',
      };
    }
    sales.push({
      date,
      invoice: String(s.invoiceNumber ?? '').trim(),
      customerId: cust.id,
      productId,
      amount,
      qty: Number(s.qty) || 0,
      cost: showCosts ? Number(s.productCost) || 0 : 0,
    });
  }

  // ── his ledger (all of it for full access, otherwise the user's share) ──
  const scoped = allowed ? applyDebitScope(sheet, await buildDebitScope(user)) : sheet;
  const rows = scoped.filter((r) => targets.has(norm(r.customerName)));

  const lastPaymentByCustomer: Record<string, string> = {};
  const tagsOf = new Map<string, Set<string>>(); // main name → tags
  const addTag = (who: string, t: string) => {
    if (!who || !t) return;
    if (!tagsOf.has(who)) tagsOf.set(who, new Set());
    tagsOf.get(who)!.add(t);
  };
  const groupNet = new Map<string, number>();
  const groupLastDate = new Map<string, string>();
  for (const r of rows) {
    const key = String(r.matching || '').trim();
    if (key) {
      groupNet.set(key, (groupNet.get(key) || 0) + (Number(r.debit) || 0) - (Number(r.credit) || 0));
      const d = dayOf(r.date);
      if (d > (groupLastDate.get(key) || '')) groupLastDate.set(key, d);
    }
    const tag = customers.get(norm(r.customerId))?.tag || '';
    addTag(String(r.customerName || ''), tag);
    if (getInvoiceType(r) === 'Payment') {
      const d = dayOf(r.date);
      const who = String(r.customerName || '');
      if (d && who && d > (lastPaymentByCustomer[who] || '')) lastPaymentByCustomer[who] = d;
    }
  }
  mine.forEach((c) => addTag(c.mainName, c.tag || ''));

  const paymentMonths = await loadPaymentMonthMap();
  const ledger: LedgerRow[] = [];
  for (const r of rows) {
    const key = String(r.matching || '').trim();
    const closedOldGroup = key && Math.abs(groupNet.get(key) || 0) < 0.01 && (groupLastDate.get(key) || '') < windowStart;
    if (closedOldGroup) continue;
    const picked = paymentMonths.get(paymentKey(r.number, r.customerId, r.date));
    ledger.push({
      id: String(r.id),
      date: dayOf(r.date),
      dueDate: dayOf(r.dueDate),
      paymentDate: dayOf(r.paymentDate) || undefined,
      paidMonths: picked?.months,
      paidOn: picked?.paymentDate,
      number: r.number || '',
      customerId: r.customerId || '',
      customerName: r.customerName || '',
      city: r.city || '',
      debit: Number(r.debit) || 0,
      credit: Number(r.credit) || 0,
      matching: key,
      residualAmount: Number(r.residualAmount) || 0,
      paymentTerm: r.paymentTerm,
      isCustomerVendor: r.isCustomerVendor,
    });
  }

  return {
    salesperson: { id: customerName, name: customerName },
    period: { start, end },
    windowStart,
    showCosts,
    sales,
    customers: customerInfo,
    products: productInfo,
    ledger,
    lastPaymentByCustomer,
    tagsByCustomer: Object.fromEntries([...tagsOf].map(([who, set]) => [who, [...set].sort()])),
    customerMeta: Object.fromEntries(mine.map((c) => [norm(c.id), { tag: c.tag || '', cls: c.cls || '' }])),
  };
}
