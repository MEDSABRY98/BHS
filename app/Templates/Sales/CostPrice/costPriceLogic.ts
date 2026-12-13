// Cost & Price: merges the cost (COGS) and sales (revenue) lines of an Odoo analytic export into one line per
// journal entry and product, with the unit cost, unit price and margin. Pure functions.

export interface CostPriceRow {
  dateMs: number;
  dateText: string;
  journal: string;
  partner: string;
  category: string;
  productId: string;
  barcode: string;
  product: string;
  qty: number | null;
  unitCost: number | null;
  unitPrice: number | null;
  marginUnit: number | null;
  marginPct: number | null;
  costEstimated?: boolean;
}

export interface CostPriceResult {
  rows: CostPriceRow[];
  rowsIn: number;
  both: number;
  missing: number;
  unmatchedTotal: number;
  excluded: number;
  /** Financial Account values that are neither cost nor revenue, with the number of lines skipped */
  unmatched: [string, number][];
}

function parseNum(v: any): number {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  const n = Number(String(v).replace(/,/g, '').trim());
  return isNaN(n) ? 0 : n;
}

function findKey(row: Record<string, any>, candidates: string[]): string | null {
  const keys = Object.keys(row);
  for (const c of candidates) {
    const hit = keys.find((k) => k.trim().toLowerCase() === c.toLowerCase());
    if (hit) return hit;
  }
  for (const c of candidates) {
    const hit = keys.find((k) => k.trim().toLowerCase().includes(c.toLowerCase()));
    if (hit) return hit;
  }
  return null;
}

const dateMs = (d: any): number => {
  if (d instanceof Date) return d.getTime();
  const t = new Date(d || 0).getTime();
  return isNaN(t) ? 0 : t;
};

/** the text of the date as the sheet shows it; a Date is shown as dd/mm/yyyy only when the sheet text is missing */
function dateText(display: any, raw: any): string {
  if (display) return String(display);
  if (raw instanceof Date) {
    return `${String(raw.getUTCDate()).padStart(2, '0')}/${String(raw.getUTCMonth() + 1).padStart(2, '0')}/${raw.getUTCFullYear()}`;
  }
  return raw ? String(raw) : '';
}

export function processCostPrice(
  raw: Record<string, any>[],
  display: Record<string, any>[],
  options: { excludePrefixes: string[]; useNearestCost: boolean },
): CostPriceResult {
  if (!raw.length) throw new Error('The file has no data.');
  const s = raw[0];
  const kDate = findKey(s, ['Date']);
  const kJournal = findKey(s, ['Journal Item/Journal Entry', 'Journal Entry', 'Journal Item']);
  const kAccount = findKey(s, ['Financial Account']);
  const kPartner = findKey(s, ['Partner']);
  const kCategory = findKey(s, ['Product Category']);
  const kProductId = findKey(s, ['Product/ID', 'Product ID']);
  const kBarcode = findKey(s, ['Product/Barcode', 'Barcode']);
  const kProduct = findKey(s, ['Product']);
  const kQty = findKey(s, ['Quantity']);
  const kAmount = findKey(s, ['Amount']);
  const missingCols = [
    ['Journal Entry', kJournal],
    ['Financial Account', kAccount],
    ['Product/ID', kProductId],
    ['Quantity', kQty],
    ['Amount', kAmount],
  ].filter(([, k]) => !k);
  if (missingCols.length) throw new Error('Missing columns: ' + missingCols.map(([n]) => n).join(', '));
  const get = (row: Record<string, any>, k: string | null) => (k ? row[k] : '');

  type G = { date: any; dateDisplay: any; journal: any; partner: any; category: any; productId: any; barcode: any; product: any; qtyCost: number | null; qtyRev: number | null; amountCost: number; amountRev: number; hasCost: boolean; hasRev: boolean };
  const groups = new Map<string, G>();
  const unmatched = new Map<string, number>();
  let excluded = 0;

  raw.forEach((row, idx) => {
    const disp = display[idx] || {};
    const journalVal = String(get(row, kJournal) || '').trim().toUpperCase();
    if (options.excludePrefixes.length && options.excludePrefixes.some((p) => journalVal.startsWith(p))) {
      excluded++;
      return;
    }
    const accountRaw = String(get(row, kAccount) || '');
    const account = accountRaw.toLowerCase();
    const isCogs = account.includes('cogs');
    const isRev = account.includes('revenue');
    if (!isCogs && !isRev) {
      unmatched.set(accountRaw, (unmatched.get(accountRaw) || 0) + 1);
      return;
    }
    const journal = get(row, kJournal) || '';
    const productId = get(row, kProductId) || '';
    const key = journal + '||' + productId;
    let g = groups.get(key);
    if (!g) {
      g = {
        date: get(row, kDate) || '',
        dateDisplay: get(disp, kDate) || '',
        journal,
        partner: get(row, kPartner) || '',
        category: get(row, kCategory) || '',
        productId,
        barcode: get(row, kBarcode) || '',
        product: get(row, kProduct) || '',
        qtyCost: null,
        qtyRev: null,
        amountCost: 0,
        amountRev: 0,
        hasCost: false,
        hasRev: false,
      };
      groups.set(key, g);
    }
    const qty = parseNum(get(row, kQty));
    const amt = parseNum(get(row, kAmount));
    if (isCogs) {
      g.amountCost += amt;
      g.qtyCost = qty;
      g.hasCost = true;
    } else {
      g.amountRev += amt;
      g.qtyRev = qty;
      g.hasRev = true;
    }
  });

  const rows: CostPriceRow[] = [];
  let both = 0;
  let missing = 0;
  groups.forEach((g) => {
    const qty = g.qtyCost != null ? g.qtyCost : g.qtyRev;
    const unitCost = g.hasCost && qty ? Math.abs(g.amountCost) / qty : null;
    const unitPrice = g.hasRev && qty ? g.amountRev / qty : null;
    const marginUnit = unitCost != null && unitPrice != null ? unitPrice - unitCost : null;
    const marginPct = marginUnit != null && unitPrice ? (marginUnit / unitPrice) * 100 : null;
    if (g.hasCost && g.hasRev) both++;
    else missing++;
    rows.push({
      dateMs: dateMs(g.date),
      dateText: dateText(g.dateDisplay, g.date),
      journal: String(g.journal),
      partner: String(g.partner),
      category: String(g.category),
      productId: String(g.productId),
      barcode: String(g.barcode),
      product: String(g.product),
      qty,
      unitCost,
      unitPrice,
      marginUnit,
      marginPct,
    });
  });

  if (options.useNearestCost) applyNearestCost(rows);

  return {
    rows,
    rowsIn: raw.length,
    both,
    missing,
    unmatchedTotal: [...unmatched.values()].reduce((a, b) => a + b, 0),
    excluded,
    unmatched: [...unmatched.entries()].sort((a, b) => b[1] - a[1]),
  };
}

/** a product with no cost takes the cost of the nearest date of the same Product/ID (the revenue is not touched) */
function applyNearestCost(rows: CostPriceRow[]) {
  const byProduct = new Map<string, { ms: number; cost: number }[]>();
  rows.forEach((r) => {
    if (r.unitCost != null) {
      const list = byProduct.get(r.productId) || [];
      list.push({ ms: r.dateMs, cost: r.unitCost });
      byProduct.set(r.productId, list);
    }
  });
  rows.forEach((r) => {
    if (r.unitCost != null) return;
    const list = byProduct.get(r.productId);
    if (!list || !list.length) return;
    let best = list[0];
    let bestDiff = Math.abs(best.ms - r.dateMs);
    for (let i = 1; i < list.length; i++) {
      const diff = Math.abs(list[i].ms - r.dateMs);
      if (diff < bestDiff) {
        best = list[i];
        bestDiff = diff;
      }
    }
    r.unitCost = best.cost;
    r.costEstimated = true;
    if (r.unitPrice != null) {
      r.marginUnit = r.unitPrice - r.unitCost;
      r.marginPct = r.unitPrice ? (r.marginUnit / r.unitPrice) * 100 : null;
    }
  });
}

export function sortCostPrice(rows: CostPriceRow[]): CostPriceRow[] {
  return [...rows].sort((a, b) => a.dateMs - b.dateMs || a.journal.localeCompare(b.journal) || a.product.localeCompare(b.product));
}

const costSource = (r: CostPriceRow) => (r.unitCost == null ? '' : r.costEstimated ? 'Nearest date (estimate)' : 'Actual');

export function fullRecords(rows: CostPriceRow[]): Record<string, unknown>[] {
  return sortCostPrice(rows).map((r) => ({
    Date: r.dateText,
    'Journal Entry': r.journal,
    Partner: r.partner,
    'Product Category': r.category,
    'Product/ID': r.productId,
    Barcode: r.barcode,
    Product: r.product,
    Quantity: r.qty,
    'Unit Cost': r.unitCost,
    'Cost Source': costSource(r),
    'Unit Price': r.unitPrice,
    'Margin/Unit': r.marginUnit,
    'Margin %': r.marginPct,
  }));
}

export function missingRecords(rows: CostPriceRow[]): Record<string, unknown>[] {
  return sortCostPrice(rows.filter((r) => r.unitCost == null || r.unitPrice == null)).map((r) => ({
    Date: r.dateText,
    'Journal Entry': r.journal,
    Partner: r.partner,
    'Product Category': r.category,
    'Product/ID': r.productId,
    Barcode: r.barcode,
    Product: r.product,
    Quantity: r.qty,
    'Unit Cost': r.unitCost,
    'Cost Source': costSource(r),
    'Unit Price': r.unitPrice,
    Missing: r.unitCost == null && r.unitPrice == null ? 'Cost and revenue' : r.unitCost == null ? 'Cost' : 'Revenue',
  }));
}
