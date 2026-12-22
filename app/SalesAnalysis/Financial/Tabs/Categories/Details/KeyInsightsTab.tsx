'use client';

import { useMemo } from 'react';
import { f0, pct1, monthLabel } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';
import { InsightGrid, InsightItem } from '@/app/SalesAnalysis/Financial/Components/FinSalesUi';
import type { DetailsTabProps } from './CategoryDetailsTypes';

export default function KeyInsightsTab({ cat, d, showCosts }: DetailsTabProps) {
  const insights = useMemo<InsightItem[]>(() => {
    const out: InsightItem[] = [];
    const top = d.products[0];
    if (top) out.push({ tone: 'info', title: 'Top product', text: `${top.name} — ${pct1(top.share)} of the category sales.` });
    out.push({ tone: 'info', title: 'ABC', text: `${d.products.filter(p => p.abc === 'A').length} of ${d.products.length} products produce 80% of the category sales.` });
    const top5 = d.customers.slice(0, 5).reduce((s, c) => s + c.share, 0);
    out.push({ tone: top5 > 70 ? 'bad' : 'info', title: 'Customer concentration', text: `Top 5 customers account for ${pct1(top5)} of sales.` });
    if (showCosts) {
      const neg = d.products.filter(p => p.gp < 0);
      if (neg.length) out.push({ tone: 'bad', title: 'Below cost', text: `${neg.length} product(s) sell below cost (total ${f0(neg.reduce((s, p) => s + p.gp, 0))}): ${neg.slice(0, 3).map(p => p.name).join(', ')}${neg.length > 3 ? '…' : ''}.` });
      const negC = d.customers.filter(c => c.gp < 0);
      if (negC.length) out.push({ tone: 'bad', title: 'Loss-making customers', text: `${negC.length} customer(s) lose ${f0(Math.abs(negC.reduce((s, c) => s + c.gp, 0)))} in this category.` });
      const best = [...d.products].filter(p => p.sales > 0).sort((x, y) => y.gp - x.gp)[0];
      if (best) out.push({ tone: 'good', title: 'Most profitable product', text: `${best.name}: GP ${f0(best.gp)} (${pct1(best.gpPct)}).` });
      const bm = [...d.months].filter(m => m.sales > 0).sort((x, y) => y.gpPct - x.gpPct);
      if (bm.length > 1) out.push({ tone: 'info', title: 'Margin by month', text: `Best ${monthLabel(bm[0].m)} (${pct1(bm[0].gpPct)}), weakest ${monthLabel(bm[bm.length - 1].m)} (${pct1(bm[bm.length - 1].gpPct)}).` });
    }
    if (cat.free > 0) out.push({ tone: 'bad', title: 'Free goods', text: `${f0(cat.free)} free units (${pct1(cat.freeRate)} of paid units) cost ${f0(cat.freeCost)}.` });
    return out;
  }, [d, showCosts, cat]);

  return <div className="pt-2"><h3 className="text-xl font-black text-slate-900 tracking-tight mb-4">Key Insights</h3><InsightGrid items={insights} /></div>;
}
