'use server';

// Staff Advances: charges on employees, payments (deductions) and the lines each payment settled.
// Tables: web_STAFF_ADV_LINES, web_STAFF_ADV_PAYMENTS, web_STAFF_ADV_ALLOCATIONS (RLS on, only reachable through these actions).

import { createHash } from 'crypto';
import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/session';
import {
  STAFF_ADVANCES_SYSTEM_ID,
  allocateOldestFirst,
  byOldest,
  isZero,
  round2,
  type AdvData,
  type AdvLine,
  type AdvLineInput,
  type AdvPayment,
  type PaymentImportRow,
  type StaffAdvancesPermissions,
  type StaffAdvancesTabId,
} from '../Utils/StaffAdvancesTypes';

const LINES = 'web_STAFF_ADV_LINES';
const PAYMENTS = 'web_STAFF_ADV_PAYMENTS';
const ALLOCS = 'web_STAFF_ADV_ALLOCATIONS';
const ALL_TABS: StaffAdvancesTabId[] = ['summary', 'payments', 'entry'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

function permissionsOf(user: SessionUserRecord): StaffAdvancesPermissions {
  if (isAdminUser(user, STAFF_ADVANCES_SYSTEM_ID)) return { tabs: [...ALL_TABS], admin: true };
  const raw = String(user.role || '').trim();
  if (!raw) return { tabs: [...ALL_TABS], admin: false };
  let perms: Record<string, unknown>;
  try {
    perms = JSON.parse(raw);
  } catch {
    return { tabs: [...ALL_TABS], admin: false };
  }
  if (Array.isArray(perms.systems) && !perms.systems.includes(STAFF_ADVANCES_SYSTEM_ID)) return { tabs: [], admin: false };
  const list = perms[STAFF_ADVANCES_SYSTEM_ID];
  return { tabs: Array.isArray(list) ? ALL_TABS.filter((t) => list.includes(t)) : [...ALL_TABS], admin: false };
}

async function requireTab(tab: StaffAdvancesTabId) {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!permissionsOf(user).tabs.includes(tab)) throw new UnauthorizedError("You don't have permission for this action.");
  return user;
}

async function readAll(table: string, columns: string, orderBy: string): Promise<any[]> {
  const out: any[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await getSupabaseAdmin().from(table).select(columns).order(orderBy, { ascending: true }).range(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return out;
}

export async function getStaffAdvancesPermissions(): Promise<StaffAdvancesPermissions> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  return permissionsOf(user);
}

/** Lines (with paid / open) and payments (with the lines each one settled). Needs any tab. */
export async function getStaffAdvancesData(): Promise<AdvData> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (permissionsOf(user).tabs.length === 0) throw new UnauthorizedError("You don't have permission for this module.");

  const [lineRows, payRows, allocRows] = await Promise.all([
    readAll(LINES, 'ID, EMPLOYEE, LINE_DATE, REFERENCE, CATEGORY, DESCRIPTION, AMOUNT', 'LINE_DATE'),
    readAll(PAYMENTS, 'ID, PAYMENT_NO, PAY_DATE, EMPLOYEE, TOTAL, NOTE, CREATED_BY', 'PAY_DATE'),
    readAll(ALLOCS, 'ID, PAYMENT_ID, LINE_ID, AMOUNT', 'ID'),
  ]);

  const paidByLine = new Map<string, number>();
  for (const a of allocRows) paidByLine.set(String(a.LINE_ID), (paidByLine.get(String(a.LINE_ID)) || 0) + (Number(a.AMOUNT) || 0));

  const lines: AdvLine[] = lineRows.map((r) => {
    const amount = Number(r.AMOUNT) || 0;
    const paid = round2(paidByLine.get(String(r.ID)) || 0);
    return {
      id: String(r.ID),
      employee: String(r.EMPLOYEE || ''),
      date: String(r.LINE_DATE || '').slice(0, 10),
      reference: String(r.REFERENCE || ''),
      category: String(r.CATEGORY || ''),
      description: String(r.DESCRIPTION || ''),
      amount,
      paid,
      open: round2(amount - paid),
    };
  });
  const lineById = new Map(lines.map((l) => [l.id, l]));

  const ids = Array.from(new Set(payRows.map((p) => String(p.CREATED_BY || '')).filter(Boolean)));
  const names = new Map<string, string>();
  if (ids.length) {
    const { data } = await getSupabaseAdmin().from('bhs_USERS').select('ID, NAME').in('ID', ids);
    for (const u of data || []) names.set(String(u.ID), String(u.NAME || ''));
  }

  const allocByPayment = new Map<string, AdvPayment['allocations']>();
  for (const a of allocRows) {
    const l = lineById.get(String(a.LINE_ID));
    const list = allocByPayment.get(String(a.PAYMENT_ID)) || [];
    list.push({
      lineId: String(a.LINE_ID),
      amount: Number(a.AMOUNT) || 0,
      date: l?.date || '',
      reference: l?.reference || '',
      category: l?.category || '',
      description: l?.description || '',
    });
    allocByPayment.set(String(a.PAYMENT_ID), list);
  }

  const payments: AdvPayment[] = payRows
    .map((p) => ({
      id: String(p.ID),
      no: Number(p.PAYMENT_NO) || 0,
      date: String(p.PAY_DATE || '').slice(0, 10),
      employee: String(p.EMPLOYEE || ''),
      total: Number(p.TOTAL) || 0,
      note: String(p.NOTE || ''),
      createdByName: names.get(String(p.CREATED_BY)) || '',
      allocations: (allocByPayment.get(String(p.ID)) || []).sort((a, b) => (a.date < b.date ? -1 : 1)),
    }))
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.no - a.no));

  // money left on a payment after its line was deleted is a credit for the employee
  for (const p of payments) {
    const rest = round2(p.total - p.allocations.reduce((t, a) => t + a.amount, 0));
    if (rest < 0.005) continue;
    lines.push({ id: `credit:${p.id}`, employee: p.employee, date: p.date, reference: `Payment #${p.no}`, category: 'CREDIT', description: 'Credit balance from a deleted line', amount: 0, paid: rest, open: -rest, credit: true });
  }

  return { lines, payments };
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Adds charge lines (manual entry or Excel import). Rows that were already imported (same key) are skipped. */
export async function addStaffAdvanceLines(input: AdvLineInput[]): Promise<Result<{ added: number; skipped: number }>> {
  try {
    const user = await requireTab('entry');
    if (!Array.isArray(input) || input.length === 0) return { success: false, error: 'There are no lines to save.' };
    if (input.length > 3000) return { success: false, error: 'Too many lines in one go (max 3000).' };

    const seen = new Map<string, number>();
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < input.length; i++) {
      const l = input[i];
      const employee = clean(l.employee, 150);
      const date = String(l.date || '').slice(0, 10);
      const amount = round2(Number(l.amount));
      if (!employee) return { success: false, error: `Line ${i + 1}: the employee is missing.` };
      if (!DATE_RE.test(date)) return { success: false, error: `Line ${i + 1}: the date is not valid.` };
      if (!Number.isFinite(amount) || isZero(amount)) return { success: false, error: `Line ${i + 1}: the amount is missing.` };
      const reference = clean(l.reference, 80);
      const category = clean(l.category, 60).toUpperCase();
      const description = clean(l.description, 600);
      const base = [employee.toLowerCase(), date, reference, category, description, amount].join('|');
      const n = (seen.get(base) || 0) + 1;
      seen.set(base, n);
      rows.push({
        EMPLOYEE: employee,
        LINE_DATE: date,
        REFERENCE: reference,
        CATEGORY: category,
        DESCRIPTION: description,
        AMOUNT: amount,
        DEDUP_KEY: createHash('md5').update(`${base}|${n}`).digest('hex'),
        CREATED_BY: String(user.id ?? ''),
      });
    }

    const db = getSupabaseAdmin();
    let added = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      const { data, error } = await db.from(LINES).upsert(chunk, { onConflict: 'DEDUP_KEY', ignoreDuplicates: true }).select('ID');
      if (error) throw new Error(error.message);
      added += data?.length || 0;
    }
    return { success: true, added, skipped: rows.length - added };
  } catch (e: any) {
    console.error('addStaffAdvanceLines', e);
    return { success: false, error: e?.message || 'Failed to save the lines.' };
  }
}

/** Edits one charge line. A line that already has payments keeps its employee. */
export async function updateStaffAdvanceLine(input: { id: string } & AdvLineInput): Promise<Result> {
  try {
    await requireTab('entry');
    const employee = clean(input.employee, 150);
    const date = String(input.date || '').slice(0, 10);
    const amount = round2(Number(input.amount));
    if (!employee) return { success: false, error: 'Enter the employee.' };
    if (!DATE_RE.test(date)) return { success: false, error: 'Choose a valid date.' };
    if (!Number.isFinite(amount) || isZero(amount)) return { success: false, error: 'Enter the amount.' };

    const db = getSupabaseAdmin();
    const { data: line, error: lErr } = await db.from(LINES).select('EMPLOYEE').eq('ID', input.id).maybeSingle();
    if (lErr) throw new Error(lErr.message);
    if (!line) return { success: false, error: 'This line no longer exists.' };
    const { data: allocs, error: aErr } = await db.from(ALLOCS).select('AMOUNT').eq('LINE_ID', input.id);
    if (aErr) throw new Error(aErr.message);
    const paid = round2((allocs || []).reduce((t, a) => t + (Number(a.AMOUNT) || 0), 0));
    if (paid > 0) {
      if (String(line.EMPLOYEE) !== employee) return { success: false, error: 'This line has payments, so its employee cannot change.' };
    }

    const { error } = await db
      .from(LINES)
      .update({
        EMPLOYEE: employee,
        LINE_DATE: date,
        REFERENCE: clean(input.reference, 80),
        CATEGORY: clean(input.category, 60).toUpperCase(),
        DESCRIPTION: clean(input.description, 600),
        AMOUNT: amount,
      })
      .eq('ID', input.id);
    if (error) throw new Error(error.message);
    return { success: true };
  } catch (e: any) {
    console.error('updateStaffAdvanceLine', e);
    return { success: false, error: e?.message || 'Failed to update the line.' };
  }
}

/** Renames an employee on every line and payment. If the new name already exists, the two are merged. */
export async function renameStaffAdvanceEmployee(oldName: string, newName: string): Promise<Result<{ lines: number }>> {
  try {
    await requireTab('entry');
    const from = clean(oldName, 150);
    const to = clean(newName, 150);
    if (!from) return { success: false, error: 'The employee is missing.' };
    if (!to) return { success: false, error: 'Enter the new name.' };
    if (from === to) return { success: true, lines: 0 };
    const db = getSupabaseAdmin();
    const { data, error } = await db.from(LINES).update({ EMPLOYEE: to }).eq('EMPLOYEE', from).select('ID');
    if (error) throw new Error(error.message);
    const { error: pErr } = await db.from(PAYMENTS).update({ EMPLOYEE: to }).eq('EMPLOYEE', from);
    if (pErr) throw new Error(pErr.message);
    return { success: true, lines: data?.length || 0 };
  } catch (e: any) {
    console.error('renameStaffAdvanceEmployee', e);
    return { success: false, error: e?.message || 'Failed to rename the employee.' };
  }
}

export async function deleteStaffAdvanceLine(id: string): Promise<Result> {
  try {
    await requireTab('entry');
    const db = getSupabaseAdmin();
    // payments stay as they are (same total): only their link to this line is removed
    const { data: links, error: aErr } = await db.from(ALLOCS).select('PAYMENT_ID, LINE_ID, AMOUNT').eq('LINE_ID', id);
    if (aErr) throw new Error(aErr.message);
    if (links?.length) {
      const { error: uErr } = await db.from(ALLOCS).delete().eq('LINE_ID', id);
      if (uErr) throw new Error(uErr.message);
    }
    const { error } = await db.from(LINES).delete().eq('ID', id);
    if (error) {
      if (links?.length) await db.from(ALLOCS).insert(links);
      throw new Error(error.message);
    }
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to delete the line.' };
  }
}

/** One payment (deduction) from an employee, with the amount taken off each open line. */
export async function saveStaffAdvancePayment(input: { employee: string; date: string; note: string; allocations: { lineId: string; amount: number }[] }): Promise<Result<{ no: number }>> {
  try {
    const user = await requireTab('payments');
    const employee = clean(input.employee, 150);
    const date = String(input.date || '').slice(0, 10);
    if (!employee) return { success: false, error: 'Choose the employee.' };
    if (!DATE_RE.test(date)) return { success: false, error: 'Choose a valid date.' };
    const allocs = (Array.isArray(input.allocations) ? input.allocations : [])
      .map((a) => ({ lineId: String(a.lineId || ''), amount: round2(Number(a.amount)) }))
      .filter((a) => a.lineId && a.amount > 0);
    if (allocs.length === 0) return { success: false, error: 'Enter the amount paid on at least one line.' };
    if (new Set(allocs.map((a) => a.lineId)).size !== allocs.length) return { success: false, error: 'A line appears twice.' };

    // re-check every line on the server: same employee, and the amount does not exceed what is still open
    const data = await getStaffAdvancesData();
    const byId = new Map(data.lines.map((l) => [l.id, l]));
    for (const a of allocs) {
      const l = byId.get(a.lineId);
      if (!l || l.employee !== employee) return { success: false, error: 'A selected line does not belong to this employee.' };
      // paying more than a line's open amount is allowed: the extra stays as a credit (negative open) for the employee
    }
    const total = round2(allocs.reduce((s, a) => s + a.amount, 0));

    const db = getSupabaseAdmin();
    const { data: pay, error } = await db
      .from(PAYMENTS)
      .insert({ PAY_DATE: date, EMPLOYEE: employee, TOTAL: total, NOTE: clean(input.note, 300), CREATED_BY: String(user.id ?? '') })
      .select('ID, PAYMENT_NO')
      .single();
    if (error || !pay) throw new Error(error?.message || 'Could not create the payment.');
    const { error: aErr } = await db.from(ALLOCS).insert(allocs.map((a) => ({ PAYMENT_ID: pay.ID, LINE_ID: a.lineId, AMOUNT: a.amount })));
    if (aErr) {
      await db.from(PAYMENTS).delete().eq('ID', pay.ID);
      throw new Error(aErr.message);
    }
    return { success: true, no: Number(pay.PAYMENT_NO) || 0 };
  } catch (e: any) {
    console.error('saveStaffAdvancePayment', e);
    return { success: false, error: e?.message || 'Failed to save the payment.' };
  }
}

/** Saves many payments from an Excel file: one payment per row, each spread over the employee's open lines, oldest first. */
export async function importStaffAdvancePayments(input: PaymentImportRow[]): Promise<Result<{ created: number; failed: { row: number; error: string }[] }>> {
  try {
    const user = await requireTab('payments');
    const rows = Array.isArray(input) ? input.slice(0, 500) : [];
    if (rows.length === 0) return { success: false, error: 'Nothing to import.' };

    const data = await getStaffAdvancesData();
    const key = (v: string) => v.replace(/\s+/g, ' ').trim().toLowerCase();
    const names = new Map<string, string>();
    data.lines.forEach((l) => names.set(key(l.employee), l.employee));
    const open = new Map<string, { id: string; open: number }[]>();
    data.lines
      .filter((l) => l.open > 0.004)
      .sort(byOldest)
      .forEach((l) => open.set(l.employee, [...(open.get(l.employee) || []), { id: l.id, open: l.open }]));

    const db = getSupabaseAdmin();
    let created = 0;
    const failed: { row: number; error: string }[] = [];
    for (const r of rows) {
      const fail = (error: string) => failed.push({ row: Number(r.row) || 0, error });
      const employee = names.get(key(String(r.employee || '')));
      const date = String(r.date || '').slice(0, 10);
      const amount = round2(Number(r.amount));
      if (!employee) { fail('Employee not found.'); continue; }
      if (!DATE_RE.test(date)) { fail('Invalid date.'); continue; }
      if (!(amount > 0)) { fail('Invalid amount.'); continue; }
      const list = open.get(employee) || [];
      if (list.length === 0) { fail('No open lines.'); continue; }

      const allocs = allocateOldestFirst(list, amount);
      const { data: pay, error } = await db
        .from(PAYMENTS)
        .insert({ PAY_DATE: date, EMPLOYEE: employee, TOTAL: amount, NOTE: clean(r.note, 300), CREATED_BY: String(user.id ?? '') })
        .select('ID')
        .single();
      if (error || !pay) { fail(error?.message || 'Could not create the payment.'); continue; }
      const { error: aErr } = await db.from(ALLOCS).insert(allocs.map((a) => ({ PAYMENT_ID: pay.ID, LINE_ID: a.lineId, AMOUNT: a.amount })));
      if (aErr) {
        await db.from(PAYMENTS).delete().eq('ID', pay.ID);
        fail(aErr.message);
        continue;
      }
      // what this payment used is no longer open for the next row of the same employee
      allocs.forEach((a) => {
        const item = list.find((x) => x.id === a.lineId);
        if (item) item.open = round2(item.open - a.amount);
      });
      open.set(employee, list.filter((x) => x.open > 0.004));
      created++;
    }
    return { success: true, created, failed };
  } catch (e: any) {
    console.error('importStaffAdvancePayments', e);
    return { success: false, error: e?.message || 'Failed to import the payments.' };
  }
}

/** Edits a payment: its date, note and the amount taken off each line (0 removes a line from it). */
export async function updateStaffAdvancePayment(input: { id: string; date: string; note: string; allocations: { lineId: string; amount: number }[] }): Promise<Result> {
  try {
    await requireTab('payments');
    const id = String(input.id || '');
    const date = String(input.date || '').slice(0, 10);
    if (!id) return { success: false, error: 'The payment is missing.' };
    if (!DATE_RE.test(date)) return { success: false, error: 'Choose a valid date.' };
    const allocs = (Array.isArray(input.allocations) ? input.allocations : [])
      .map((a) => ({ lineId: String(a.lineId || ''), amount: round2(Number(a.amount)) }))
      .filter((a) => a.lineId && a.amount > 0);
    if (new Set(allocs.map((a) => a.lineId)).size !== allocs.length) return { success: false, error: 'A line appears twice.' };

    const db = getSupabaseAdmin();
    const { data: old, error: oErr } = await db.from(ALLOCS).select('LINE_ID, AMOUNT').eq('PAYMENT_ID', id);
    if (oErr) throw new Error(oErr.message);
    const oldIds = new Set((old || []).map((r: any) => String(r.LINE_ID)));
    if (allocs.some((a) => !oldIds.has(a.lineId))) return { success: false, error: 'A line does not belong to this payment.' };

    // the part of the payment left over from deleted lines stays in its total
    const { data: pay, error: pErr } = await db.from(PAYMENTS).select('TOTAL').eq('ID', id).maybeSingle();
    if (pErr) throw new Error(pErr.message);
    if (!pay) return { success: false, error: 'This payment no longer exists.' };
    const unlinked = Math.max(0, round2((Number(pay.TOTAL) || 0) - (old || []).reduce((t: number, r: any) => t + (Number(r.AMOUNT) || 0), 0)));
    if (allocs.length === 0 && isZero(unlinked)) return { success: false, error: 'Keep an amount on at least one line, or delete the payment.' };
    const total = round2(allocs.reduce((t, a) => t + a.amount, 0) + unlinked);
    const { error: uErr } = await db.from(PAYMENTS).update({ PAY_DATE: date, NOTE: clean(input.note, 300), TOTAL: total }).eq('ID', id);
    if (uErr) throw new Error(uErr.message);
    const { error: dErr } = await db.from(ALLOCS).delete().eq('PAYMENT_ID', id);
    if (dErr) throw new Error(dErr.message);
    const { error: iErr } = allocs.length ? await db.from(ALLOCS).insert(allocs.map((a) => ({ PAYMENT_ID: id, LINE_ID: a.lineId, AMOUNT: a.amount }))) : { error: null };
    if (iErr) {
      // put the old amounts back so the payment is not left empty
      await db.from(ALLOCS).insert((old || []).map((r: any) => ({ PAYMENT_ID: id, LINE_ID: r.LINE_ID, AMOUNT: r.AMOUNT })));
      throw new Error(iErr.message);
    }
    return { success: true };
  } catch (e: any) {
    console.error('updateStaffAdvancePayment', e);
    return { success: false, error: e?.message || 'Failed to update the payment.' };
  }
}

/** Deleting a payment gives its amounts back to the lines (they become open again). */
export async function deleteStaffAdvancePayment(id: string): Promise<Result> {
  try {
    await requireTab('payments');
    const { error } = await getSupabaseAdmin().from(PAYMENTS).delete().eq('ID', id);
    if (error) throw new Error(error.message);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to delete the payment.' };
  }
}
