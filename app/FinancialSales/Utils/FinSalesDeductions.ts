// Pure calculations (server side): customers' discount / rent deductions and the expenses split.
import type { DiscountDef } from './FinSalesExtras';
import { isReturnInvoiceNo } from '@/app/SalesAnalysis/Utils/InvoiceNumber';

const monthOf = (it: any): string => {
  if (!it.invoiceDate) return '';
  const d = new Date(it.invoiceDate);
  return isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const netOf = (it: any): number => {
  const a = Math.abs(Number(it.amount) || 0);
  return isReturnInvoiceNo(String(it.invoiceNumber || '').trim().toUpperCase()) ? -a : a;
};
const mainOf = (it: any) => String(it.customerMainName || it.customerName || 'Unknown');
const repOf = (it: any) => String(it.salesRep || '').trim() || 'Unassigned';

export function monthsBetween(min: string, max: string): string[] {
  const out: string[] = [];
  if (!min || !max) return out;
  let [y, m] = min.split('-').map(Number);
  const [ey, em] = max.split('-').map(Number);
  for (let i = 0; i < 240 && (y < ey || (y === ey && m <= em)); i++) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

export function monthsOf(data: any[]): string[] {
  let min = '', max = '';
  for (const it of data) {
    const m = monthOf(it);
    if (!m) continue;
    if (!min || m < min) min = m;
    if (!max || m > max) max = m;
  }
  return monthsBetween(min, max);
}

/**
 * Discounts (% of the customer's net sales of each month) and rents (a fixed amount for each month), from the month each config starts.
 * Returns the total per main customer and per salesperson (split by the salesperson's share of that customer's sales in the month).
 */
export function computeDeductions(data: any[], discounts: DiscountDef[]) {
  const byMain = new Map<string, number>();
  const byRep = new Map<string, number>();
  if (!discounts.length || !data.length) return { byMain, byRep };

  const wantedIds = new Set(discounts.map((d) => d.customerId));
  const idToMain = new Map<string, string>();
  for (const it of data) {
    const id = String(it.customerId || '').trim();
    if (id && wantedIds.has(id) && !idToMain.has(id)) idToMain.set(id, mainOf(it));
  }
  const wantedMains = new Set(idToMain.values());
  type Cell = { total: number; reps: Map<string, number> };
  const mainCells = new Map<string, Map<string, Cell>>();
  const idCells = new Map<string, Map<string, Cell>>();
  const add = (store: Map<string, Map<string, Cell>>, key: string, month: string, rep: string, net: number) => {
    let byM = store.get(key); if (!byM) { byM = new Map(); store.set(key, byM); }
    let c = byM.get(month); if (!c) { c = { total: 0, reps: new Map() }; byM.set(month, c); }
    c.total += net;
    c.reps.set(rep, (c.reps.get(rep) || 0) + net);
  };
  for (const it of data) {
    const month = monthOf(it); if (!month) continue;
    const net = netOf(it), rep = repOf(it), main = mainOf(it), id = String(it.customerId || '').trim();
    if (wantedMains.has(main)) add(mainCells, main, month, rep, net);
    if (wantedIds.has(id)) add(idCells, id, month, rep, net);
  }
  const months = monthsOf(data);

  // two configs on the same main customer keep their own outlet ID (same rule as the Customers Discounts values tab)
  const idsPerMain = new Map<string, Set<string>>();
  discounts.forEach((d) => { const m = idToMain.get(d.customerId); if (m) { let s = idsPerMain.get(m); if (!s) { s = new Set(); idsPerMain.set(m, s); } s.add(d.customerId); } });

  for (const d of discounts) {
    const main = idToMain.get(d.customerId);
    if (!main) continue;
    const useGroup = (idsPerMain.get(main)?.size || 0) === 1;
    const cells = useGroup ? mainCells.get(main) : idCells.get(d.customerId);
    for (const m of months) {
      if (d.start && m < d.start) continue;
      const cell = cells?.get(m);
      const amount = d.type === 'percentage' ? (Math.max(cell?.total || 0, 0) * d.value) / 100 : d.value;
      if (!(amount > 0)) continue;
      byMain.set(main, (byMain.get(main) || 0) + amount);
      if (cell) {
        let pos = 0;
        cell.reps.forEach((v) => { if (v > 0) pos += v; });
        if (pos > 0) cell.reps.forEach((v, rep) => { if (v > 0) byRep.set(rep, (byRep.get(rep) || 0) + (amount * v) / pos); });
      }
    }
  }
  return { byMain, byRep };
}

type MonthRowLike = { m: string; sales: number; cost: number; paid: number; free: number; returns: number; freeCost: number };
type CatLike = { name: string; group: string; sales: number; cost: number; monthly: MonthRowLike[] };

/** Every month's expenses go on the category each line was charged to (lines with no category are old water lines: split over the water categories by sales). */
export function applyExpensesToCats(cats: CatLike[], expenseByMonth: Map<string, Map<string, number>>, months: string[]) {
  let applied = 0;
  for (const m of months) {
    const byCat = expenseByMonth.get(m);
    if (!byCat) continue;
    for (const [category, e] of byCat) {
      if (!(e > 0)) continue;
      const targets = cats.filter((c) => (category ? c.name === category : c.group === 'Water'));
      if (!targets.length) continue;
      let w = targets.map((c) => Math.max(c.monthly.find((x) => x.m === m)?.sales ?? 0, 0));
      let sum = w.reduce((a, b) => a + b, 0);
      if (sum <= 0) { w = targets.map((c) => Math.max(c.sales, 0)); sum = w.reduce((a, b) => a + b, 0); }
      if (sum <= 0 && targets.length === 1) { w = [1]; sum = 1; }
      if (sum <= 0) continue;
      targets.forEach((c, i) => {
        const share = (e * w[i]) / sum;
        if (!share) return;
        c.cost += share;
        let row = c.monthly.find((x) => x.m === m);
        if (!row) { row = { m, sales: 0, cost: 0, paid: 0, free: 0, returns: 0, freeCost: 0 }; c.monthly.push(row); }
        row.cost += share;
      });
      applied += e;
    }
  }
  cats.forEach((c) => c.monthly.sort((a, b) => a.m.localeCompare(b.m)));
  return applied;
}
