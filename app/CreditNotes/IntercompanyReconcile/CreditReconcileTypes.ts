// Intercompany Reconcile (Credit Notes module): one card per month with that month's notes.

export const RECONCILE_TAB_ID = 'intercompany';

export interface CreditReconcileNote {
  kind: 'credit';
  ID: string; // DN-2026-001 / CN-2026-001
  NOTE_DATE: string; // yyyy-mm-dd
  PERIOD: string; // yyyy-mm: the month card the note goes to
  TOTAL: number;
  LINES: { description: string; amount: number }[];
}

export interface CreditReconcileMonth {
  key: string; // yyyy-mm
  label: string; // September 2026
  notes: CreditReconcileNote[];
  total: number;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export const money = (n: number) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function monthLabel(key: string): string {
  const [y, m] = key.split('-');
  return MONTHS[Number(m) - 1] ? `${MONTHS[Number(m) - 1]} ${y}` : key;
}

/** Groups the notes by month, newest month first. */
export function groupByMonth(notes: CreditReconcileNote[]): CreditReconcileMonth[] {
  const map = new Map<string, CreditReconcileMonth>();
  for (const n of notes) {
    const key = String(n.PERIOD || n.NOTE_DATE || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(key)) continue;
    let g = map.get(key);
    if (!g) {
      g = { key, label: monthLabel(key), notes: [], total: 0 };
      map.set(key, g);
    }
    g.notes.push(n);
  }
  const byDate = (a: CreditReconcileNote, b: CreditReconcileNote) => (a.NOTE_DATE !== b.NOTE_DATE ? (a.NOTE_DATE < b.NOTE_DATE ? -1 : 1) : a.ID.localeCompare(b.ID, undefined, { numeric: true }));
  return Array.from(map.values())
    .map((g) => {
      g.notes.sort(byDate);
      g.total = round2(g.notes.reduce((s, n) => s + n.TOTAL, 0));
      return g;
    })
    .sort((a, b) => (a.key < b.key ? 1 : -1));
}

/** Opening balance lines (description starts with "OB #") are a separate account: they get their own card instead of a month. */
export const OB_KEY = 'opening-balance';
const OB_RE = /^\s*OB\s*#/i;

export function splitOpeningBalance(notes: CreditReconcileNote[]): { regular: CreditReconcileNote[]; ob: CreditReconcileNote[] } {
  const regular: CreditReconcileNote[] = [];
  const ob: CreditReconcileNote[] = [];
  for (const n of notes) {
    const obLines = n.LINES.filter((l) => OB_RE.test(l.description));
    if (obLines.length === 0) {
      regular.push(n);
      continue;
    }
    const rest = n.LINES.filter((l) => !OB_RE.test(l.description));
    ob.push({ ...n, LINES: obLines, TOTAL: round2(obLines.reduce((t, l) => t + l.amount, 0)) });
    if (rest.length) regular.push({ ...n, LINES: rest, TOTAL: round2(rest.reduce((t, l) => t + l.amount, 0)) });
  }
  return { regular, ob };
}

export function openingBalanceGroup(ob: CreditReconcileNote[]): CreditReconcileMonth | null {
  if (ob.length === 0) return null;
  const sorted = [...ob].sort((a, b) => (a.NOTE_DATE !== b.NOTE_DATE ? (a.NOTE_DATE < b.NOTE_DATE ? -1 : 1) : a.ID.localeCompare(b.ID, undefined, { numeric: true })));
  return { key: OB_KEY, label: 'Opening Balance', notes: sorted, total: round2(sorted.reduce((t, n) => t + n.TOTAL, 0)) };
}
