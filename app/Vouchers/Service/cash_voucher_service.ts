'use server';

// Unified cash vouchers (Cash In = Receipt Voucher RV-xxxx, Cash Out = Payment Voucher PV-xxxx).
// Table: web_CASH_VOUCHERS (RLS on, no public access) — only reachable through these actions.

import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { getDebitSourceFor } from '@/app/api/Supabase/supabase';
import { DEBIT_TABLES } from '@/app/api/Supabase/debitSource';
import { getInvoiceType } from '@/app/CustomersAnalysis/Utils/InvoiceType';
import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/session';
import {
  amountToWords,
  formatVoucherNumber,
  linesTotal,
  parseVoucherNumber,
  round2,
  type CashVoucher,
  type VoucherInput,
  type VoucherLine,
  type VoucherType,
} from '../Utils/voucherTypes';

const TABLE = 'web_CASH_VOUCHERS';
type Action = 'new' | 'saved';

// ─────────────────────────────────────────────────────────────
//  Permissions — same keys as before:
//  Cash In  -> 'cash-receipt'  ('new' to create/edit/delete, 'saved' to view)
//  Cash Out -> 'cash-handover' ('new' to create/edit/delete, 'saved' to view)
// ─────────────────────────────────────────────────────────────
function permsOf(user: SessionUserRecord): Record<string, unknown> | null {
  const raw = String(user.role || '').trim();
  if (!raw || raw === 'Admin') return null; // unrestricted (same default as the old UI)
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Admin Control system id of the voucher type (also its Module Admins id). */
const moduleOf = (type: VoucherType) => (type === 'IN' ? 'cash-receipt' : 'cash-handover');

function can(user: SessionUserRecord, type: VoucherType, action: Action): boolean {
  if (isAdminUser(user, moduleOf(type))) return true;
  const perms = permsOf(user);
  if (!perms) return true;
  const key = moduleOf(type);
  const list = perms[key];
  return Array.isArray(list) && list.includes(action);
}

async function requireUser(): Promise<SessionUserRecord> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  return user;
}

async function requirePermission(type: VoucherType, action: Action): Promise<SessionUserRecord> {
  const user = await requireUser();
  if (!can(user, type, action)) {
    throw new UnauthorizedError(`You don't have permission for ${type === 'IN' ? 'Cash In' : 'Cash Out'} vouchers.`);
  }
  return user;
}

export async function getVoucherPermissions() {
  const user = await requireUser();
  return {
    in: { create: can(user, 'IN', 'new'), view: can(user, 'IN', 'saved') },
    out: { create: can(user, 'OUT', 'new'), view: can(user, 'OUT', 'saved') },
    // only the admin (or a module admin with edit / delete rights) can edit or delete a saved voucher
    admin:
      isAdminUser(user) ||
      (['IN', 'OUT'] as VoucherType[]).some((t) => isAdminUser(user, moduleOf(t), 'edit') || isAdminUser(user, moduleOf(t), 'delete')),
    stats: isAdminUser(user, 'cash-receipt') || !permsOf(user) || (Array.isArray(permsOf(user)?.['cash-receipt']) && (permsOf(user)!['cash-receipt'] as string[]).includes('stats')),
  };
}

// ─────────────────────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────────────────────
function cleanLines(lines: unknown): VoucherLine[] {
  if (!Array.isArray(lines)) return [];
  const out: VoucherLine[] = [];
  const seen = new Set<string>();
  for (const l of lines as any[]) {
    const ref = String(l?.ref || '').trim();
    if (!ref) continue;
    const key = ref.toUpperCase();
    if (seen.has(key)) throw new Error(`Invoice ${ref} is listed more than once`);
    seen.add(key);
    const amount = l?.amount === '' || l?.amount === null || l?.amount === undefined ? null : round2(Number(l.amount));
    out.push({ ref, party: String(l?.party || '').trim() || undefined, amount: Number.isFinite(amount as number) ? amount : null });
  }
  return out;
}

function normalizeRow(row: any): CashVoucher {
  return {
    ...row,
    AMOUNT: Number(row.AMOUNT) || 0,
    LINES: Array.isArray(row.LINES) ? row.LINES : [],
  };
}

async function maxNumber(type: VoucherType): Promise<number> {
  const prefix = type === 'IN' ? 'RV-' : 'PV-';
  const { data, error } = await getSupabaseAdmin().from(TABLE).select('ID').ilike('ID', `${prefix}%`);
  if (error) throw new Error(error.message);
  return (data || []).reduce((max: number, r: any) => Math.max(max, parseVoucherNumber(type, r.ID) || 0), 0);
}

// ─────────────────────────────────────────────────────────────
//  Actions
// ─────────────────────────────────────────────────────────────
export async function getNextVoucherNumber(type: VoucherType): Promise<string> {
  await requirePermission(type, 'new');
  return formatVoucherNumber(type, (await maxNumber(type)) + 1);
}

export async function listVouchers(filters: { type?: VoucherType | 'ALL'; from?: string; to?: string } = {}): Promise<CashVoucher[]> {
  const user = await requireUser();
  const allowed: VoucherType[] = (['IN', 'OUT'] as VoucherType[]).filter((t) => can(user, t, 'saved'));
  const types = filters.type && filters.type !== 'ALL' ? allowed.filter((t) => t === filters.type) : allowed;
  if (types.length === 0) return [];

  // read in pages: the database returns at most 1000 rows per request, which silently cut the older vouchers
  const PAGE = 1000;
  const all: any[] = [];
  for (let start = 0; ; start += PAGE) {
    let query = getSupabaseAdmin().from(TABLE).select('*').in('TYPE', types);
    if (filters.from) query = query.gte('DATE', filters.from);
    if (filters.to) query = query.lte('DATE', filters.to);
    const { data, error } = await query
      .order('DATE', { ascending: false })
      .order('CREATED_AT', { ascending: false })
      .order('ID', { ascending: false })
      .range(start, start + PAGE - 1);
    if (error) throw new Error(error.message);
    all.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return all.map(normalizeRow);
}

export async function saveVoucher(input: VoucherInput): Promise<CashVoucher> {
  const type: VoucherType = input.TYPE === 'OUT' ? 'OUT' : 'IN';
  const user = await requirePermission(type, 'new');
  const db = getSupabaseAdmin();

  const lines = cleanLines(input.LINES);
  const amount = round2(Number(input.AMOUNT));
  if (!input.DATE) throw new Error('Date is required');
  if (!String(input.PARTY || '').trim()) throw new Error(type === 'IN' ? 'Received From is required' : 'Paid To is required');
  if (!(amount > 0)) throw new Error('Amount must be greater than zero');
  const linesSum = linesTotal(lines);
  if (linesSum > 0 && Math.abs(linesSum - amount) > 0.009) {
    throw new Error(`Invoice amounts (${linesSum.toFixed(2)}) don't match the voucher amount (${amount.toFixed(2)})`);
  }

  const record = {
    TYPE: type,
    DATE: input.DATE,
    PARTY: String(input.PARTY).trim(),
    VIA: String(input.VIA || '').trim() || null,
    AMOUNT: amount,
    AMOUNT_IN_WORDS: amountToWords(amount),
    PAYMENT_METHOD: String(input.PAYMENT_METHOD || 'Cash'),
    REFERENCE: String(input.REFERENCE || '').trim() || null,
    DESCRIPTION: String(input.DESCRIPTION || '').trim() || null,
    LINES: lines,
  };

  // Update an existing voucher (type can't change: it would change the number series)
  if (input.ID) {
    const { data: existing, error: findErr } = await db.from(TABLE).select('ID, TYPE').eq('ID', input.ID).maybeSingle();
    if (findErr) throw new Error(findErr.message);
    if (existing) {
      if (!isAdminUser(user, moduleOf(existing.TYPE as VoucherType), 'edit')) throw new UnauthorizedError('Only the admin can edit a saved voucher.');
      if (existing.TYPE !== type) throw new Error('A voucher type cannot be changed after saving');
      const { data, error } = await db
        .from(TABLE)
        .update({ ...record, UPDATED_AT: new Date().toISOString(), UPDATED_BY: user.name })
        .eq('ID', input.ID)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return normalizeRow(data);
    }
  }

  // made from a petty cash: keep its number (column PETTY_CASH_ID, see Plan/petty_cash_links.sql)
  const pettyCashId = /^[A-Za-z0-9-]{1,30}$/.test(String(input.PETTY_CASH_ID || '')) ? String(input.PETTY_CASH_ID) : null;

  // New voucher: take the next number; retry if someone else saved the same number meanwhile
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = formatVoucherNumber(type, (await maxNumber(type)) + 1);
    const { data, error } = await db
      .from(TABLE)
      .insert({ ID: id, ...record, ...(pettyCashId ? { PETTY_CASH_ID: pettyCashId } : {}), CREATED_BY: user.name, CREATED_BY_ID: user.id })
      .select('*')
      .single();
    if (!error) return normalizeRow(data);
    if (error.code !== '23505') throw new Error(error.message); // not a duplicate key
  }
  throw new Error('Could not reserve a voucher number, please try again');
}

export async function deleteVoucher(id: string) {
  const db = getSupabaseAdmin();
  const { data: existing, error } = await db.from(TABLE).select('ID, TYPE').eq('ID', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!existing) return { success: true };
  const user = await requirePermission(existing.TYPE as VoucherType, 'new');
  if (!isAdminUser(user, moduleOf(existing.TYPE as VoucherType), 'delete')) throw new UnauthorizedError('Only the admin can delete a voucher.');
  const { error: delErr } = await db.from(TABLE).delete().eq('ID', id);
  if (delErr) throw new Error(delErr.message);
  return { success: true };
}

/** One voucher by its number (opened from the Petty Cash table). */
export async function getVoucherById(id: string): Promise<CashVoucher> {
  const user = await requireUser();
  const { data, error } = await getSupabaseAdmin().from(TABLE).select('*').eq('ID', String(id || '').trim()).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Voucher not found');
  const v = normalizeRow(data);
  if (!can(user, v.TYPE, 'saved')) throw new UnauthorizedError("You don't have permission for this action.");
  return v;
}

export type InvoiceSuggestion = { number: string; date: string; customer: string; amount: number; open: number };

/** Sales invoices whose number contains what was typed (newest first), from the Customers Analysis debit ledger. */
export async function searchVoucherInvoices(query: string): Promise<InvoiceSuggestion[]> {
  const user = await requireUser();
  if (!can(user, 'IN', 'new') && !can(user, 'OUT', 'new')) throw new UnauthorizedError("You don't have permission for this action.");
  const term = String(query || '').replace(/[%_,()\\]/g, '').trim().slice(0, 40);
  if (term.length < 2) return [];

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from(DEBIT_TABLES[await getDebitSourceFor('debit')])
    .select('NUMBER, DATE, "CUSTOMER ID", DEBIT, CREDIT, "RESIDUAL AMOUNT"')
    .ilike('NUMBER', `%${term}%`)
    .gt('DEBIT', 0)
    .order('DATE', { ascending: false })
    .limit(60);
  if (error) throw new Error(error.message);

  // one suggestion per invoice (an invoice can be on several lines)
  const map = new Map<string, InvoiceSuggestion & { id: string }>();
  for (const r of (data || []) as any[]) {
    const number = String(r.NUMBER || '').trim();
    if (getInvoiceType({ number, debit: Number(r.DEBIT) || 0, credit: Number(r.CREDIT) || 0 }) !== 'Sales') continue;
    const id = String(r['CUSTOMER ID'] || '').trim();
    const key = `${number}|${id}`;
    const inv = map.get(key) || { id, number, date: String(r.DATE || '').slice(0, 10), customer: id, amount: 0, open: 0 };
    inv.amount = round2(inv.amount + (Number(r.DEBIT) || 0));
    inv.open = round2(inv.open + (Number(r['RESIDUAL AMOUNT']) || 0));
    map.set(key, inv);
  }
  const list = Array.from(map.values()).slice(0, 12);
  if (!list.length) return [];

  const { data: customers } = await db.from('bhs_CUSTOMERS').select('"CUSTOMER ID", "CUSTOMER MAIN NAME"').in('CUSTOMER ID', Array.from(new Set(list.map((x) => x.id))));
  const names = new Map((customers || []).map((c: any) => [String(c['CUSTOMER ID']).trim(), String(c['CUSTOMER MAIN NAME'] || '').trim()]));
  return list.map(({ id, ...inv }) => ({ ...inv, customer: names.get(id) || id }));
}

/** Name suggestions for the entry form. */
export async function getVoucherSuggestions() {
  await requireUser();
  const db = getSupabaseAdmin();
  const [vouchers, customers] = await Promise.all([
    db.from(TABLE).select('PARTY, VIA'),
    db.from('bhs_CUSTOMERS').select('"CUSTOMER MAIN NAME"').order('CUSTOMER MAIN NAME'),
  ]);
  const uniq = (arr: (string | null | undefined)[]) =>
    Array.from(new Set(arr.map((s) => String(s || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
  return {
    parties: uniq((vouchers.data || []).map((r: any) => r.PARTY)),
    via: uniq((vouchers.data || []).map((r: any) => r.VIA)),
    customers: uniq((customers.data || []).map((r: any) => r['CUSTOMER MAIN NAME'])),
  };
}
