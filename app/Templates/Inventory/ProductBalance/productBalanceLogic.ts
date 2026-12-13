// Product Balance: from a stock moves export, the opening balance, the movements (sales, returns, purchases,
// adjustments, production, transfers) and the closing balance of every product, for a date range and a warehouse.
// Pure functions.

export type Category = 'warehouse' | 'customer' | 'vendor' | 'adjustment' | 'production' | 'ignore';

export const CATEGORY_ORDER: Category[] = ['warehouse', 'customer', 'vendor', 'adjustment', 'production', 'ignore'];
export const CATEGORY_LABEL: Record<Category, string> = {
  warehouse: 'Warehouse',
  customer: 'Customer (Sales)',
  vendor: 'Vendor (Purchase)',
  adjustment: 'Adjustment',
  production: 'Production',
  ignore: 'Ignore',
};
export const CATEGORY_GROUP_LABEL: Record<Category, string> = {
  warehouse: 'Warehouse',
  customer: 'Customer',
  vendor: 'Vendor',
  adjustment: 'Adjustment',
  production: 'Production',
  ignore: 'Ignore / Unclassified',
};

export interface StockMove {
  date: Date; // clock values are kept as UTC so no time zone moves them
  ref: string;
  from: string;
  to: string;
  pid: string;
  pname: string;
  qty: number;
}

export interface ParsedStock {
  moves: StockMove[];
  locationCount: Record<string, number>;
  locationCategory: Record<string, Category>;
  productCount: number;
  minDate: Date;
  maxDate: Date;
}

export interface StockReportRow {
  name: string;
  opening: number;
  sales: number;
  salesReturns: number;
  purchases: number;
  purchaseReturns: number;
  adjustments: number;
  production: number;
  transfers: number;
  closing: number;
}

export function autoClassify(location: string): Category {
  const l = location.toLowerCase();
  if (l.includes('customer')) return 'customer';
  if (l.includes('vendor')) return 'vendor';
  if (l.includes('adjust') || l.includes('inventory loss') || l.includes('scrap')) return 'adjustment';
  if (l.includes('production') || l.includes('manufactur')) return 'production';
  if (l.includes('partners/')) return 'ignore'; // unknown partner type
  return 'warehouse'; // internal-looking locations are warehouses
}

function findKey(row: Record<string, any>, candidates: string[]): string | null {
  const keys = Object.keys(row);
  for (const c of candidates) {
    const hit = keys.find((k) => k.trim().toLowerCase() === c.toLowerCase());
    if (hit) return hit;
  }
  for (const c of candidates) {
    const hit = keys.find((k) => k.toLowerCase().includes(c.toLowerCase()));
    if (hit) return hit;
  }
  return null;
}

async function toDate(v: any): Promise<Date | null> {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === 'number') {
    const XLSX = await import('xlsx');
    const d = XLSX.SSF.parse_date_code(v);
    return new Date(Date.UTC(d.y, d.m - 1, d.d, d.H || 0, d.M || 0, d.S || 0));
  }
  const parsed = new Date(v);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export async function parseStockMoves(json: Record<string, any>[]): Promise<ParsedStock> {
  if (!json.length) throw new Error('The file is empty.');
  const s = json[0];
  const kDate = findKey(s, ['Last Updated on', 'Date']);
  const kRef = findKey(s, ['Reference']);
  const kFrom = findKey(s, ['Move Line/From', 'From']);
  const kTo = findKey(s, ['Move Line/To', 'To']);
  const kPid = findKey(s, ['Product/ID', 'Product ID']);
  const kPname = findKey(s, ['Product']);
  const kQty = findKey(s, ['Quantity', 'Qty']);
  if (!kFrom || !kTo || !kPname || !kQty || !kDate) {
    throw new Error('Could not detect the required columns. The file needs: Last Updated on, Move Line/From, Move Line/To, Product, Quantity');
  }

  const moves: StockMove[] = [];
  for (const r of json) {
    const date = await toDate(r[kDate]);
    const pname = String(r[kPname] || '').trim();
    if (!date || !pname) continue;
    moves.push({
      date,
      ref: kRef ? String(r[kRef] ?? '') : '',
      from: String(r[kFrom] || '').trim(),
      to: String(r[kTo] || '').trim(),
      pid: kPid ? String(r[kPid] || '').trim() : '',
      pname,
      qty: parseFloat(r[kQty]) || 0,
    });
  }
  if (!moves.length) throw new Error('No valid data rows found.');

  const locationCount: Record<string, number> = {};
  moves.forEach((m) => {
    locationCount[m.from] = (locationCount[m.from] || 0) + 1;
    locationCount[m.to] = (locationCount[m.to] || 0) + 1;
  });
  const locationCategory: Record<string, Category> = {};
  Object.keys(locationCount).forEach((loc) => (locationCategory[loc] = autoClassify(loc)));

  const times = moves.map((m) => m.date.getTime());
  return {
    moves,
    locationCount,
    locationCategory,
    productCount: new Set(moves.map((m) => m.pname)).size,
    minDate: new Date(Math.min(...times)),
    maxDate: new Date(Math.max(...times)),
  };
}

type Bucket = 'sales' | 'salesReturns' | 'purchases' | 'purchaseReturns' | 'adjustments' | 'production' | 'transfers' | 'ignore';

function classifyMove(row: StockMove, focus: string | null, cat: Record<string, Category>): { bucket: Bucket; effect: number } {
  // a move from a location to itself changes nothing
  if (row.from === row.to) return { bucket: 'ignore', effect: 0 };
  const cf = cat[row.from];
  const ct = cat[row.to];
  // with a chosen warehouse, only that exact location counts as "the warehouse": moves to / from other warehouses are transfers
  const fromWH = focus ? row.from === focus : cf === 'warehouse';
  const toWH = focus ? row.to === focus : ct === 'warehouse';

  if (fromWH && ct === 'customer') return { bucket: 'sales', effect: -row.qty };
  if (cf === 'customer' && toWH) return { bucket: 'salesReturns', effect: row.qty };
  if (cf === 'vendor' && toWH) return { bucket: 'purchases', effect: row.qty };
  if (fromWH && ct === 'vendor') return { bucket: 'purchaseReturns', effect: -row.qty };
  if (fromWH && ct === 'adjustment') return { bucket: 'adjustments', effect: -row.qty };
  if (cf === 'adjustment' && toWH) return { bucket: 'adjustments', effect: row.qty };
  if (fromWH && ct === 'production') return { bucket: 'production', effect: -row.qty };
  if (cf === 'production' && toWH) return { bucket: 'production', effect: row.qty };
  if (focus && fromWH && ct === 'warehouse') return { bucket: 'transfers', effect: -row.qty };
  if (focus && toWH && cf === 'warehouse') return { bucket: 'transfers', effect: row.qty };
  return { bucket: 'ignore', effect: 0 };
}

/** start empty = opening balance 0 from the start of the data; warehouse '' = all warehouses combined */
export function buildStockReport(
  moves: StockMove[],
  category: Record<string, Category>,
  range: { start: Date | null; end: Date; warehouse: string },
): StockReportRow[] {
  const focus = range.warehouse || null;
  const source = focus ? moves.filter((m) => m.from === focus || m.to === focus) : moves;
  const blank = () => ({ opening: 0, sales: 0, salesReturns: 0, purchases: 0, purchaseReturns: 0, adjustments: 0, production: 0, transfers: 0 });
  const products: Record<string, ReturnType<typeof blank>> = {};

  source.forEach((r) => {
    const { bucket, effect } = classifyMove(r, focus, category);
    if (bucket === 'ignore') return;
    const p = (products[r.pname] ||= blank());
    if (range.start && r.date < range.start) {
      p.opening += effect;
      return;
    }
    if (r.date > range.end) return;
    switch (bucket) {
      case 'sales': p.sales += Math.abs(effect); break;
      case 'salesReturns': p.salesReturns += Math.abs(effect); break;
      case 'purchases': p.purchases += Math.abs(effect); break;
      case 'purchaseReturns': p.purchaseReturns += Math.abs(effect); break;
      case 'adjustments': p.adjustments += effect; break;
      case 'production': p.production += effect; break;
      case 'transfers': p.transfers += effect; break;
    }
  });

  return Object.entries(products)
    .map(([name, v]) => ({ name, ...v, closing: v.opening + v.purchases - v.sales + v.salesReturns - v.purchaseReturns + v.adjustments + v.production + v.transfers }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** "2026-04-01T10:30:00" typed in the date box → a Date holding the same clock values as UTC */
export function inputToUtc(val: string): Date | null {
  if (!val) return null;
  const [datePart, timePart] = val.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh = 0, mm = 0, ss = 0] = (timePart || '00:00:00').split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
}

export function utcToInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

export function reportRecords(rows: StockReportRow[]): Record<string, unknown>[] {
  return rows.map((r) => ({
    'Product Name': r.name,
    'Opening Balance': r.opening,
    Sales: r.sales,
    'Sales Returns': r.salesReturns,
    Purchases: r.purchases,
    'Purchase Returns': r.purchaseReturns,
    Adjustments: r.adjustments,
    Production: r.production,
    Transfers: r.transfers,
    'Closing Balance': r.closing,
  }));
}

export const REPORT_NUMERIC = ['Opening Balance', 'Sales', 'Sales Returns', 'Purchases', 'Purchase Returns', 'Adjustments', 'Production', 'Transfers', 'Closing Balance'];
