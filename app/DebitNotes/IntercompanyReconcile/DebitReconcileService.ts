'use server';

// Intercompany Reconcile (Debit Notes): every note of the module, read-only.
// Allowed for users who have the "intercompany" tab in Debit Notes (Admin Control).

import { getSupabaseAdmin } from '@/app/api/Supabase/SupabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError } from '@/app/Admin/Utils/Session';
import { RECONCILE_TAB_ID, type DebitReconcileNote } from './DebitReconcileTypes';

const SYSTEM = 'debit-notes';

async function requireAccess() {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (isAdminUser(user, SYSTEM)) return;
  const raw = String(user.role || '').trim();
  if (!raw) return;
  let perms: Record<string, unknown>;
  try {
    perms = JSON.parse(raw);
  } catch {
    return;
  }
  if (Array.isArray(perms.systems) && !perms.systems.includes(SYSTEM)) throw new UnauthorizedError("You don't have access to this module.");
  const tabs = perms[SYSTEM];
  if (Array.isArray(tabs) && !tabs.includes(RECONCILE_TAB_ID)) throw new UnauthorizedError("You don't have permission for this tab.");
}

async function readAll(table: string, kind: DebitReconcileNote['kind']): Promise<DebitReconcileNote[]> {
  const out: DebitReconcileNote[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await getSupabaseAdmin()
      .from(table)
      .select('ID, NOTE_DATE, PERIOD, TOTAL, LINES')
      .order('ID', { ascending: true })
      .range(from, from + size - 1);
    if (error) throw new Error(error.message);
    for (const r of data || []) {
      out.push({
        kind,
        ID: String(r.ID),
        NOTE_DATE: String(r.NOTE_DATE || '').slice(0, 10),
        PERIOD: String(r.PERIOD || r.NOTE_DATE || '').slice(0, 7),
        TOTAL: Number(r.TOTAL) || 0,
        LINES: (Array.isArray(r.LINES) ? r.LINES : []).map((l: any) => ({
          description: String(l?.description ?? l?.title ?? ''),
          amount: Number(l?.amount) || 0,
        })),
      });
    }
    if (!data || data.length < size) break;
  }
  return out;
}

export async function getDebitReconcileNotes(): Promise<DebitReconcileNote[]> {
  await requireAccess();
  return readAll('web_DEBIT_NOTES', 'debit');
}
