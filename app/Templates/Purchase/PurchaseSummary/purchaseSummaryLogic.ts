// Purchase Summary: from a Purchase Details file (or an Odoo export) to totals, months, top suppliers / products and
// the lines that need a look. Pure functions, no screen and no saving.

import { isBlank, toIsoDate, toNumber } from '../../Shared/readSheet';

export interface PurchaseRow {
  row: number;
  date: string;
  inv: string;
  sup: string;
  prod: string;
  price: number;
  qty: number;
  supName: string;
  prodName: string;
}

export interface PurchaseGroup {
  id: string;
  name: string;
  lines: number;
  invoices: number;
  qty: number;
  value: number;
}

export interface PurchaseWarning {
  title: string;
  count: number;
  items: { row: number; inv: string }[];
}

export interface PurchaseSummaryResult {
  total: number;
  qty: number;
  invoices: number;
  lines: number;
  from: string;
  to: string;
  months: PurchaseGroup[];
  suppliers: PurchaseGroup[];
  products: PurchaseGroup[];
  warnings: PurchaseWarning[];
}

type ColKey = 'date' | 'inv' | 'sup' | 'prod' | 'price' | 'qty' | 'supName' | 'prodName';

const COLS: Record<ColKey, string[]> = {
  date: ['date', 'invoice/bill date'],
  inv: ['invoice number', 'number'],
  sup: ['supplier id', 'invoice lines/partner/id'],
  prod: ['product id', 'invoice lines/product/id'],
  price: ['unit price', 'invoice lines/unit price'],
  qty: ['qty', 'invoice lines/quantity'],
  supName: ['invoice partner display name'],
  prodName: ['invoice lines/product/display name'],
};

export function parsePurchase(table: unknown[][]): PurchaseRow[] {
  const head = (table[0] || []).map((h) => String(h ?? '').trim().toLowerCase());
  const at = {} as Record<ColKey, number>;
  (Object.keys(COLS) as ColKey[]).forEach((k) => {
    at[k] = head.findIndex((h) => COLS[k].includes(h));
  });
  const missing = (['date', 'inv', 'sup', 'prod', 'price', 'qty'] as ColKey[]).filter((k) => at[k] < 0);
  if (missing.length) throw new Error('Missing columns in the first sheet: ' + missing.map((k) => COLS[k][0].toUpperCase()).join(', '));

  const rows: PurchaseRow[] = [];
  let last: PurchaseRow | null = null;
  table.slice(1).forEach((r, i) => {
    if (!r || r.every(isBlank)) return;
    const g = (k: ColKey): unknown => (at[k] < 0 || isBlank(r[at[k]]) ? '' : r[at[k]]);
    const o: PurchaseRow = {
      row: i + 2,
      date: toIsoDate(g('date')),
      inv: String(g('inv')),
      sup: String(g('sup')),
      prod: String(g('prod')),
      price: toNumber(g('price')),
      qty: toNumber(g('qty')),
      supName: String(g('supName')),
      prodName: String(g('prodName')),
    };
    // Odoo writes invoice details on the first line only
    if (!o.inv && last && last.sup === o.sup) {
      o.inv = last.inv;
      o.date = o.date || last.date;
      o.supName = o.supName || last.supName;
    }
    last = o;
    rows.push(o);
  });
  if (!rows.length) throw new Error('The file has no data.');
  return rows;
}

/** the lines in the Purchase Details template layout, in the order of the file */
export function toPurchaseDetails(rows: PurchaseRow[]): Record<string, string | number>[] {
  const num = (n: number) => (isNaN(n) ? '' : Math.round(n * 1e6) / 1e6);
  return rows.map((r) => ({
    DATE: r.date,
    'INVOICE NUMBER': r.inv,
    'SUPPLIER ID': r.sup,
    'PRODUCT ID': r.prod,
    'UNIT PRICE': num(r.price),
    QTY: num(r.qty),
  }));
}

function group(rows: PurchaseRow[], key: (r: PurchaseRow) => string, name?: (r: PurchaseRow) => string): PurchaseGroup[] {
  const map = new Map<string, PurchaseGroup & { inv: Set<string> }>();
  for (const r of rows) {
    const k = key(r);
    let g = map.get(k);
    if (!g) {
      g = { id: k, name: '', lines: 0, invoices: 0, qty: 0, value: 0, inv: new Set() };
      map.set(k, g);
    }
    g.name = g.name || (name ? name(r) : '');
    g.lines++;
    g.inv.add(r.inv);
    g.qty += r.qty || 0;
    g.value += r.price * r.qty || 0;
  }
  return [...map.values()].map(({ inv, ...g }) => ({ ...g, invoices: inv.size }));
}

export function summarizePurchase(rows: PurchaseRow[]): PurchaseSummaryResult {
  const total = rows.reduce((s, r) => s + (r.price * r.qty || 0), 0);
  const qty = rows.reduce((s, r) => s + (r.qty || 0), 0);
  const dates = rows.map((r) => r.date).filter(Boolean).sort();
  const suppliers = group(rows, (r) => r.sup, (r) => r.supName).sort((a, b) => b.value - a.value);
  const products = group(rows, (r) => r.prod, (r) => r.prodName).sort((a, b) => b.value - a.value);
  const months = group(rows, (r) => r.date.slice(0, 7) || 'No date').sort((a, b) => a.id.localeCompare(b.id));

  const warnings: PurchaseWarning[] = [];
  const warn = (title: string, list: PurchaseRow[]) => {
    if (list.length) warnings.push({ title, count: list.length, items: list.slice(0, 30).map((r) => ({ row: r.row, inv: r.inv })) });
  };
  warn('Zero price', rows.filter((r) => r.price === 0));
  warn('Missing or non-numeric data', rows.filter((r) => !r.date || !r.inv || !r.sup || !r.prod || isNaN(r.price) || isNaN(r.qty)));
  warn('Negative price or quantity', rows.filter((r) => r.price < 0 || r.qty < 0));
  warn(
    'Invoice number month differs from date month',
    rows.filter((r) => {
      const m = r.inv.match(/\/(\d{4})\/(\d{2})\//);
      return !!m && !!r.date && r.date.slice(0, 7) !== m[1] + '-' + m[2];
    }),
  );

  return {
    total,
    qty,
    invoices: new Set(rows.map((r) => r.inv).filter(Boolean)).size,
    lines: rows.length,
    from: dates[0] || '',
    to: dates[dates.length - 1] || '',
    months,
    suppliers,
    products,
    warnings,
  };
}
