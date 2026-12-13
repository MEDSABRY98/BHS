// Mair Group Discounts: from the monthly sales pivot (Pivot Analytic Items: cities × items) it spreads a discount over
// the cities by the sales of the items the discount applies to, and shows the share of an item in the sales by city.
// Pure functions.

export type FoodClass = 'Food' | 'Non-Food' | 'Other';
export type Scope = 'all' | 'food' | 'nonfood' | 'foodnonfood' | 'specific';

export interface PivotItem {
  label: string;
  account: string | null;
  foodClass: FoodClass;
  values: number[]; // sales per city
  total: number;
}

export interface Pivot {
  cities: string[];
  grandTotals: number[];
  items: PivotItem[];
}

export interface Discount {
  id: number;
  name: string;
  amount: number;
  scope: Scope;
  itemIdx: number[];
}

export const SCOPE_LABEL: Record<Scope, string> = {
  all: 'All',
  food: 'Food only',
  nonfood: 'Non-food only',
  foodnonfood: 'Food + Non-food',
  specific: 'Specific items',
};

const MONTH_RE = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}$/i;

function classify(text: string | null): FoodClass | null {
  if (!text) return null;
  const t = text.toLowerCase();
  if (t.includes('non-food') || t.includes('non food')) return 'Non-Food';
  if (t.includes('food')) return 'Food';
  return null;
}

/** the pivot export of Odoo: the "Amount" row names the columns, the "Total" row holds the grand totals, items have "/" in their label */
export function parsePivot(rows: any[][]): Pivot {
  let amountRowIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = rows[i];
    if (!r) continue;
    if (r.some((c) => typeof c === 'string' && c.trim().toLowerCase() === 'amount')) {
      amountRowIdx = i;
      break;
    }
  }
  if (amountRowIdx < 1) throw new Error('Could not read the file. Make sure it is the Pivot Analytic Items export of Odoo.');
  const headerRow = rows[amountRowIdx - 1];
  const ncols = rows[amountRowIdx].length;

  const cities: string[] = [];
  for (let c = 1; c < ncols - 1; c++) {
    let v = headerRow[c];
    if (v == null) v = 'City ' + c;
    v = String(v).trim();
    const parts = v.split('-');
    if (parts.length > 1) v = parts[parts.length - 1].trim();
    cities.push(v);
  }

  let grandTotals: number[] | null = null;
  let dataStart = amountRowIdx + 1;
  for (let i = dataStart; i < rows.length; i++) {
    const r = rows[i];
    if (r && r[0] && String(r[0]).trim() === 'Total') {
      grandTotals = r.slice(1, ncols - 1).map((v) => Number(v) || 0);
      dataStart = i + 1;
      break;
    }
  }

  let currentAccount: string | null = null;
  const items: PivotItem[] = [];
  for (let i = dataStart; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r[0] == null) continue;
    const label = String(r[0]).trim();
    if (!label) continue;
    if (label.includes('/')) {
      const values = r.slice(1, ncols - 1).map((v) => Number(v) || 0);
      items.push({ label, account: currentAccount, foodClass: classify(currentAccount) || classify(label) || 'Other', values, total: values.reduce((a, b) => a + b, 0) });
    } else if (MONTH_RE.test(label)) {
      // a month line: not a group
    } else if (label.toLowerCase() !== 'total') {
      currentAccount = label;
    }
  }
  if (!items.length) throw new Error('No items were found in the file.');

  const totals = grandTotals ?? items.reduce((acc, it) => acc.map((v, i) => v + it.values[i]), new Array(cities.length).fill(0));
  return { cities, grandTotals: totals, items };
}

export const itemName = (it: PivotItem): string => it.label.replace(/^\s+/, '');

/** sales by city of the Food, Non-Food and unclassified items */
export function classTotals(p: Pivot): { food: number[]; nonfood: number[]; other: number[] } {
  const zero = () => new Array(p.cities.length).fill(0);
  const out = { food: zero(), nonfood: zero(), other: zero() };
  p.items.forEach((it) => {
    const bucket = it.foodClass === 'Food' ? out.food : it.foodClass === 'Non-Food' ? out.nonfood : out.other;
    it.values.forEach((v, i) => (bucket[i] += v));
  });
  return out;
}

export const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);

function weightsFor(d: Discount, p: Pivot): number[] {
  const { food, nonfood } = classTotals(p);
  switch (d.scope) {
    case 'all':
      return p.grandTotals.slice();
    case 'food':
      return food;
    case 'nonfood':
      return nonfood;
    case 'foodnonfood':
      return p.cities.map((_, i) => food[i] + nonfood[i]);
    case 'specific': {
      const w = new Array(p.cities.length).fill(0);
      d.itemIdx.forEach((idx) => p.items[idx].values.forEach((v, i) => (w[i] += v)));
      return w;
    }
  }
}

/** the discount per city, by the sales of its scope in each city; no sales in the scope = equal parts */
export function distributeDiscount(d: Discount, p: Pivot): { alloc: number[]; usedFallback: boolean } {
  const w = weightsFor(d, p);
  const total = sum(w);
  if (total <= 0) return { alloc: p.cities.map(() => d.amount / p.cities.length), usedFallback: true };
  return { alloc: w.map((x) => d.amount * (x / total)), usedFallback: false };
}

export interface ShareResult {
  grandTotal: number;
  targetPerCity: number[];
  restPerCity: number[];
  targetTotal: number;
  restTotal: number;
  targetPct: number;
  restPct: number;
  label: string;
  /** the city where the item's share differs most from the other items' share */
  biggestGap: { city: string; points: number; higher: boolean };
}

export function analyzeShare(p: Pivot, chosen: PivotItem[]): ShareResult {
  const grandTotal = sum(p.grandTotals);
  const targetPerCity = new Array(p.cities.length).fill(0);
  chosen.forEach((it) => it.values.forEach((v, i) => (targetPerCity[i] += v)));
  const restPerCity = p.grandTotals.map((v, i) => v - targetPerCity[i]);
  const targetTotal = sum(targetPerCity);
  const restTotal = grandTotal - targetTotal;
  const targetPct = (targetTotal / grandTotal) * 100;

  let gap = { city: '', points: -1, higher: false };
  p.cities.forEach((c, i) => {
    const t = targetTotal ? (targetPerCity[i] / targetTotal) * 100 : 0;
    const r = restTotal ? (restPerCity[i] / restTotal) * 100 : 0;
    const points = Math.abs(t - r);
    if (points > gap.points) gap = { city: c, points, higher: t > r };
  });

  return {
    grandTotal,
    targetPerCity,
    restPerCity,
    targetTotal,
    restTotal,
    targetPct,
    restPct: 100 - targetPct,
    label: chosen.length === 1 ? itemName(chosen[0]) : `${chosen.length} items selected`,
    biggestGap: { city: gap.city, points: gap.points, higher: gap.higher },
  };
}
