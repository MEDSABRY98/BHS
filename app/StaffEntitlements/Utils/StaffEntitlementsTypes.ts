// Shared (client + server safe) types and the accrual engine for Staff Entitlements.
// Monthly accrual of annual leave and end-of-service (EOSB), pro-rated by calendar days, exactly as the Excel model.

export const STAFF_ENT_SYSTEM_ID = 'staff-entitlements';

export type StaffEntTabId = 'summary' | 'accrual' | 'employees';

export interface StaffEntPermissions {
  tabs: StaffEntTabId[];
  admin: boolean;
}

export type Dept = 'G&A' | 'Operations';
export const DEPTS: Dept[] = ['G&A', 'Operations'];

/** A period (both dates included) with no leave allowance: it is taken out of the leave accrual only, not the EOSB. */
export interface LeaveBreak {
  from: string; // yyyy-mm-dd
  to: string; // yyyy-mm-dd
  note: string;
}

export interface StaffEmployee {
  id: string;
  code: string;
  name: string;
  dept: Dept;
  join: string; // yyyy-mm-dd
  full: number; // full monthly salary
  basic: number; // basic monthly salary
  from: string; // accrual from (yyyy-mm-dd)
  last: string; // last working day (yyyy-mm-dd); empty = still working
  notes: string;
  breaks: LeaveBreak[];
}

export interface StaffEntSettings {
  leaveDays: number; // leave days per year
  daysBasis: number; // basis for the leave daily rate (salary x 12 / basis)
  gratuityDays: number; // EOSB days per year
  gratuityDivisor: number; // EOSB daily wage = basic / divisor
  companyStart: string; // nothing accrues before this date
}

export interface StaffEntData {
  employees: StaffEmployee[];
  settings: StaffEntSettings;
  breaksReady: boolean; // false until the LEAVE_BREAKS column exists in the database
}

export const DEFAULT_SETTINGS: StaffEntSettings = {
  leaveDays: 30,
  daysBasis: 365,
  gratuityDays: 21,
  gratuityDivisor: 30,
  companyStart: '2026-09-01',
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtDate = (d: string) => (d ? d.split('-').reverse().join('/') : '');

const dayNo = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};

/** 'yyyy-mm' list from..to inclusive. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (ym: string) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Days of the month the employee is in service, and how many of them carry no leave allowance. */
export function monthDays(e: StaffEmployee, ym: string, s: StaffEntSettings): { dim: number; days: number; off: number } {
  const [y, m] = ym.split('-').map(Number);
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const first = dayNo(`${ym}-01`);
  const end = dayNo(`${ym}-${String(dim).padStart(2, '0')}`);
  const start = Math.max(first, dayNo(e.join), dayNo(e.from), dayNo(s.companyStart));
  const stop = Math.min(end, e.last ? dayNo(e.last) : end);
  const breaks = e.breaks.map((b) => [dayNo(b.from), dayNo(b.to)]);
  let off = 0;
  // day by day, so overlapping periods are not counted twice
  for (let d = start; d <= stop; d++) if (breaks.some(([f, t]) => d >= f && d <= t)) off++;
  return { dim, days: Math.max(0, stop - start + 1), off };
}

export interface MonthAccrual {
  share: number; // share of the month in service (0..1)
  dim: number;
  days: number;
  off: number; // days with no leave allowance
  leave: number; // annual leave on the full salary
  eosb: number; // end of service on the basic salary
}

export function accrueMonth(e: StaffEmployee, ym: string, s: StaffEntSettings): MonthAccrual {
  const { dim, days, off } = monthDays(e, ym, s);
  const share = days / dim;
  return {
    share,
    dim,
    days,
    off,
    leave: round2(((e.full * 12) / s.daysBasis) * (s.leaveDays / 12) * ((days - off) / dim)),
    eosb: round2((e.basic / s.gratuityDivisor) * (s.gratuityDays / 12) * share),
  };
}

export type Measure = 'leave' | 'eosb' | 'total';

export interface Split3 {
  total: number;
  ga: number;
  ops: number;
}
export interface MonthTotals {
  month: string;
  count: number;
  leave: Split3;
  eosb: Split3;
  total: Split3; // leave + EOSB
}
const zero = (): Split3 => ({ total: 0, ga: 0, ops: 0 });
const add = (t: Split3, dept: Dept, v: number) => {
  t.total = round2(t.total + v);
  if (dept === 'G&A') t.ga = round2(t.ga + v);
  else t.ops = round2(t.ops + v);
};

export function totalsFor(employees: StaffEmployee[], months: string[], s: StaffEntSettings): MonthTotals[] {
  return months.map((month) => {
    const t: MonthTotals = { month, count: 0, leave: zero(), eosb: zero(), total: zero() };
    for (const e of employees) {
      const a = accrueMonth(e, month, s);
      if (a.share > 0) t.count++;
      add(t.leave, e.dept, a.leave);
      add(t.eosb, e.dept, a.eosb);
      add(t.total, e.dept, round2(a.leave + a.eosb));
    }
    return t;
  });
}

/** The monthly totals grouped per calendar year (month holds the year; count = the most employees accruing in one month of it). */
export function yearTotals(rows: MonthTotals[]): MonthTotals[] {
  const out = new Map<string, MonthTotals>();
  for (const r of rows) {
    const y = r.month.slice(0, 4);
    const t = out.get(y) || { month: y, count: 0, leave: zero(), eosb: zero(), total: zero() };
    t.count = Math.max(t.count, r.count);
    t.leave = sumSplit([t.leave, r.leave]);
    t.eosb = sumSplit([t.eosb, r.eosb]);
    t.total = sumSplit([t.total, r.total]);
    out.set(y, t);
  }
  return [...out.values()].sort((a, b) => a.month.localeCompare(b.month));
}

export function sumSplit(rows: Split3[]): Split3 {
  const out = zero();
  for (const r of rows) {
    out.total = round2(out.total + r.total);
    out.ga = round2(out.ga + r.ga);
    out.ops = round2(out.ops + r.ops);
  }
  return out;
}

export const MEASURE_LABEL: Record<Measure, string> = {
  leave: 'Annual Leave',
  eosb: 'End of Service',
  total: 'Total Entitlement',
};

export const measureOf = (a: MonthAccrual, m: Measure) => (m === 'total' ? round2(a.leave + a.eosb) : a[m]);
