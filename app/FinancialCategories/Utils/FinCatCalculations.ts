// Shared types + calculations for the Financial Categories module (client + server safe, no server actions here)

export interface MonthAgg { m: string; sales: number; cost: number; paid: number; free: number; returns: number; freeCost: number }

export interface CatBase {
  key: string; name: string; group: string;
  skus: number; customers: number;
  paid: number; free: number; sales: number; returns: number; cost: number; freeCost: number;
  monthly: MonthAgg[];
}

export interface Cat extends CatBase {
  gp: number; gpPct: number; avgPrice: number; unitCost: number; gpUnit: number;
  salesShare: number; gpShare: number; rank: number; freeMargin: number;
  returnRate: number; freeRate: number; gpPctBeforeFree: number; abc: 'A' | 'B' | 'C';
  quadrant: 'Star' | 'Volume Driver' | 'Niche Earner' | 'Problem';
}

export const GROUP_ORDER = ['Food FMCG', 'Non-Food FMCG', 'Water', 'Al Hashi', 'Other'] as const;
export const groupIndex = (g: string) => { const i = (GROUP_ORDER as readonly string[]).indexOf(g); return i < 0 ? 99 : i; };

export const f0 = (n: number) => (Number.isFinite(n) ? n : 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
export const f2 = (n: number) => (Number.isFinite(n) ? n : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct1 = (n: number) => `${Number((Number.isFinite(n) ? n : 0).toFixed(1))}%`;
export const compact = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${Number((n / 1_000_000).toFixed(1))}M`;
  if (a >= 1_000) return `${Number((n / 1_000).toFixed(0))}K`;
  return String(Math.round(n));
};

export const COLORS = { ink: '#0F172A', slate: '#64748B', soft: '#CBD5E1', green: '#10B981', red: '#EF4444', gold: '#D4AF37', indigo: '#6366F1', amber: '#F59E0B', sky: '#0EA5E9' };

export function enrichCats(rows: CatBase[], showCosts: boolean): Cat[] {
  const totalSales = rows.reduce((s, r) => s + r.sales, 0);
  const out: Cat[] = rows.map(r => {
    const gp = showCosts ? r.sales - r.cost : 0;
    const gpBefore = showCosts ? r.sales - (r.cost - r.freeCost) : 0;
    return {
      ...r, gp,
      gpPct: showCosts && r.sales ? (gp / r.sales) * 100 : 0,
      gpPctBeforeFree: showCosts && r.sales ? (gpBefore / r.sales) * 100 : 0,
      avgPrice: r.paid ? r.sales / r.paid : 0,
      unitCost: r.paid ? (r.cost - r.freeCost) / r.paid : 0,
      gpUnit: r.paid ? gp / r.paid : 0,
      salesShare: totalSales ? (r.sales / totalSales) * 100 : 0,
      gpShare: 0, rank: 0, freeMargin: -r.freeCost,
      returnRate: r.sales + r.returns ? (r.returns / (r.sales + r.returns)) * 100 : 0,
      freeRate: r.paid ? (r.free / r.paid) * 100 : 0,
      abc: 'C', quadrant: 'Problem',
    };
  });
  const totalGp = out.reduce((s, r) => s + r.gp, 0);
  out.forEach(r => { r.gpShare = totalGp ? (r.gp / totalGp) * 100 : 0; });
  [...out].sort((a, b) => b.gp - a.gp).forEach((r, i) => { r.rank = i + 1; });
  // ABC by sales
  let run = 0;
  [...out].sort((a, b) => b.sales - a.sales).forEach(r => {
    run += Math.max(r.sales, 0);
    const c = totalSales ? (run / totalSales) * 100 : 100;
    r.abc = c <= 80 ? 'A' : c <= 95 ? 'B' : 'C';
  });
  // quadrant: sales share vs average share, GP% vs overall GP%
  const totalCost = rows.reduce((s, r) => s + r.cost, 0);
  const overallPct = totalSales ? ((totalSales - totalCost) / totalSales) * 100 : 0;
  const avgShare = out.length ? 100 / out.length : 0;
  out.forEach(r => {
    const bigSales = r.salesShare >= avgShare, goodMargin = r.gpPct >= overallPct;
    r.quadrant = bigSales ? (goodMargin ? 'Star' : 'Volume Driver') : (goodMargin ? 'Niche Earner' : 'Problem');
  });
  return out;
}

export function totalsOf(cats: Cat[]) {
  const t = cats.reduce((a, r) => ({
    sales: a.sales + r.sales, gp: a.gp + r.gp, cost: a.cost + r.cost, returns: a.returns + r.returns,
    freeCost: a.freeCost + r.freeCost, paid: a.paid + r.paid, free: a.free + r.free,
  }), { sales: 0, gp: 0, cost: 0, returns: 0, freeCost: 0, paid: 0, free: 0 });
  return { ...t, gpPct: t.sales ? (t.gp / t.sales) * 100 : 0, returnRate: t.sales + t.returns ? (t.returns / (t.sales + t.returns)) * 100 : 0 };
}

export function monthlyTotals(cats: Cat[]): (MonthAgg & { gp: number; gpPct: number })[] {
  const map = new Map<string, MonthAgg>();
  cats.forEach(c => c.monthly.forEach(m => {
    const e = map.get(m.m) || { m: m.m, sales: 0, cost: 0, paid: 0, free: 0, returns: 0, freeCost: 0 };
    e.sales += m.sales; e.cost += m.cost; e.paid += m.paid; e.free += m.free; e.returns += m.returns; e.freeCost += m.freeCost;
    map.set(m.m, e);
  }));
  return Array.from(map.values()).sort((a, b) => a.m.localeCompare(b.m))
    .map(m => ({ ...m, gp: m.sales - m.cost, gpPct: m.sales ? ((m.sales - m.cost) / m.sales) * 100 : 0 }));
}

export function monthLabel(m: string) {
  const [y, mo] = m.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${names[Number(mo) - 1] || mo} ${String(y).slice(2)}`;
}

// ABC + margin helpers for generic dimension rows (products, customers, areas ...)
export interface Dim { name: string; sales: number; cost: number; paidUnits: number; freeUnits: number; returns: number; freeCost?: number }
export interface DimRow extends Dim { gp: number; gpPct: number; share: number; cumPct: number; abc: 'A' | 'B' | 'C' }
export function buildDims(list: Dim[], showCosts: boolean): DimRow[] {
  const total = list.reduce((s, r) => s + Math.max(r.sales, 0), 0);
  let run = 0;
  return [...list].sort((a, b) => b.sales - a.sales).map(r => {
    run += Math.max(r.sales, 0);
    const gp = showCosts ? r.sales - r.cost : 0;
    const cum = total ? (run / total) * 100 : 100;
    return { ...r, gp, gpPct: r.sales ? (gp / r.sales) * 100 : 0, share: total ? (Math.max(r.sales, 0) / total) * 100 : 0, cumPct: cum, abc: cum <= 80 ? 'A' : cum <= 95 ? 'B' : 'C' };
  });
}
