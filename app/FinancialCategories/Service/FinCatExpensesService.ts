'use server';

// Financial Categories — the monthly water-project expenses (salaries, petrol, maintenance, mobile lines), entered by hand.

import { getSessionUser, isAdminUser, requireSession, UnauthorizedError } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { bustFinCatExtras, EXPENSES_TABLE, loadFinCatExtras, type ExpenseRow } from '../Utils/FinCatExtras';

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
  if (Array.isArray(systems) && !systems.includes(SYSTEM_ID)) throw new UnauthorizedError("You don't have access to Financial Categories.");
  const tabs = perms[SYSTEM_ID];
  if (Array.isArray(tabs) && !tabs.includes('expenses')) throw new UnauthorizedError("You don't have permission for this action.");
  return user;
}

export async function getFinCatExpenses(): Promise<Result<{ rows: ExpenseRow[] }>> {
  try {
    await requireSession();
    const ex = await loadFinCatExtras();
    return { success: true, rows: ex.expenseRows };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to load the expenses.' };
  }
}

export async function saveFinCatExpenses(input: { month: string; salaries: number; petrol: number; maintenance: number; mobileLines: number }): Promise<Result> {
  try {
    const user = await requireExpensesTab();
    const month = String(input.month || '').trim();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { success: false, error: 'Please choose a valid month.' };
    const clean = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
    const { error } = await getSupabaseAdmin().from(EXPENSES_TABLE).upsert({
      MONTH: month,
      SALARIES: clean(input.salaries),
      PETROL: clean(input.petrol),
      MAINTENANCE: clean(input.maintenance),
      MOBILE_LINES: clean(input.mobileLines),
      UPDATED_BY: String(user.name || ''),
      UPDATED_AT: new Date().toISOString(),
    }, { onConflict: 'MONTH' });
    if (error) throw error;
    bustFinCatExtras();
    return { success: true };
  } catch (e: any) {
    console.error('saveFinCatExpenses', e);
    return { success: false, error: e?.message || 'Failed to save the expenses.' };
  }
}
