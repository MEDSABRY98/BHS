// GRV Without Receiving form: a customer's GRVs that were not received — customer, salesperson,
// and per line: date, branch no., branch name, reference, value. Saved forms go to the shared forms archive (DATA = GrvWithoutReceiving).

export const GRV_WITHOUT_RECEIVING_FORM_ID = 'grv-without-receiving';

export interface GrvLine {
  DATE: string; // yyyy-mm-dd
  BRANCH_NO: string;
  BRANCH_NAME?: string; // optional (missing on forms saved before it was added)
  REFERENCE: string;
  VALUE: number; // AED
}

export interface GrvWithoutReceiving {
  DATE: string; // yyyy-mm-dd — date of the form
  /** reconcile period, free text (e.g. "Nov 2026" or "01/11/2026 - 30/11/2026") */
  PERIOD?: string;
  /** older forms: the period as two dates (yyyy-mm-dd) */
  PERIOD_FROM?: string;
  PERIOD_TO?: string;
  CUSTOMER_NAME: string;
  SALESPERSON_NAME: string;
  LINES: GrvLine[];
}

/** "01/11/2026 - 30/11/2026" ('' when no period) */
export function periodLabel(from?: string, to?: string): string {
  const f = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : '');
  const a = f(from);
  const b = f(to);
  return a && b ? (a === b ? a : `${a} - ${b}`) : a || b;
}

/** the period shown on the PDF: the text, or the two dates of an older form */
export const periodText = (f: { PERIOD?: string; PERIOD_FROM?: string; PERIOD_TO?: string }) =>
  (f.PERIOD || '').trim() || periodLabel(f.PERIOD_FROM, f.PERIOD_TO);

/** The GRV lines in date order (oldest first, same date keeps its order, lines without a date last). */
export const sortByDate = <T extends { DATE?: string; date?: string }>(lines: T[]): T[] => {
  const d = (l: T) => (l.DATE ?? l.date ?? '') || '9999-99-99';
  return lines.map((l, i) => ({ l, i })).sort((a, b) => d(a.l).localeCompare(d(b.l)) || a.i - b.i).map((x) => x.l);
};

export const linesTotal = (lines: { VALUE: number }[]) => Math.round(lines.reduce((s, l) => s + (Number(l.VALUE) || 0), 0) * 100) / 100;
