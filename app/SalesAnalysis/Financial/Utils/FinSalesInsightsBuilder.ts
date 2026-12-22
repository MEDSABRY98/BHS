import type { InsightItem } from '@/app/SalesAnalysis/Financial/Components/FinSalesUi';
import { Cat, f0, pct1, totalsOf, monthlyTotals, monthLabel } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';

export function buildInsights(cats: Cat[], showCosts: boolean): InsightItem[] {
  const out: InsightItem[] = [];
  const rs = cats.filter(c => c.sales > 0);
  if (!rs.length) return out;
  const t = totalsOf(cats);
  const bySales = [...rs].sort((a, b) => b.sales - a.sales);
  out.push({ tone: 'info', title: 'Biggest category', text: `${bySales[0].name} leads with ${pct1(bySales[0].salesShare)} of net sales (${f0(bySales[0].sales)}).` });
  const top3 = bySales.slice(0, 3).reduce((s, r) => s + r.sales, 0);
  out.push({ tone: top3 / (t.sales || 1) > 0.7 ? 'bad' : 'info', title: 'Concentration', text: `Top 3 categories carry ${pct1((top3 / (t.sales || 1)) * 100)} of sales${top3 / (t.sales || 1) > 0.7 ? ' — heavy dependence on a few categories.' : '.'}` });
  const aCount = rs.filter(c => c.abc === 'A').length;
  out.push({ tone: 'info', title: 'ABC classes', text: `${aCount} of ${rs.length} categories (class A) produce 80% of sales.` });
  if (showCosts) {
    const byPct = [...rs].sort((a, b) => b.gpPct - a.gpPct);
    out.push({ tone: 'good', title: 'Best margin', text: `${byPct[0].name} earns ${pct1(byPct[0].gpPct)} gross margin.` });
    const worst = byPct[byPct.length - 1];
    out.push({ tone: worst.gpPct < 0 ? 'bad' : 'info', title: 'Weakest margin', text: `${worst.name} is at ${pct1(worst.gpPct)}.` });
    cats.filter(c => c.gp < 0).forEach(c => out.push({ tone: 'bad', title: 'Losing money', text: `${c.name}: GP ${f0(c.gp)} on sales of ${f0(c.sales)}.` }));
    rs.filter(c => c.salesShare > 5 && c.gpShare < c.salesShare * 0.6).forEach(c =>
      out.push({ tone: 'bad', title: 'Sales without profit', text: `${c.name} brings ${pct1(c.salesShare)} of sales but only ${pct1(c.gpShare)} of profit.` }));
    rs.filter(c => c.salesShare < 5 && c.gp > 0 && c.gpShare > c.salesShare * 1.5).forEach(c =>
      out.push({ tone: 'good', title: 'Hidden earner', text: `${c.name} is ${pct1(c.salesShare)} of sales but ${pct1(c.gpShare)} of profit — worth growing.` }));
    if (t.freeCost > 0) {
      const worstFree = [...cats].sort((a, b) => b.freeCost - a.freeCost)[0];
      out.push({ tone: 'bad', title: 'Free goods', text: `Free goods cost ${f0(t.freeCost)} (${pct1((t.freeCost / (t.sales || 1)) * 100)} of sales); biggest in ${worstFree.name}.` });
    }
    const m = monthlyTotals(cats);
    if (m.length >= 2) {
      const a = m[m.length - 2], b = m[m.length - 1];
      const d = b.gpPct - a.gpPct;
      out.push({ tone: d >= 0 ? 'good' : 'bad', title: 'Margin trend', text: `GP% moved from ${pct1(a.gpPct)} (${monthLabel(a.m)}) to ${pct1(b.gpPct)} (${monthLabel(b.m)}): ${d >= 0 ? '+' : ''}${d.toFixed(1)} pts.` });
    }
  }
  if (t.returns > 0) {
    const hr = [...cats].sort((a, b) => b.returnRate - a.returnRate)[0];
    out.push({ tone: t.returnRate > 3 ? 'bad' : 'info', title: 'Returns', text: `Returns are ${pct1(t.returnRate)} of gross sales (${f0(t.returns)}); highest ratio in ${hr.name} (${pct1(hr.returnRate)}).` });
  }
  return out;
}
