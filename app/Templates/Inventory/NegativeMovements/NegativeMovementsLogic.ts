// Negative Movements: from the stock move lines of ONE product, the running balance of the chosen warehouse
// locations and the movements that made it negative. Pure functions.

export interface Move {
  date: Date;
  ref: string;
  from: string;
  to: string;
  qty: number;
}

export interface ComputedMove extends Move {
  signed: number;
  type: 'in' | 'out' | 'other';
  balance: number;
}

export interface ParsedMoves {
  moves: Move[];
  /** locations, the most used first */
  locations: string[];
  /** the first location that is not a generic partner / virtual bucket: the likely warehouse */
  preferred: string | null;
}

export interface Balance {
  rows: ComputedMove[];
  balance: number;
  totalIn: number;
  totalOut: number;
  negative: ComputedMove[];
}

const GENERIC = ['Partners/Vendors', 'Partners/Customers', 'Virtual Locations/Production'];
const EPS = 0.001;

async function toDate(v: any): Promise<Date | null> {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === 'number') {
    const XLSX = await import('xlsx');
    const d = XLSX.SSF.parse_date_code(v);
    return new Date(d.y, d.m - 1, d.d, d.H || 0, d.M || 0, d.S || 0);
  }
  if (typeof v === 'string') {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

export async function parseMoves(json: Record<string, any>[]): Promise<ParsedMoves> {
  const moves: Move[] = [];
  for (const r of json) {
    const ref = r['Reference'];
    const qty = r['Quantity'];
    if (!ref || qty === null || qty === undefined || qty === '') continue; // title / summary lines
    const date = await toDate(r['Date']);
    if (!date) continue;
    moves.push({ date, ref: String(ref), from: String(r['From'] || '').trim(), to: String(r['To'] || '').trim(), qty: Number(qty) });
  }
  if (!moves.length) throw new Error('No movement lines were found. The file needs: Date, Reference, From, To, Quantity.');
  moves.sort((a, b) => a.date.getTime() - b.date.getTime());

  const freq: Record<string, number> = {};
  moves.forEach((m) => {
    if (m.from) freq[m.from] = (freq[m.from] || 0) + 1;
    if (m.to) freq[m.to] = (freq[m.to] || 0) + 1;
  });
  const locations = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
  return { moves, locations, preferred: locations.find((l) => !GENERIC.includes(l)) ?? locations[0] ?? null };
}

export function computeBalance(moves: Move[], selected: Set<string>): Balance {
  let balance = 0;
  let totalIn = 0;
  let totalOut = 0;
  const rows: ComputedMove[] = moves.map((r) => {
    const toSel = selected.has(r.to);
    const fromSel = selected.has(r.from);
    let signed = 0;
    let type: ComputedMove['type'] = 'other';
    if (toSel && fromSel) {
      // between two selected locations: no net effect
    } else if (toSel) {
      signed = r.qty;
      type = 'in';
      totalIn += r.qty;
    } else if (fromSel) {
      signed = -r.qty;
      type = 'out';
      totalOut += r.qty;
    }
    balance += signed;
    return { ...r, signed, type, balance };
  });
  return { rows, balance, totalIn, totalOut, negative: rows.filter((r) => r.balance < -EPS) };
}

export const isNegative = (balance: number): boolean => balance < -EPS;

export const fmtQty = (n: number): string => Number(n).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export function fmtDateTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
