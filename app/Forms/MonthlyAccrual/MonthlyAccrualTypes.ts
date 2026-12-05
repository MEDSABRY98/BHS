// Monthly Accrual form: accrued expenses of a month (category, expense, amount). Saved forms go to the shared forms archive (DATA = MonthlyAccrual).

export const MONTHLY_ACCRUAL_FORM_ID = 'monthly-accrual';

export interface MonthlyAccrualRow {
  CATEGORY: string;
  EXPENSE: string;
  AMOUNT: number;
}

export interface MonthlyAccrual {
  MONTH: string; // yyyy-mm
  ROWS: MonthlyAccrualRow[];
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 2026-10 → "October 2026" */
export function monthLabel(ym: string): string {
  const [y, m] = String(ym || '').split('-');
  return y && m && MONTHS[Number(m) - 1] ? `${MONTHS[Number(m) - 1]} ${y}` : String(ym || '');
}

export const rowsTotal = (rows: MonthlyAccrualRow[]) => Math.round(rows.reduce((s, r) => s + (Number(r.AMOUNT) || 0), 0) * 100) / 100;
