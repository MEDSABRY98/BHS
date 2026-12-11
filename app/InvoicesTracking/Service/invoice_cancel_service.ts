'use server';

// Invoice cancellation forms: every form that is printed / downloaded is kept in
// web_INVOICE_CANCELLATIONS (one row per invoice, rows of one form share FORM_ID).
//
// create table if not exists "web_INVOICE_CANCELLATIONS" (
//   "ID" uuid primary key default gen_random_uuid(),
//   "FORM_ID" text not null,
//   "INVOICE_ID" text not null,
//   "CUSTOMER_ID" text,
//   "AMOUNT" numeric not null default 0,
//   "REASON" text not null,
//   "NOTES" text,
//   "CREATED_BY_ID" text,
//   "CREATED_AT" timestamptz not null default now()
// );
// create index if not exists "web_INVOICE_CANCELLATIONS_FORM_ID_idx" on "web_INVOICE_CANCELLATIONS" ("FORM_ID");
// create index if not exists "web_INVOICE_CANCELLATIONS_INVOICE_ID_idx" on "web_INVOICE_CANCELLATIONS" ("INVOICE_ID");

import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError } from '@/app/Admin/Utils/session';

const TABLE = 'web_INVOICE_CANCELLATIONS';

export interface CancelFormLineInput {
  invoiceId: string;
  customerId?: string;
  customerName: string;
  amount: number;
}

/** Saves one cancellation form; returns its number (FORM_ID). Errors are returned as values. */
export async function saveInvoiceCancellation(
  lines: CancelFormLineInput[],
  notes?: string,
  reason?: string,
): Promise<{ ok: true; formId: string } | { ok: false; error: string }> {
  try {
    const user = await getSessionUser();
    if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');

    const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
    if (!why) return { ok: false, error: 'The cancellation reason is required.' };

    const clean = (Array.isArray(lines) ? lines : [])
      .slice(0, 500)
      .map((l) => ({
        invoiceId: String(l?.invoiceId || '').trim().slice(0, 120),
        customerId: String(l?.customerId || '').trim().slice(0, 120),
        amount: Math.round((Number(l?.amount) || 0) * 100) / 100,
      }))
      .filter((l) => l.invoiceId);
    if (!clean.length) return { ok: false, error: 'No invoices to save.' };

    // form number: IC-<year>-<month>-<4 digit running number of that month>, e.g. IC-2026-12-0001
    const ym = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit' }).format(new Date()); // 2026-12
    const prefix = `IC-${ym}-`;
    const { data: last, error: lastErr } = await getSupabaseAdmin()
      .from(TABLE)
      .select('FORM_ID')
      .like('FORM_ID', `${prefix}%`)
      .order('FORM_ID', { ascending: false })
      .limit(1);
    if (lastErr) {
      return { ok: false, error: lastErr.code === '42P01' ? 'The table web_INVOICE_CANCELLATIONS is not created yet.' : lastErr.message };
    }
    const lastNo = parseInt(String(last?.[0]?.FORM_ID || '').slice(prefix.length), 10);
    const formId = `${prefix}${String((Number.isFinite(lastNo) ? lastNo : 0) + 1).padStart(4, '0')}`;
    const createdAt = new Date().toISOString();
    const rows = clean.map((l) => ({
      FORM_ID: formId,
      INVOICE_ID: l.invoiceId,
      CUSTOMER_ID: l.customerId || null,
      AMOUNT: l.amount,
      REASON: why,
      NOTES: String(notes || '').trim().slice(0, 2000) || null,
      CREATED_BY_ID: String(user.id),
      CREATED_AT: createdAt,
    }));

    const { error } = await getSupabaseAdmin().from(TABLE).insert(rows);
    if (error) {
      return {
        ok: false,
        error: error.code === '42P01' ? 'The table web_INVOICE_CANCELLATIONS is not created yet.' : error.message,
      };
    }
    return { ok: true, formId };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Could not save the cancellation form.' };
  }
}

export interface CancelArchiveRow {
  ID: string;
  FORM_ID: string;
  INVOICE_ID: string;
  CUSTOMER_ID: string | null;
  AMOUNT: number;
  REASON: string;
  NOTES: string | null;
  CREATED_BY_ID: string | null;
  CREATED_AT: string;
}

/** The saved cancellation forms (newest first), one row per invoice. Errors are returned as values. */
export async function listInvoiceCancellations(): Promise<{ ok: true; rows: CancelArchiveRow[] } | { ok: false; error: string }> {
  try {
    const user = await getSessionUser();
    if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');

    const size = 1000;
    const rows: CancelArchiveRow[] = [];
    for (let from = 0; from < 20000; from += size) {
      const { data, error } = await getSupabaseAdmin()
        .from(TABLE)
        .select('ID, FORM_ID, INVOICE_ID, CUSTOMER_ID, AMOUNT, REASON, NOTES, CREATED_BY_ID, CREATED_AT')
        .order('CREATED_AT', { ascending: false })
        .order('FORM_ID', { ascending: false })
        .range(from, from + size - 1);
      if (error) {
        return {
          ok: false,
          error: error.code === '42P01' ? 'The table web_INVOICE_CANCELLATIONS is not created yet.' : error.message,
        };
      }
      rows.push(...((data || []) as CancelArchiveRow[]));
      if (!data || data.length < size) break;
    }
    return { ok: true, rows: rows.map((r) => ({ ...r, AMOUNT: Number(r.AMOUNT) || 0 })) };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Could not load the cancellation archive.' };
  }
}

/** Same rule as the Invoices Tracking screens: admin / module admin, or database-actions edit / delete in the role. */
async function requireCancelRight(action: 'edit' | 'delete') {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  const moduleOk =
    action === 'delete'
      ? isAdminUser(user, 'lpo-management', 'delete')
      : isAdminUser(user, 'lpo-management', 'edit') || isAdminUser(user, 'lpo-management', 'delete');
  if (moduleOk) return user;
  let actions: unknown = null;
  try {
    actions = JSON.parse(String(user.role || '').trim() || 'null')?.['database-actions'];
  } catch {
    actions = null;
  }
  const list = Array.isArray(actions) ? (actions as string[]) : [];
  const allowed = action === 'delete' ? list.includes('delete') : list.includes('edit') || list.includes('delete');
  if (!allowed) throw new UnauthorizedError(`You don't have permission to ${action} cancellation forms.`);
  return user;
}

export interface CancelFormEditInput {
  reason: string;
  notes?: string;
  /** the lines that stay (ID of the saved row); a saved line that is missing here is removed */
  lines: { id: string; invoiceId: string; amount: number }[];
}

/** Edits a saved form: reason, notes, and each invoice's number / amount; lines left out are removed. */
export async function updateInvoiceCancellation(formId: string, input: CancelFormEditInput): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireCancelRight('edit');
    const id = String(formId || '').trim();
    if (!id) return { ok: false, error: 'Missing form number.' };
    const why = String(input?.reason || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
    if (!why) return { ok: false, error: 'The cancellation reason is required.' };
    const notes = String(input?.notes || '').trim().slice(0, 2000) || null;

    const keep = (Array.isArray(input?.lines) ? input.lines : []).slice(0, 500).map((l) => ({
      id: String(l?.id || ''),
      invoiceId: String(l?.invoiceId || '').trim().slice(0, 120),
      amount: Math.round((Number(l?.amount) || 0) * 100) / 100,
    }));
    if (!keep.length) return { ok: false, error: 'A form needs at least one invoice. Delete the form instead.' };
    if (keep.some((l) => !l.invoiceId)) return { ok: false, error: 'Every invoice needs a number.' };

    const db = getSupabaseAdmin();
    const { data: existing, error: readErr } = await db.from(TABLE).select('ID').eq('FORM_ID', id);
    if (readErr) return { ok: false, error: readErr.message };
    const saved = new Set((existing || []).map((r: any) => String(r.ID)));
    if (!saved.size) return { ok: false, error: 'This form was not found (it may be deleted already).' };
    if (keep.some((l) => !saved.has(l.id))) return { ok: false, error: 'One of the lines does not belong to this form.' };

    const keepIds = new Set(keep.map((l) => l.id));
    const removeIds = Array.from(saved).filter((x) => !keepIds.has(x));
    if (removeIds.length) {
      const { error } = await db.from(TABLE).delete().in('ID', removeIds);
      if (error) return { ok: false, error: error.message };
    }
    for (const l of keep) {
      const { error } = await db.from(TABLE).update({ INVOICE_ID: l.invoiceId, AMOUNT: l.amount, REASON: why, NOTES: notes }).eq('ID', l.id);
      if (error) return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Could not update the cancellation form.' };
  }
}

/** Deletes a whole saved form (all its invoices). */
export async function deleteInvoiceCancellation(formId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireCancelRight('delete');
    const id = String(formId || '').trim();
    if (!id) return { ok: false, error: 'Missing form number.' };
    const { error } = await getSupabaseAdmin().from(TABLE).delete().eq('FORM_ID', id);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Could not delete the cancellation form.' };
  }
}
