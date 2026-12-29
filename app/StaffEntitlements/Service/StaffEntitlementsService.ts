'use server';

// Staff Entitlements: employees (salary data) and the accrual settings. The accruals themselves are computed in code.
// Tables: web_STAFF_ENTITLEMENTS_EMPLOYEES, web_STAFF_ENTITLEMENTS_SETTINGS (RLS on, only reachable through these actions).
// Salaries are sensitive: a non-admin user needs an explicit tab list for this module in Admin Control.

import { getSupabaseAdmin } from '@/app/api/Supabase/SupabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/Session';
import {
  DEFAULT_SETTINGS,
  DEPTS,
  STAFF_ENT_SYSTEM_ID,
  type Dept,
  type LeaveBreak,
  type StaffEmployee,
  type StaffEntData,
  type StaffEntPermissions,
  type StaffEntSettings,
  type StaffEntTabId,
} from '../Utils/StaffEntitlementsTypes';

const EMPLOYEES = 'web_STAFF_ENTITLEMENTS_EMPLOYEES';
const SETTINGS = 'web_STAFF_ENTITLEMENTS_SETTINGS';
const ALL_TABS: StaffEntTabId[] = ['summary', 'accrual', 'employees'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

function permissionsOf(user: SessionUserRecord): StaffEntPermissions {
  if (isAdminUser(user, STAFF_ENT_SYSTEM_ID)) return { tabs: [...ALL_TABS], admin: true };
  const raw = String(user.role || '').trim();
  if (!raw) return { tabs: [], admin: false };
  let perms: Record<string, unknown>;
  try {
    perms = JSON.parse(raw);
  } catch {
    return { tabs: [], admin: false };
  }
  if (Array.isArray(perms.systems) && !perms.systems.includes(STAFF_ENT_SYSTEM_ID)) return { tabs: [], admin: false };
  const list = perms[STAFF_ENT_SYSTEM_ID];
  return { tabs: Array.isArray(list) ? ALL_TABS.filter((t) => list.includes(t)) : [], admin: false };
}

async function requireTab(tab: StaffEntTabId) {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!permissionsOf(user).tabs.includes(tab)) throw new UnauthorizedError("You don't have permission for this action.");
  return user;
}

export async function getStaffEntPermissions(): Promise<StaffEntPermissions> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  return permissionsOf(user);
}

const BASE_COLS = 'ID, CODE, NAME, DEPARTMENT, JOIN_DATE, FULL_SALARY, BASIC_SALARY, ACCRUAL_FROM, LAST_DAY, NOTES';
const BREAKS_SQL = 'Run this once in the Supabase SQL editor: alter table "web_STAFF_ENTITLEMENTS_EMPLOYEES" add column "LEAVE_BREAKS" jsonb not null default \'[]\'::jsonb;';
const missingBreaks = (e: { message: string } | null) => !!e && e.message.includes('LEAVE_BREAKS');

const toBreaks = (v: unknown): LeaveBreak[] =>
  (Array.isArray(v) ? v : [])
    .map((b: any) => ({ from: String(b?.from || ''), to: String(b?.to || ''), note: String(b?.note || '') }))
    .filter((b) => DATE_RE.test(b.from) && DATE_RE.test(b.to));

const num = (v: unknown) => Number(v) || 0;
const day = (v: unknown) => String(v || '').slice(0, 10);

export async function getStaffEntData(): Promise<StaffEntData> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (permissionsOf(user).tabs.length === 0) throw new UnauthorizedError("You don't have permission for this module.");

  const db = getSupabaseAdmin();
  const list = (cols: string) => db.from(EMPLOYEES).select(cols).order('CODE', { ascending: true }).range(0, 4999);
  let [emp, set] = await Promise.all([
    list(`${BASE_COLS}, LEAVE_BREAKS`),
    db.from(SETTINGS).select('LEAVE_DAYS, DAYS_BASIS, GRATUITY_DAYS, GRATUITY_DIVISOR, COMPANY_START').eq('ID', 1).maybeSingle(),
  ]);
  // the module keeps working before the column is added; only the periods are unavailable
  const breaksReady = !missingBreaks(emp.error);
  if (!breaksReady) emp = await list(BASE_COLS);
  if (emp.error) throw new Error(emp.error.message);
  if (set.error) throw new Error(set.error.message);

  const employees: StaffEmployee[] = (emp.data || []).map((r: any) => ({
    id: String(r.ID),
    code: String(r.CODE || ''),
    name: String(r.NAME || ''),
    dept: (DEPTS as string[]).includes(r.DEPARTMENT) ? (r.DEPARTMENT as Dept) : 'Operations',
    join: day(r.JOIN_DATE),
    full: num(r.FULL_SALARY),
    basic: num(r.BASIC_SALARY),
    from: day(r.ACCRUAL_FROM),
    last: day(r.LAST_DAY),
    notes: String(r.NOTES || ''),
    breaks: toBreaks(r.LEAVE_BREAKS),
  }));
  employees.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) || a.code.localeCompare(b.code));
  const s: any = set.data;
  const settings: StaffEntSettings = s
    ? {
        leaveDays: num(s.LEAVE_DAYS),
        daysBasis: num(s.DAYS_BASIS),
        gratuityDays: num(s.GRATUITY_DAYS),
        gratuityDivisor: num(s.GRATUITY_DIVISOR),
        companyStart: day(s.COMPANY_START) || DEFAULT_SETTINGS.companyStart,
      }
    : DEFAULT_SETTINGS;
  return { employees, settings, breaksReady };
}

export type EmployeeInput = Omit<StaffEmployee, 'id'> & { id?: string };

function validateEmployee(e: EmployeeInput): string | null {
  if (!e.code.trim()) return 'Employee code is required.';
  if (!e.name.trim()) return 'Name is required.';
  if (!DEPTS.includes(e.dept)) return 'Choose a department.';
  for (const [label, v] of [['Date of joining', e.join], ['Accrual from', e.from]] as const) {
    if (!DATE_RE.test(v)) return `${label} is not a valid date.`;
  }
  if (e.last && !DATE_RE.test(e.last)) return 'Last working day is not a valid date.';
  if (!(e.full >= 0) || !(e.basic >= 0)) return 'Salaries must be zero or more.';
  if (e.basic > e.full) return 'Basic salary cannot be more than the full salary.';
  if (e.last && e.last < e.from) return 'Last working day is before the accrual start.';
  for (const b of e.breaks) {
    if (!DATE_RE.test(b.from) || !DATE_RE.test(b.to)) return 'Each no-allowance period needs both dates.';
    if (b.to < b.from) return 'A no-allowance period ends before it starts.';
  }
  return null;
}

export async function saveStaffEntEmployee(input: EmployeeInput): Promise<Result<{ id: string }>> {
  try {
    await requireTab('employees');
    const err = validateEmployee(input);
    if (err) return { success: false, error: err };
    const row = {
      CODE: input.code.trim(),
      NAME: input.name.trim(),
      DEPARTMENT: input.dept,
      JOIN_DATE: input.join,
      FULL_SALARY: input.full,
      BASIC_SALARY: input.basic,
      ACCRUAL_FROM: input.from,
      LAST_DAY: input.last || null,
      NOTES: input.notes.trim() || null,
    };
    const full = { ...row, LEAVE_BREAKS: input.breaks.map((b) => ({ from: b.from, to: b.to, note: b.note.trim() })) };
    const db = getSupabaseAdmin();
    if (input.id) {
      let { data, error } = await db.from(EMPLOYEES).update(full).eq('ID', input.id).select('ID');
      if (missingBreaks(error)) {
        if (input.breaks.length) return { success: false, error: BREAKS_SQL };
        ({ data, error } = await db.from(EMPLOYEES).update(row).eq('ID', input.id).select('ID'));
      }
      if (error) return { success: false, error: error.message };
      if (!data || data.length === 0) return { success: false, error: 'Not saved: the employee was not found.' };
      return { success: true, id: input.id };
    }
    let { data, error } = await db.from(EMPLOYEES).insert(full).select('ID').single();
    if (missingBreaks(error)) {
      if (input.breaks.length) return { success: false, error: BREAKS_SQL };
      ({ data, error } = await db.from(EMPLOYEES).insert(row).select('ID').single());
    }
    if (error) return { success: false, error: error.message.includes('duplicate') ? 'This employee code already exists.' : error.message };
    return { success: true, id: String((data as any).ID) };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Could not save.' };
  }
}

export async function deleteStaffEntEmployee(id: string): Promise<Result> {
  try {
    await requireTab('employees');
    const { data, error } = await getSupabaseAdmin().from(EMPLOYEES).delete().eq('ID', id).select('ID');
    if (error) return { success: false, error: error.message };
    if (!data || data.length === 0) return { success: false, error: 'Not deleted: the employee was not found.' };
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Could not delete.' };
  }
}

export async function saveStaffEntSettings(s: StaffEntSettings): Promise<Result> {
  try {
    await requireTab('employees');
    if (!(s.leaveDays > 0) || !(s.daysBasis > 0) || !(s.gratuityDays > 0) || !(s.gratuityDivisor > 0)) return { success: false, error: 'All values must be more than zero.' };
    if (!DATE_RE.test(s.companyStart)) return { success: false, error: 'Company start is not a valid date.' };
    const { error } = await getSupabaseAdmin().from(SETTINGS).upsert({
      ID: 1,
      LEAVE_DAYS: s.leaveDays,
      DAYS_BASIS: s.daysBasis,
      GRATUITY_DAYS: s.gratuityDays,
      GRATUITY_DIVISOR: s.gratuityDivisor,
      COMPANY_START: s.companyStart,
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Could not save.' };
  }
}
