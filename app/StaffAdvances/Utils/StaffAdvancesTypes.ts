// Shared (client + server safe) types and helpers for Staff Advances.

export const STAFF_ADVANCES_SYSTEM_ID = 'staff-advances';

export type StaffAdvancesTabId = 'summary' | 'payments' | 'entry';

export interface StaffAdvancesPermissions {
  tabs: StaffAdvancesTabId[];
  admin: boolean;
}

export const CATEGORIES = [
  'TRAFFIC FINE',
  'TRAFFIC FINE TRANSFER',
  'SALARY ADVANCE',
  'CUSTOMER INVOICE',
  'TELECOM CHARGES',
  'VEHICLE REPAIR',
  'MEDICAL INSURANCE',
  'VISA CHARGES',
  'EXPENSE ON ACCOUNT',
  'PERFORMANCE PENALTY',
  'REFUNDABLE DEDUCTION',
  'OPENING BALANCE',
  'ACCRUED SALARY',
  'COMMISSION',
  'OVERTIME',
  'SALARY DEDUCTION',
  'OTHER',
];

/** One charge on an employee (negative amount = credit). */
export interface AdvLine {
  id: string;
  employee: string;
  date: string; // yyyy-mm-dd
  reference: string;
  category: string;
  description: string;
  amount: number;
  paid: number; // sum of the payments settled on this line
  open: number; // amount - paid
  credit?: boolean; // not a stored line: money paid on a line that was deleted (open is negative)
}

export interface AdvAllocation {
  lineId: string;
  amount: number;
  date: string;
  reference: string;
  category: string;
  description: string;
}

export interface AdvPayment {
  id: string;
  no: number;
  date: string;
  employee: string;
  total: number;
  note: string;
  createdByName: string;
  allocations: AdvAllocation[];
}

export interface AdvData {
  lines: AdvLine[];
  payments: AdvPayment[];
}

export interface AdvLineInput {
  employee: string;
  date: string;
  reference: string;
  category: string;
  description: string;
  amount: number;
}

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
export const money = (n: number) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const isZero = (n: number) => Math.abs(n) < 0.005;
export const fmtDate = (iso: string) => {
  const [y, m, d] = String(iso || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

/** Oldest first; lines with no date go last. */
export const byOldest = (a: { date: string; id: string }, b: { date: string; id: string }) => {
  if (!a.date !== !b.date) return a.date ? -1 : 1;
  return a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
};

/** Spreads a payment over open lines (already oldest first). Each line takes up to what is open; anything above the total lands on the last line as a credit. */
export function allocateOldestFirst(lines: { id: string; open: number }[], amount: number): { lineId: string; amount: number }[] {
  const out: { lineId: string; amount: number }[] = [];
  let left = round2(amount);
  lines.forEach((l, i) => {
    if (left <= 0.004) return;
    const part = i === lines.length - 1 ? left : Math.min(left, l.open);
    out.push({ lineId: l.id, amount: round2(part) });
    left = round2(left - part);
  });
  return out;
}

export interface PaymentImportRow {
  row: number; // row number in the file
  employee: string;
  date: string;
  note: string;
  amount: number;
}
