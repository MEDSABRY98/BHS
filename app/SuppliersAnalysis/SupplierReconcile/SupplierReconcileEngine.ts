// Supplier Statement Reconciliation — reading a statement (PDF / Excel / CSV / pasted lines) and matching it against ours.
// Everything runs in the browser; nothing is uploaded.

export interface Txn {
  date: string; // yyyy-mm-dd
  amount: number; // + = we owe the supplier more / - = return or payment (same sign rule on both sides)
  refs: string[];
  ref: string;
  num: string; // our internal entry number (BILL/..., RBILL/...)
  used?: boolean;
}

export type PairType = 'ok' | 'diff' | 'amount';
export interface Pair {
  s: Txn;
  o: Txn;
  type: PairType;
}

export interface ReconcileOptions {
  from: string;
  to: string;
  tol: number;
  window: number;
}

export interface ReconcileResult {
  period: string;
  totals: { supplier: number; mine: number; difference: number };
  breakdown: { label: string; value: number }[];
  onlyS: Txn[];
  onlyO: Txn[];
  diffs: Pair[];
  amountOnly: Pair[];
  matched: Pair[];
}

interface Cell {
  s: string;
  x1: number; // right edge (amounts are right-aligned under their column heading)
}

interface Line {
  page: number;
  y: number | null;
  text: string;
  cells?: Cell[]; // PDF only: the words of the line with their positions
}

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const DATE = /(?<![\w/-])(\d{1,2})[-/ .](\d{1,2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/ .](\d{4}|\d{2})(?![\w/])/i;
const MONEY = /(?<![\w./])\(?-?(?:\d{1,3}(?:,\d{2,3})+|\d+)\.\d{1,3}\)?(?![\w/]|\.\d)(\s*(?:Dr|Cr)\b)?/gi;
const INTERNAL = /^R?BIL[L0O]?\//i;

function iso(s: string): string | null {
  const m = String(s).match(DATE);
  if (!m) {
    const i = String(s).match(/(20\d\d)-(\d\d)-(\d\d)/);
    return i ? i[0] : null;
  }
  const d = +m[1];
  const mo = isNaN(Number(m[2])) ? MON[m[2].slice(0, 3).toLowerCase()] : +m[2];
  let y = +m[3];
  if (y < 100) y += 2000;
  if (!mo || mo > 12 || d > 31 || d < 1) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function money(t: string): { v: number; neg: boolean; i: number; raw: string }[] {
  return [...t.matchAll(MONEY)].map((m) => {
    const v = parseFloat(m[0].replace(/[^\d.]/g, ''));
    const neg = /^[(-]/.test(m[0]) || /cr$/i.test(m[0]);
    return { v, neg, i: m.index || 0, raw: m[0].replace(/[()\s]|-|Dr|Cr/gi, '') };
  });
}

// a reference: 3+ digits in a row (INV-257853), or a code with letters and 3+ digits in all (credit note PK-26-50)
const isRefTok = (t: string) => !DATE.test(t) && !/^\d+\.\d+$/.test(t) && (/\d{3}/.test(t) || (/[A-Za-z]/.test(t) && /[-/]/.test(t) && (t.match(/\d/g) || []).length >= 3));
const tokens = (s: string) =>
  s
    .split(/[\s,;:#~()[\]&]+/)
    .map((x) => x.replace(/^[-/.]+|[-/.]+$/g, ''))
    .filter(Boolean);

/** lines of text → transactions. own = our statement (credit-positive logic and wrapped reference lines) */
function parseLines(lines: Line[], own: boolean): Txn[] {
  const headLine = lines.find((l) => /debit/i.test(l.text) && /credit/i.test(l.text));
  const head = headLine?.text;
  const dc = head ? (head.search(/debit/i) < head.search(/credit/i) ? 1 : -1) : 0;
  // PDF: where the Debit and Credit headings end, to tell which column a lone amount sits in
  const debitX = headLine?.cells?.find((c) => /^debit$/i.test(c.s))?.x1;
  const creditX = headLine?.cells?.find((c) => /^credit$/i.test(c.s))?.x1;
  const rows: { date: string; amount: number; refs: string[]; y: number | null; page: number; extra: string[] }[] = [];
  const loose: Line[] = [];
  for (const l of lines) {
    const d = iso(l.text);
    const m = money(l.text);
    if (!d || !m.length) {
      if (!d && !m.length) loose.push(l);
      continue;
    }
    let amt: number;
    if (dc && m.length === 1 && l.cells && debitX != null && creditX != null && m[0].v !== 0) {
      // a single amount: its column decides (debit = what we owe, credit = returns / payments)
      const cell = l.cells.find((c) => c.s.replace(/[()\s]|-|Dr|Cr/gi, '').includes(m[0].raw));
      if (cell) {
        const inDebit = Math.abs(cell.x1 - debitX) <= Math.abs(cell.x1 - creditX);
        const v = m[0].v * (m[0].neg ? -1 : 1);
        amt = (inDebit ? v : -v) * (own ? -1 : 1);
      } else {
        const f = m[0];
        amt = f.neg ? -f.v : f.v;
      }
    } else if (dc && m.length >= 2) {
      const debit = dc > 0 ? m[0] : m[1];
      const credit = dc > 0 ? m[1] : m[0];
      amt = own ? credit.v * (credit.neg ? -1 : 1) - debit.v * (debit.neg ? -1 : 1) : debit.v * (debit.neg ? -1 : 1) - credit.v * (credit.neg ? -1 : 1);
    } else {
      const f = m.find((x) => x.v !== 0);
      if (!f) continue;
      amt = f.neg ? -f.v : f.v;
    }
    if (!amt) continue;
    const before = l.text
      .slice(0, m[0].i)
      .replace(new RegExp(DATE.source, 'gi'), ' ')
      // a reference cut in two by the layout: "PK-26-  153" / "PK-26  -153"
      .replace(/([A-Za-z0-9])([-/])\s{1,3}(?=[A-Za-z0-9])/g, '$1$2')
      .replace(/([A-Za-z0-9])\s{1,3}([-/])(?=[A-Za-z0-9])/g, '$1$2');
    const refs = tokens(before).filter(isRefTok);
    if (!refs.length) {
      // a short voucher number after the document type: "Credit Note  67"
      const note = before.match(/(?:credit|debit)\s*note\s+([A-Za-z0-9/-]+)/i);
      if (note) refs.push(note[1]);
    }
    rows.push({ date: d, amount: Math.round(amt * 1000) / 1000, refs, y: l.y, page: l.page, extra: [] });
  }
  if (own) {
    for (const l of loose) {
      // wrapped reference lines
      const t = tokens(l.text).filter((x) => isRefTok(x) && /[A-Za-z]/.test(x));
      if (!t.length || l.y == null) continue;
      let best: (typeof rows)[number] | null = null;
      let bd = 17;
      for (const r of rows) {
        if (r.page === l.page && r.y != null && Math.abs(r.y - l.y) < bd) {
          bd = Math.abs(r.y - l.y);
          best = r;
        }
      }
      if (best) best.extra.push(...t);
    }
  }
  return rows.map((r) => {
    let all = [...r.refs, ...r.extra];
    let num = '';
    if (own) {
      num = all.find((x) => INTERNAL.test(x)) || '';
      all = all.filter((x) => !INTERNAL.test(x));
    }
    return { date: r.date, amount: r.amount, refs: all, ref: all[0] || num, num };
  });
}

function refKey(ref: string) {
  const s = String(ref).toUpperCase();
  const g = s.match(/\d+/g);
  if (!g) return null;
  let n = g[g.length - 1];
  if (g.length > 1 && /^20\d\d$/.test(n)) n = g[g.length - 2];
  return { p: (s.match(/[A-Z]{2}/) || [''])[0], n: n.replace(/^0+/, '') };
}

const norm = (x: string) => String(x).toUpperCase().replace(/[^A-Z0-9]/g, '');

function sameRef(a: Txn, b: Txn): boolean {
  // the very same reference on both sides (also short ones, e.g. a credit note PK-26-50)
  for (const x of a.refs) for (const y of b.refs) if (norm(x).length >= 5 && norm(x) === norm(y)) return true;
  if (b.num && a.refs.some((x) => x.toUpperCase().endsWith(b.num.toUpperCase()))) return true;
  for (const x of a.refs)
    for (const y of b.refs) {
      if (/^P0?\d{4}$/i.test(x) || /^P[O0]\d+$/i.test(y)) continue;
      const k = refKey(x);
      const q = refKey(y);
      if (k && q && k.n === q.n && k.n.length >= 3 && (!k.p || !q.p || k.p === q.p)) return true;
    }
  return false;
}

const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

export const dmy = (d: string) => String(d || '').split('-').reverse().join('/');

export function reconcile(sup: Txn[], own: Txn[], opt: ReconcileOptions): ReconcileResult {
  const { from, to, tol, window } = opt;
  const inP = (r: Txn) => (!from || r.date >= from) && (!to || r.date <= to);
  const S = sup.map((r) => ({ ...r, used: false }));
  const O = own.map((r) => ({ ...r, used: false }));
  const pairs: Pair[] = [];
  const pass = (ok: (s: Txn, o: Txn) => boolean, type: PairType, after?: (s: Txn, o: Txn) => void) => {
    const c: [Txn, Txn, number, number][] = [];
    for (const s of S) for (const o of O) if ((inP(s) || inP(o)) && ok(s, o)) c.push([s, o, Math.abs(s.amount - o.amount), days(s.date, o.date)]);
    c.sort((a, b) => a[2] - b[2] || a[3] - b[3]);
    for (const [s, o] of c)
      if (!s.used && !o.used) {
        s.used = o.used = true;
        after?.(s, o);
        pairs.push({ s, o, type });
      }
  };
  const eq = (s: Txn, o: Txn) => Math.abs(s.amount - o.amount) <= tol + 1e-9;
  pass((s, o) => eq(s, o) && sameRef(s, o), 'ok');
  pass((s, o) => sameRef(s, o) && s.amount * o.amount > 0 && Math.abs(s.amount - o.amount) <= Math.max(5, Math.abs(s.amount) * 0.1), 'diff');
  // the same document on both sides (the supplier writes our own number, e.g. 67/RBILL/2026/11/0002) with the same value but the opposite sign:
  // a return the supplier shows as a positive line. It is registered on both sides, so it is matched, and read with our sign so the totals stay right
  pass(
    (s, o) => sameRef(s, o) && s.amount * o.amount < 0 && Math.abs(Math.abs(s.amount) - Math.abs(o.amount)) <= tol + 1e-9,
    'ok',
    (s, o) => {
      s.amount = (o.amount < 0 ? -1 : 1) * Math.abs(s.amount);
    },
  );
  // returns: the supplier uses its own credit-note numbers, so the exact amount is the match
  const ret = (s: Txn, o: Txn) => s.amount < 0 && !o.refs.length;
  pass((s, o) => eq(s, o) && ret(s, o) && days(s.date, o.date) <= Math.max(window, 60), 'ok');
  pass((s, o) => eq(s, o) && days(s.date, o.date) <= window, 'amount');
  pass((s, o) => sameRef(s, o) && s.amount * o.amount > 0, 'diff');
  // the same exact amount a few weeks apart (our entry may group several supplier invoices and be dated later): listed with the amount-only matches for review
  pass((s, o) => eq(s, o) && days(s.date, o.date) <= Math.max(window, 31), 'amount');

  const onlyS = S.filter((r) => !r.used && inP(r));
  const onlyO = O.filter((r) => !r.used && inP(r));
  const sum = (a: Txn[]) => a.reduce((t, x) => t + x.amount, 0);
  const supplier = sum(S.filter(inP)); // after the sign of the returns above was read the way ours has it
  const mine = sum(own.filter(inP));
  const cross = pairs.reduce((t, p) => t + (inP(p.s) ? p.s.amount : 0) - (inP(p.o) ? p.o.amount : 0) - (inP(p.s) && inP(p.o) ? p.s.amount - p.o.amount : 0), 0);
  const byType = (t: PairType) => pairs.filter((p) => p.type === t).sort((a, b) => a.s.date.localeCompare(b.s.date));
  const diffs = byType('diff');
  const amountOnly = byType('amount');
  const matched = byType('ok');
  const dsum = diffs.concat(amountOnly, matched).filter((p) => inP(p.s) && inP(p.o)).reduce((t, p) => t + p.s.amount - p.o.amount, 0);
  return {
    period: `${from ? dmy(from) : 'Start'} - ${to ? dmy(to) : 'End'}`,
    totals: { supplier, mine, difference: supplier - mine },
    breakdown: [
      { label: 'Supplier only', value: sum(onlyS) },
      { label: 'Ours only (sign reversed)', value: -sum(onlyO) },
      { label: 'Differences on matched items', value: dsum },
      { label: 'Counterpart outside the period', value: cross },
    ],
    onlyS,
    onlyO,
    diffs,
    amountOnly,
    matched,
  };
}

// ─────────────────────────────────────────────────────────────
//  Reading files
// ─────────────────────────────────────────────────────────────
const PDFJS_VERSION = '4.10.38';
const PDFJS_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build`;
let pdfjsPromise: Promise<any> | null = null;

/** pdf.js is loaded the first time a PDF is read (not bundled); only the library is downloaded, never the statement */
async function loadPdfJs(): Promise<any> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const lib: any = await import(/* webpackIgnore: true */ `${PDFJS_BASE}/pdf.min.mjs`);
      const worker = await (await fetch(`${PDFJS_BASE}/pdf.worker.min.mjs`)).text();
      lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' }));
      return lib;
    })().catch((e) => {
      pdfjsPromise = null;
      throw new Error('Could not load the PDF reader (check the internet connection), or use Excel / paste the lines. ' + (e?.message || ''));
    });
  }
  return pdfjsPromise;
}

async function pdfLines(buf: ArrayBuffer): Promise<Line[]> {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: buf }).promise;
  const out: Line[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const c = await page.getTextContent();
    const items = c.items
      .filter((i: any) => String(i.str).trim())
      .map((i: any) => {
        const t = lib.Util.transform(vp.transform, i.transform);
        return { x: t[4] as number, y: t[5] as number, s: String(i.str), w: Number(i.width) || 0 };
      })
      .sort((a: any, b: any) => a.y - b.y || a.x - b.x);
    const groups: { y: number; items: { x: number; y: number; s: string; w: number }[] }[] = [];
    for (const i of items) {
      const l = groups[groups.length - 1];
      if (l && Math.abs(l.y - i.y) < 3.5) l.items.push(i);
      else groups.push({ y: i.y, items: [i] });
    }
    for (const l of groups) {
      // pdf.js can cut one word in pieces ("PK-26-" + "153"): pieces that touch are glued back together
      const sorted = l.items.sort((a, b) => a.x - b.x);
      const merged: { x: number; w: number; s: string }[] = [];
      for (const i of sorted) {
        const last = merged[merged.length - 1];
        if (last && i.x - (last.x + last.w) < 1.2 && !/\s$/.test(last.s) && !/^\s/.test(i.s)) {
          last.s += i.s;
          last.w = i.x + i.w - last.x;
        } else merged.push({ x: i.x, w: i.w, s: i.s });
      }
      out.push({ page: p, y: l.y, text: merged.map((i) => i.s).join('  '), cells: merged.map((i) => ({ s: i.s, x1: i.x + i.w })) });
    }
  }
  return out;
}

async function xlsxLines(buf: ArrayBuffer): Promise<Line[]> {
  const XLSX: any = await import('xlsx');
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws || !ws['!ref']) return [];
  const range = XLSX.utils.decode_range(ws['!ref']);
  const lines: Line[] = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const cells: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell || cell.v === undefined || cell.v === null || cell.v === '') {
        cells.push('');
        continue;
      }
      if (cell.t === 'n') {
        const isDate = cell.z && XLSX.SSF.is_date(cell.z);
        if (isDate) {
          const d = XLSX.SSF.parse_date_code(cell.v);
          cells.push(`${String(d.d).padStart(2, '0')}/${String(d.m).padStart(2, '0')}/${d.y}`);
        } else {
          const v = Number(cell.v);
          cells.push(v.toFixed(Number.isInteger(v) && Math.abs(v) > 9999 ? 0 : 2));
        }
      } else if (cell.t === 'd') {
        const d: Date = cell.v;
        cells.push(`${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`);
      } else {
        cells.push(String(cell.w ?? cell.v));
      }
    }
    lines.push({ page: 1, y: null, text: cells.join('  ') });
  }
  return lines;
}

const textLines = (t: string): Line[] => t.split(/\r?\n/).map((s) => ({ page: 1, y: null, text: s.replace(/\t|;|"/g, '  ') }));

/** a statement file (PDF / xlsx / csv / txt) → its transactions */
export async function readStatementFile(file: File, own: boolean): Promise<Txn[]> {
  const n = file.name.toLowerCase();
  let lines: Line[];
  if (n.endsWith('.pdf')) lines = await pdfLines(await file.arrayBuffer());
  else if (n.endsWith('.xlsx')) lines = await xlsxLines(await file.arrayBuffer());
  else if (/\.(csv|txt)$/.test(n)) lines = textLines((await file.text()).replace(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/g, '\t'));
  else throw new Error('Images and old .xls files are not supported. Use PDF, xlsx or csv, or paste the lines.');
  return parseLines(lines, own);
}

/** an open item from the Suppliers DB → our-side transaction (same refs / internal number rules as a read statement) */
export function txnFromDb(item: { date: string; amount: number; number: string; reference: string }): Txn {
  let all = tokens(`${item.number} ${item.reference}`).filter(isRefTok);
  const num = all.find((x) => INTERNAL.test(x)) || (INTERNAL.test(item.number) ? item.number : '');
  all = all.filter((x) => !INTERNAL.test(x));
  if (!all.length && item.reference) all = [item.reference];
  return { date: item.date, amount: Math.round(item.amount * 1000) / 1000, refs: all, ref: all[0] || num || item.number, num };
}

/** pasted lines: "31/10/2026 INV-257853 12159.00" (returns negative) */
export function readPastedLines(text: string, own: boolean): Txn[] {
  return parseLines(textLines(text), own);
}
