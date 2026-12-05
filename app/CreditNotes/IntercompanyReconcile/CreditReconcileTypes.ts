// Intercompany Reconcile (Credit Notes module): one card per month with that month's notes.

export type CreditReconcileSystem = 'credit-notes';
export const RECONCILE_TAB_ID = 'intercompany';

export interface CreditReconcileNote {
  kind: 'credit';
  ID: string; // DN-2026-001 / CN-2026-001
  NOTE_DATE: string; // yyyy-mm-dd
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
    const key = String(n.NOTE_DATE || '').slice(0, 7);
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
