// Ajman Reconciliation: matches the Ajman "Supplier Statement of Account" (PDF) with our own ledger (Excel), by month and
// type (Sale / Return / Discount), and lists what is missing on each side. Pure functions.
//
// Debit / Credit conventions are opposite in the two ledgers (a sale is Credit for Ajman, Debit for us), so the amount of
// a line is whichever of the two is not zero, and its TYPE decides the bucket.

export type MoveType = 'Sale' | 'Return' | 'Discount';

export interface LedgerRow {
  date: string;      // 4-Nov-25
  monthKey: string;  // 2025-11
  type: MoveType;
  ref: string;
  debit: number;
  credit: number;
}

export interface Mapping {
  dateCol: number;
  refCol: number;
  debitCol: number;
  creditCol: number;
  typeCol: number; // -1 = not used
}

export interface MonthTotals {
  Sale: number;
  Return: number;
  Discount: number;
}

export const TYPES: { key: MoveType; label: string }[] = [
  { key: 'Sale', label: 'Sales' },
  { key: 'Return', label: 'Returns' },
  { key: 'Discount', label: 'Discounts' },
];

/** two amounts that differ by less than this are the same */
export const TOLERANCE = 0.05;

const MONTH_NUMBER: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MONTH_NAME = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_SHORT = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function parseMoney(v: unknown): number {
  if (v === undefined || v === null) return 0;
  const s = String(v).replace(/,/g, '').replace(/[^\d.-]/g, '').trim();
  if (s === '' || s === '-') return 0;
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

const monthKeyOf = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_NAME[m]} ${y}`;
}

/** "4-Nov-25" → { y: 2025, m: 11, d: 4 } */
function parsePdfDate(tok: string): { key: string } | null {
  const m = tok.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2})$/);
  if (!m) return null;
  const mon = MONTH_NUMBER[m[2].toLowerCase()];
  if (!mon) return null;
  return { key: monthKeyOf(2000 + parseInt(m[3], 10), mon) };
}

type DateParts = { y: number; m: number; d: number; key: string };

/** the date cells of the ledger: Excel serial, dd-Mon-yy, dd/mm/yyyy, yyyy-mm-dd */
function parseLedgerDate(val: unknown, parseSerial: (n: number) => { y: number; m: number; d: number } | null): DateParts | null {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'number') {
    const d = parseSerial(val);
    if (d) return { y: d.y, m: d.m, d: d.d, key: monthKeyOf(d.y, d.m) };
  }
  const s = String(val).trim();
  let m = s.match(/^(\d{1,2})[-/]([A-Za-z]{3,})[-/](\d{2,4})$/);
  if (m) {
    const mon = MONTH_NUMBER[m[2].slice(0, 3).toLowerCase()];
    let y = parseInt(m[3], 10);
    if (y < 100) y += 2000;
    if (mon) return { y, m: mon, d: parseInt(m[1], 10), key: monthKeyOf(y, mon) };
  }
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    let y = parseInt(m[3], 10);
    if (y < 100) y += 2000;
    return { y, m: parseInt(m[2], 10), d: parseInt(m[1], 10), key: monthKeyOf(y, parseInt(m[2], 10)) };
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return { y: +m[1], m: +m[2], d: +m[3], key: monthKeyOf(+m[1], +m[2]) };
  const dt = new Date(s);
  if (!isNaN(dt.getTime())) return { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate(), key: monthKeyOf(dt.getFullYear(), dt.getMonth() + 1) };
  return null;
}

// ── the statement (PDF) ───────────────────────────────────────
// Every data row, after its words are joined: [ ... text ... ] DATE1 [business unit] DATE2 AMOUNT BALANCE.
// The single AMOUNT is a Credit for "Invoice" (Sale), a Debit for "Returns" (Return), and a Debit for the rest (rebates, price adjustments = Discount).
const SKIP_LINE = /Supplier Statement|AJMAN MARKETS COOPERATIVE|Payment Term|computer-generated|Run Date\s*:|Supplier No\s*:|Supplier Name\s*:|From Date\s*:|Dear Valued|Invoice\s+Number\s+Purchase|P\.O\s*BOX|TAX REGISTRATION|United Arab Emirates|Website\s*:|Email\s*:|www\./i;

export function extractStatementRows(lines: string[]): LedgerRow[] {
  const dateRe = /\d{1,2}-[A-Za-z]{3}-\d{2}/g;
  const out: LedgerRow[] = [];
  lines.forEach((line) => {
    if (SKIP_LINE.test(line)) return;
    const dates = line.match(dateRe);
    if (!dates || dates.length < 2) return;
    const date1 = dates[0];
    const date2 = dates[dates.length - 1];
    const i1 = line.indexOf(date1);
    const i2 = line.lastIndexOf(date2);
    if (i2 <= i1) return;

    const before = line.substring(0, i1).trim();
    const middle = line.substring(i1 + date1.length, i2).trim(); // business unit
    const after = line.substring(i2 + date2.length).trim();
    const nums = after.split(/\s+/).filter((t) => /^-?[\d,]+\.\d{2}$/.test(t));
    if (nums.length < 1) return;
    const amount = parseMoney(nums[0]);
    if (!amount) return;

    const tokens = before.split(/\s+/).filter(Boolean);
    let type: MoveType = 'Discount';
    let typeIdx = -1;
    for (let i = tokens.length - 1; i >= 0; i--) {
      const t = tokens[i].toLowerCase();
      if (t === 'invoice') {
        type = 'Sale';
        typeIdx = i;
        break;
      }
      if (t === 'returns') {
        type = 'Return';
        typeIdx = i;
        break;
      }
    }

    let ref = '';
    if (typeIdx >= 0) {
      // last token = document number, the one before = purchase order, the rest = invoice number text
      const idTokens = tokens.slice(0, typeIdx);
      if (idTokens.length >= 3) ref = idTokens.slice(0, idTokens.length - 2).join(' ');
      else if (idTokens.length > 0) ref = idTokens[idTokens.length - 1];
    } else if (tokens.length > 1 && /^\d+$/.test(tokens[tokens.length - 1])) {
      ref = tokens.slice(0, tokens.length - 1).join(' ');
    } else {
      ref = tokens.join(' ');
    }
    if (!ref) ref = middle || '(no reference)';

    const d1 = parsePdfDate(date1);
    if (!d1) return;
    out.push({ date: date1, monthKey: d1.key, type, ref, debit: type === 'Sale' ? 0 : amount, credit: type === 'Sale' ? amount : 0 });
  });
  return out;
}

// ── the ledger (Excel) ────────────────────────────────────────
const guessColumn = (headers: unknown[], keywords: string[]): number =>
  headers.findIndex((h) => keywords.some((k) => String(h || '').toLowerCase().includes(k)));

export function guessMapping(headers: unknown[]): Mapping {
  const at = (keys: string[], fallback: number) => {
    const i = guessColumn(headers, keys);
    return i >= 0 ? i : fallback;
  };
  return {
    dateCol: at(['date', 'تاريخ'], 0),
    refCol: at(['invoice', 'ref', 'number', 'رقم', 'فاتورة', 'مرجع'], 0),
    debitCol: at(['debit', 'مدين'], 0),
    creditCol: at(['credit', 'دائن'], 0),
    typeCol: guessColumn(headers, ['type', 'نوع', 'حركة']),
  };
}

function classifyLedgerRef(ref: string, hasDebit: boolean, hasCredit: boolean, typeCell: unknown): MoveType {
  if (typeCell) {
    const t = String(typeCell).toLowerCase();
    if (t.includes('return') || t.includes('مرتجع')) return 'Return';
    if (t.includes('discount') || t.includes('خصم') || t.includes('jv') || t.includes('rebate')) return 'Discount';
    if (t.includes('sale') || t.includes('invoice') || t.includes('بيع') || t.includes('فاتورة')) return 'Sale';
  }
  const r = String(ref || '').toUpperCase();
  if (r.startsWith('R') && /SAL/.test(r)) return 'Return';
  if (r.startsWith('JV') || r.includes('REBATE') || r.includes('REB') || /^PRICE/.test(r)) return 'Discount';
  if (hasCredit && !hasDebit) return 'Sale';
  if (hasDebit && !hasCredit) return 'Return';
  return hasCredit ? 'Sale' : 'Discount';
}

export async function extractLedgerRows(rows: unknown[][], map: Mapping): Promise<LedgerRow[]> {
  const XLSX = await import('xlsx');
  const serial = (n: number) => XLSX.SSF.parse_date_code(n);
  const out: LedgerRow[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((c) => c === '' || c === null || c === undefined)) continue;
    const d = parseLedgerDate(row[map.dateCol], serial);
    if (!d) continue;
    const debit = parseMoney(row[map.debitCol]);
    const credit = parseMoney(row[map.creditCol]);
    if (!debit && !credit) continue;
    const ref = row[map.refCol] !== undefined ? String(row[map.refCol]).trim() : '';
    const typeCell = map.typeCol >= 0 ? row[map.typeCol] : null;
    out.push({
      date: `${d.d}-${MONTH_SHORT[d.m]}-${String(d.y).slice(2)}`,
      monthKey: d.key,
      type: classifyLedgerRef(ref, debit > 0, credit > 0, typeCell),
      ref: ref || '(no reference)',
      debit,
      credit,
    });
  }
  return out;
}

// ── matching ──────────────────────────────────────────────────
export const amountOf = (r: LedgerRow): number => (r.debit ? r.debit : r.credit ? r.credit : 0);

export function totalsByMonth(rows: LedgerRow[]): Record<string, MonthTotals> {
  const agg: Record<string, MonthTotals> = {};
  rows.forEach((r) => {
    const a = (agg[r.monthKey] ||= { Sale: 0, Return: 0, Discount: 0 });
    a[r.type] += amountOf(r);
  });
  return agg;
}

export const allMonths = (a: LedgerRow[], b: LedgerRow[]): string[] => [...new Set([...a, ...b].map((r) => r.monthKey))].sort();

/** each statement line takes the first unused ledger line of the same type with the same amount; what is left is the difference */
export function findUnmatched(statement: LedgerRow[], ledger: LedgerRow[], type: MoveType) {
  const p = statement.filter((r) => r.type === type);
  const e = ledger.filter((r) => r.type === type);
  const used = new Set<number>();
  const missingInLedger: LedgerRow[] = [];
  p.forEach((pr) => {
    const amt = amountOf(pr);
    const idx = e.findIndex((er, i) => !used.has(i) && Math.abs(amountOf(er) - amt) <= TOLERANCE);
    if (idx >= 0) used.add(idx);
    else missingInLedger.push(pr);
  });
  return { missingInLedger, missingInStatement: e.filter((_, i) => !used.has(i)) };
}

export function detailRecords(rows: LedgerRow[]): Record<string, unknown>[] {
  return rows.map((r) => ({ Date: r.date, Type: r.type, 'Invoice Number': r.ref, Debit: r.debit || 0, Credit: r.credit || 0 }));
}
