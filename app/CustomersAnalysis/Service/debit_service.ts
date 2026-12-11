'use server';
import { requireSession, getSessionUser, isAdminUser, UnauthorizedError } from '@/app/Admin/Utils/session';
import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';

import { bhs_supabase, getSheetData } from '@/app/api/Supabase/supabase';
import { InvoiceRow } from '@/types';
import { getManagedReps } from '@/app/Admin/Utils/AreaManagers';
import { applyDebitScope, buildDebitScope, buildRepAllocation, hasFullDebitAccess, type DebitScope } from './debit_scope';

export interface DebitMetadata {
  success: boolean;
  rowCount: number;
  customerCount: number;
  lastUpdated: string | null;
}

export interface DebitTransactionsResult {
  success: boolean;
  total: number;
  data: InvoiceRow[];
  error?: string;
}

export interface DebitCustomersSummaryRow {
  customerId: string;
  customerName: string;
  city: string;
  creditLimit: number;
  totalDebit: number;
  totalCredit: number;
  netDebt: number;
  transactionCount: number;
  lastTransactionDate: string | null;
}

// ─────────────────────────────────────────────────────────────
//  Tab permissions (same rules as the sidebar: role JSON -> debit / debit_tabs)
// ─────────────────────────────────────────────────────────────
async function requireDebitTab(...tabIds: string[]) {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (isAdminUser(user, 'debit')) return user;
  try {
    const perms = JSON.parse(String(user.role || '').trim() || '{}');
    const allowed = perms?.debit || perms?.debit_tabs;
    if (Array.isArray(allowed) && !tabIds.some((id) => allowed.includes(id))) {
      throw new UnauthorizedError("You don't have permission for this action.");
    }
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err;
    // unparsable role -> full access (same as the UI)
  }
  return user;
}

const db = () => getSupabaseAdmin();

/** null = full access; otherwise the rules that give the user's share of the ledger. */
async function getDebitScope(): Promise<DebitScope | null> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (hasFullDebitAccess(user)) return null;
  return buildDebitScope(user);
}

/** Customer Terms: save payment term / credit limit / status (+ same payment term for the customer's main name and tag). */
export async function updateCustomerTerms(input: {
  customerId: string;
  paymentTerm: number;
  creditLimit: number;
  accountStatus: string;
}): Promise<{ success: true } | { success: false; error: string }> {
  try {
    await requireDebitTab('credit-limit');
    const customerId = String(input.customerId || '').trim();
    if (!customerId) return { success: false, error: 'Customer ID is missing' };

    const paymentTerm = Number(input.paymentTerm);
    const creditLimit = Number(input.creditLimit);
    if (!Number.isFinite(paymentTerm) || paymentTerm < 0) return { success: false, error: 'Invalid payment term' };
    if (!Number.isFinite(creditLimit) || creditLimit < 0) return { success: false, error: 'Invalid credit limit' };
    const accountStatus = input.accountStatus === 'ON_HOLD' ? 'ON_HOLD' : 'ACTIVE';

    const { data: cust, error: fetchErr } = await db()
      .from('bhs_CUSTOMERS')
      .select('"CUSTOMER MAIN NAME", "CUSTOMER TAG"')
      .eq('CUSTOMER ID', customerId)
      .limit(1)
      .maybeSingle();
    if (fetchErr) throw fetchErr;
    if (!cust) return { success: false, error: 'Customer not found' };

    const { data: updated, error: updErr } = await db()
      .from('bhs_CUSTOMERS')
      .update({ 'PAYMENT TERM': paymentTerm, 'CREDIT LIMIT': creditLimit, 'ACCOUNT STATUS': accountStatus })
      .eq('CUSTOMER ID', customerId)
      .select('"CUSTOMER ID"');
    if (updErr) throw updErr;
    if (!updated || updated.length === 0) return { success: false, error: 'Nothing was saved (no permission on the customers table?)' };

    const mainName = String(cust['CUSTOMER MAIN NAME'] || '').trim();
    if (mainName) {
      const { error } = await db().from('bhs_CUSTOMERS').update({ 'PAYMENT TERM': paymentTerm }).eq('CUSTOMER MAIN NAME', mainName);
      if (error) throw error;
    }
    const tag = String(cust['CUSTOMER TAG'] || '').trim();
    if (tag) {
      const { error } = await db().from('bhs_CUSTOMERS').update({ 'PAYMENT TERM': paymentTerm }).eq('CUSTOMER TAG', tag);
      if (error) throw error;
    }
    return { success: true };
  } catch (error: unknown) {
    console.error('Error in updateCustomerTerms:', error);
    return { success: false, error: error instanceof Error ? error.message : (error as any)?.message || 'Failed to update customer terms' };
  }
}

function mapDebitRpcRow(row: Record<string, unknown>): InvoiceRow {
  return {
    id: row.id as string | number,
    date: (row.date as string) || '',
    dueDate: (row.dueDate as string) || '',
    number: (row.number as string) || '',
    customerId: (row.customerId as string) || '',
    customerName: (row.customerName as string) || '',
    city: (row.city as string) || '',
    salesRep: (row.salesRep as string) || (row.city as string) || '',
    debit: Number(row.debit) || 0,
    credit: Number(row.credit) || 0,
    residualAmount: Number(row.residualAmount) || 0,
    matching: (row.matching as string) || '',
    creditLimit: Number(row.creditLimit) || 0,
    customerTag: String(row.customerTag || '').trim(),
    customerClass: String(row.customerClass || '').trim(),
  };
}

export async function getDebitData() {
  const scope = await getDebitScope();
  try {
    const all = await getSheetData();
    const data = scope ? applyDebitScope(all as InvoiceRow[], scope) : all;
    return { data };
  } catch (error) {
    console.error('Service Error getDebitData:', error);
    throw new Error(error instanceof Error ? error.message : 'Failed to fetch debit data');
  }
}

/**
 * Payments Analysis PDF: how each payment / refund row is split between sales reps
 * (row id → [{ rep, share }]). Users without full access see only their own share,
 * so their report puts everything under their own name (mode 'self').
 */
export async function getPaymentRepAllocation(): Promise<
  | { mode: 'full'; allocation: Record<string, { rep: string; share: number }[]> }
  | { mode: 'self'; rep: string }
> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!hasFullDebitAccess(user)) {
    const managed = await getManagedReps(String(user.id));
    if (!managed.ids.length) return { mode: 'self', rep: user.name };
    // area manager: his own share + his salespersons' shares, split per salesperson
    const scope = await buildDebitScope(user);
    const mine = applyDebitScope((await getSheetData()) as InvoiceRow[], scope);
    const team = new Set<string>([String(user.name || '').trim().toUpperCase(), ...managed.keys]);
    const everyone = await buildRepAllocation(mine);
    const allocation: Record<string, { rep: string; share: number }[]> = {};
    for (const [rowId, list] of Object.entries(everyone)) {
      const inTeam = list.filter((x) => team.has(String(x.rep).trim().toUpperCase()));
      const total = inTeam.reduce((s, x) => s + x.share, 0);
      allocation[rowId] = total > 0 ? inTeam.map((x) => ({ rep: x.rep, share: x.share / total })) : [{ rep: user.name, share: 1 }];
    }
    return { mode: 'full', allocation };
  }
  const rows = (await getSheetData()) as InvoiceRow[];
  return { mode: 'full', allocation: await buildRepAllocation(rows) };
}

export async function getDebitMetadata(): Promise<DebitMetadata> {
  await requireSession();
  try {
    const { data, error } = await bhs_supabase.rpc('get_debit_metadata');
    if (!error && data?.success) {
      return {
        success: true,
        rowCount: Number(data.rowCount) || 0,
        customerCount: Number(data.customerCount) || 0,
        lastUpdated: data.lastUpdated ? String(data.lastUpdated) : null,
      };
    }
    console.warn('RPC get_debit_metadata failed, falling back:', error?.message);
  } catch (err) {
    console.warn('RPC get_debit_metadata error:', err);
  }

  const { data: rows, error: fetchError } = await bhs_supabase
    .from('mix_DEBIT')
    .select('DATE, "CUSTOMER ID"')
    .order('DATE', { ascending: false })
    .limit(1);

  if (fetchError) throw fetchError;

  const { count } = await bhs_supabase
    .from('mix_DEBIT')
    .select('*', { count: 'exact', head: true });

  return {
    success: true,
    rowCount: count || 0,
    customerCount: 0,
    lastUpdated: rows?.[0]?.DATE ? String(rows[0].DATE) : null,
  };
}

export async function getDebitTransactionsPaginated(options?: {
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
}) {
  const scope = await getDebitScope();
  try {
    if (scope) throw new Error('scoped user: use filtered data');
    const { data, error } = await bhs_supabase.rpc('get_debit_transactions', {
      p_search: options?.search?.trim() || null,
      p_date_from: options?.dateFrom || null,
      p_date_to: options?.dateTo || null,
      p_limit: options?.limit ?? 50,
      p_offset: options?.offset ?? 0,
    });

    if (!error && data?.success) {
      const rows = Array.isArray(data.data) ? data.data.map(mapDebitRpcRow) : [];
      return {
        success: true,
        total: Number(data.total) || 0,
        data: rows,
      } satisfies DebitTransactionsResult;
    }

    console.warn('RPC get_debit_transactions failed, falling back to full fetch:', error?.message);
  } catch (err) {
    console.warn('RPC get_debit_transactions error:', err);
  }

  const { data: allData } = await getDebitData();
  let rows = allData || [];

  if (options?.dateFrom) {
    const from = new Date(`${options.dateFrom}T00:00:00`);
    rows = rows.filter((r) => {
      const d = r.date ? new Date(r.date) : null;
      return d && !Number.isNaN(d.getTime()) && d >= from;
    });
  }
  if (options?.dateTo) {
    const to = new Date(`${options.dateTo}T23:59:59`);
    rows = rows.filter((r) => {
      const d = r.date ? new Date(r.date) : null;
      return d && !Number.isNaN(d.getTime()) && d <= to;
    });
  }
  if (options?.search?.trim()) {
    const q = options.search.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        r.customerName?.toLowerCase().includes(q) ||
        r.number?.toLowerCase().includes(q) ||
        r.matching?.toLowerCase().includes(q),
    );
  }

  const total = rows.length;
  const offset = options?.offset ?? 0;
  const limit = options?.limit ?? 50;
  return {
    success: true,
    total,
    data: rows.slice(offset, offset + limit),
  };
}

export async function getDebitCustomersSummary(): Promise<{
  success: boolean;
  data: DebitCustomersSummaryRow[];
}> {
  const scope = await getDebitScope();
  try {
    const { data, error } = await bhs_supabase.rpc('get_debit_customers_aggregated');
    if (!error && Array.isArray(data)) {
      const visible = scope
        ? data.filter((row: Record<string, unknown>) => scope.ownShare({ customerId: String(row.customerId || ''), date: '', number: '', debit: 0 } as InvoiceRow) > 0)
        : data;
      return {
        success: true,
        data: visible.map((row: Record<string, unknown>) => ({
          customerId: String(row.customerId || ''),
          customerName: String(row.customerName || ''),
          city: String(row.city || ''),
          creditLimit: Number(row.creditLimit) || 0,
          totalDebit: Number(row.totalDebit) || 0,
          totalCredit: Number(row.totalCredit) || 0,
          netDebt: Number(row.netDebt) || 0,
          transactionCount: Number(row.transactionCount) || 0,
          lastTransactionDate: row.lastTransactionDate ? String(row.lastTransactionDate) : null,
        })),
      };
    }
    console.warn('RPC get_debit_customers_aggregated failed:', error?.message);
  } catch (err) {
    console.warn('RPC get_debit_customers_aggregated error:', err);
  }
  return { success: false, data: [] };
}

export async function getDebitPaymentsSummary(options?: { dateFrom?: string; dateTo?: string }) {
  const scope = await getDebitScope();
  if (scope) return { success: false, totalPayments: 0, totalAmount: 0, data: [] };
  try {
    const { data, error } = await bhs_supabase.rpc('get_debit_payments_summary', {
      p_date_from: options?.dateFrom || null,
      p_date_to: options?.dateTo || null,
    });
    if (!error && data?.success) {
      return data;
    }
    console.warn('RPC get_debit_payments_summary failed:', error?.message);
  } catch (err) {
    console.warn('RPC get_debit_payments_summary error:', err);
  }
  return { success: false, totalPayments: 0, totalAmount: 0, data: [] };
}
