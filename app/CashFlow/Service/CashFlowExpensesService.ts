'use server';

// Cash Flow → Other Expenses: month cards, each with accounts + amounts.
// Tables: web_CASHFLOW_EXPENSE_MONTHS, web_CASHFLOW_EXPENSE_ITEMS (Plan/cash_flow_expenses.sql, RLS on, server only).
// Permissions (Admin Control → Cash Flow): tab 'expenses' to see it, action 'edit' to change it.

import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/session';
import type { ExpenseMonth, ExpensesData } from '../Utils/ExpensesTypes';

const SYSTEM_ID = 'expected-cash';
const TAB = 'expenses';
const MONTHS = 'web_CASHFLOW_EXPENSE_MONTHS';
const ITEMS = 'web_CASHFLOW_EXPENSE_ITEMS';

function access(user: SessionUserRecord): { canView: boolean; canEdit: boolean } {
  if (isAdminUser(user, SYSTEM_ID)) return { canView: true, canEdit: isAdminUser(user, SYSTEM_ID, 'edit') };
  const raw = String(user.role || '').trim();
  let perms: Record<string, unknown> = {};
  if (raw) {
    try {
      perms = JSON.parse(raw);
    } catch {
      perms = {};
    }
  }
  if (Array.isArray(perms.systems) && !perms.systems.includes(SYSTEM_ID)) return { canView: false, canEdit: false };
  const list = perms[SYSTEM_ID];
  const canView = Array.isArray(list) ? list.includes(TAB) : true;
  const actions = perms[`${SYSTEM_ID}-actions`];
  return { canView, canEdit: canView && Array.isArray(actions) && actions.includes('edit') };
}

async function requireUser(needEdit: boolean): Promise<SessionUserRecord> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  const a = access(user);
  if (!a.canView || (needEdit && !a.canEdit)) throw new UnauthorizedError("You don't have permission for this action.");
  return user;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function cleanAccount(v: unknown): string {
  const a = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (!a) throw new Error('Please enter the account name');
  if (a.length > 200) throw new Error('The account name is too long');
  return a;
}

function cleanAmount(v: unknown): number {
  const n = round2(Number(v));
  if (!Number.isFinite(n) || n <= 0) throw new Error('Please enter an amount greater than zero');
  if (n > 1e12) throw new Error('The amount is too large');
  return n;
}

async function readAll(table: string, select: string, order: string): Promise<any[]> {
  const db = getSupabaseAdmin();
  const out: any[] = [];
  const size = 1000;
  for (let from = 0; from < 200000; from += size) {
    const { data, error } = await db.from(table).select(select).order(order, { ascending: true }).range(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return out;
}

export async function getCashFlowExpenses(): Promise<ExpensesData> {
  const user = await requireUser(false);
  const [months, items] = await Promise.all([readAll(MONTHS, 'ID, MONTH', 'MONTH'), readAll(ITEMS, 'ID, MONTH_ID, ACCOUNT, AMOUNT', 'ID')]);
  const byMonth = new Map<number, ExpenseMonth>();
  months.forEach((m: any) => byMonth.set(Number(m.ID), { id: Number(m.ID), month: String(m.MONTH), items: [] }));
  items.forEach((i: any) => {
    byMonth.get(Number(i.MONTH_ID))?.items.push({ id: Number(i.ID), account: String(i.ACCOUNT), amount: Number(i.AMOUNT) || 0 });
  });
  return { canEdit: access(user).canEdit, months: Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month)) };
}

export async function createExpenseMonth(month: string): Promise<{ id: number }> {
  const user = await requireUser(true);
  const m = String(month || '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new Error('Please choose a month');
  const db = getSupabaseAdmin();
  const { data: dup } = await db.from(MONTHS).select('ID').eq('MONTH', m).maybeSingle();
  if (dup) throw new Error('This month already has a card');
  const { data, error } = await db.from(MONTHS).insert({ MONTH: m, CREATED_BY: user.name || String(user.id) }).select('ID').single();
  if (error) throw new Error(error.message);
  return { id: Number(data.ID) };
}

export async function deleteExpenseMonth(id: number): Promise<{ success: true }> {
  await requireUser(true);
  const db = getSupabaseAdmin();
  const e1 = await db.from(ITEMS).delete().eq('MONTH_ID', id);
  if (e1.error) throw new Error(e1.error.message);
  const e2 = await db.from(MONTHS).delete().eq('ID', id);
  if (e2.error) throw new Error(e2.error.message);
  return { success: true };
}

export async function addExpenseItem(monthId: number, account: string, amount: number): Promise<{ id: number }> {
  const user = await requireUser(true);
  const db = getSupabaseAdmin();
  const { data: month } = await db.from(MONTHS).select('ID').eq('ID', monthId).maybeSingle();
  if (!month) throw new Error('This card no longer exists');
  const { data, error } = await db
    .from(ITEMS)
    .insert({ MONTH_ID: monthId, ACCOUNT: cleanAccount(account), AMOUNT: cleanAmount(amount), CREATED_BY: user.name || String(user.id) })
    .select('ID')
    .single();
  if (error) throw new Error(error.message);
  return { id: Number(data.ID) };
}

export async function updateExpenseItem(id: number, account: string, amount: number): Promise<{ success: true }> {
  await requireUser(true);
  const db = getSupabaseAdmin();
  const { error } = await db.from(ITEMS).update({ ACCOUNT: cleanAccount(account), AMOUNT: cleanAmount(amount) }).eq('ID', id);
  if (error) throw new Error(error.message);
  return { success: true };
}

export async function deleteExpenseItem(id: number): Promise<{ success: true }> {
  await requireUser(true);
  const db = getSupabaseAdmin();
  const { error } = await db.from(ITEMS).delete().eq('ID', id);
  if (error) throw new Error(error.message);
  return { success: true };
}
