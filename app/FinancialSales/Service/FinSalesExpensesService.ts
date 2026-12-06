'use server';

// Financial Sales — the monthly expenses: one card per month with free lines (name + category it is charged to + amount), entered by hand.

import { getSessionUser, isAdminUser, requireSession, UnauthorizedError } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { bustFinSalesExtras, EXPENSES_TABLE, loadFinSalesExtras, type ExpenseRow } from '../Utils/FinSalesExtras';

const SYSTEM_ID = 'financial-categories';
type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

async function requireExpensesTab() {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (isAdminUser(user, SYSTEM_ID)) return user;
  let perms: Record<string, unknown> = {};
  try {
    perms = JSON.parse(String(user.role || '').trim() || '{}') || {};
  } catch {
    return user; // unparsable role -> full access (same as the UI)
  }
  const systems = perms.systems;
  if (Array.isArray(systems) && !systems.includes(SYSTEM_ID)) throw new UnauthorizedError("You don't have access to Financial Sales.");
  const tabs = perms[SYSTEM_ID];
  if (Array.isArray(tabs) && !tabs.includes('expenses')) throw new UnauthorizedError("You don't have permission for this action.");
  return user;
}

export async function getFinSalesExpenses(): Promise<Result<{ rows: ExpenseRow[] }>> {
  try {
    await requireSession();
    const ex = await loadFinSalesExtras();
    return { success: true, rows: ex.expenseRows };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to load the expenses.' };
  }
}

const validMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/** Saves one month card: a free list of expense lines (name + amount). An empty list removes the month. */
export async function saveFinSalesExpenses(input: { month: string; lines: { name: string; category: string; amount: number }[] }): Promise<Result> {
  try {
    const user = await requireExpensesTab();
    const month = String(input.month || '').trim();
    if (!validMonth(month)) return { success: false, error: 'Please choose a valid month.' };
    const lines = (Array.isArray(input.lines) ? input.lines : [])
      .map((l) => {
        const n = Number(l?.amount);
        return { name: String(l?.name || '').trim().slice(0, 120), category: String(l?.category || '').trim().slice(0, 120), amount: Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0 };
      })
      .filter((l) => l.name || l.amount);
    if (lines.some((l) => !l.name)) return { success: false, error: 'Every expense needs a name.' };
    if (lines.some((l) => !l.category)) return { success: false, error: 'Every expense needs a category.' };
    const db = getSupabaseAdmin();
    if (lines.length === 0) {
      const { error } = await db.from(EXPENSES_TABLE).delete().eq('MONTH', month);
      if (error) throw error;
    } else {
      const { error } = await db.from(EXPENSES_TABLE).upsert({
        MONTH: month,
        LINES: lines,
        UPDATED_BY: String(user.name || ''),
        UPDATED_AT: new Date().toISOString(),
      }, { onConflict: 'MONTH' });
      if (error) throw error;
    }
    bustFinSalesExtras();
    return { success: true };
  } catch (e: any) {
    console.error('saveFinSalesExpenses', e);
    return { success: false, error: e?.message || 'Failed to save the expenses.' };
  }
}

export async function deleteFinSalesExpenseMonth(monthKey: string): Promise<Result> {
  try {
    await requireExpensesTab();
    const month = String(monthKey || '').trim();
    if (!validMonth(month)) return { success: false, error: 'Invalid month.' };
    const { error } = await getSupabaseAdmin().from(EXPENSES_TABLE).delete().eq('MONTH', month);
    if (error) throw error;
    bustFinSalesExtras();
    return { success: true };
  } catch (e: any) {
    console.error('deleteFinSalesExpenseMonth', e);
    return { success: false, error: e?.message || 'Failed to delete the month.' };
  }
}
