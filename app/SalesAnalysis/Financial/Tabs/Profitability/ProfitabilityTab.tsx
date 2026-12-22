'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, ScatterChart as ScatterIcon, ChevronRight } from 'lucide-react';
import { ScatterChart, Scatter, XAxis, YAxis, ZAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine, Cell, LabelList } from 'recharts';
import { useFinSales } from '@/app/SalesAnalysis/Financial/Context/FinSalesContext';
import { COLORS, f0, pct1, totalsOf, Cat } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';
import { PAGE, PageHeader, Panel, Badge, CARD, tooltipStyle } from '@/app/SalesAnalysis/Financial/Components/FinSalesUi';

const axis = { fill: '#64748B', fontSize: 12, fontWeight: 500 };

const Q: Record<Cat['quadrant'], { color: string; title: string; hint: string; tone: 'good' | 'info' | 'warn' | 'bad' }> = {
  Star: { color: COLORS.green, title: 'Stars', hint: 'Big sales and above-average margin — protect and grow', tone: 'good' },
  'Volume Driver': { color: COLORS.indigo, title: 'Volume Drivers', hint: 'Big sales, thin margin — review pricing and discounts', tone: 'info' },
  'Niche Earner': { color: COLORS.gold, title: 'Niche Earners', hint: 'Small sales, strong margin — room to scale', tone: 'warn' },
  Problem: { color: COLORS.red, title: 'Problem Categories', hint: 'Small sales and weak margin — fix or phase out', tone: 'bad' },
};

export default function ProfitabilityTab() {
  const { cats, showCosts } = useFinSales();
  const t = useMemo(() => totalsOf(cats), [cats]);
  const rs = useMemo(() => cats.filter(c => c.sales > 0), [cats]);
  const avgShare = rs.length ? 100 / rs.length : 0;

  const [open, setOpen] = useState(false);
  const full = useMemo(() => {
    const xs = rs.map(c => c.salesShare), ys = rs.map(c => c.gpPct);
    const xMax = Math.max(1, ...xs) * 1.12;
    const yLo = Math.min(0, ...ys), yHi = Math.max(1, ...ys);
    const pad = (yHi - yLo) * 0.12;
    // a little room left of 0% so points/labels near the axis are fully inside the plot and hoverable
    return { x0: -xMax * 0.07, x1: xMax, y0: yLo - pad, y1: yHi + pad };
  }, [rs]);
  const points = useMemo(() => {
    const rx = full.x1 - full.x0 || 1, ry = full.y1 - full.y0 || 1;
    const P = rs.map(c => ({ ...c, rx: c.salesShare / rx, ry: c.gpPct / ry, px: c.salesShare / rx, py: c.gpPct / ry, z: Math.max(Math.abs(c.gp), 1) }));
    const minD = 0.05, maxMove = 0.06;
    for (let it = 0; it < 80; it++) {
      for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) {
        let dx = P[b].px - P[a].px, dy = P[b].py - P[a].py; let d = Math.hypot(dx, dy);
        if (d >= minD) continue;
        if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
        const push = (minD - d) / 2, ux = dx / d, uy = dy / d;
        P[a].px -= ux * push; P[a].py -= uy * push; P[b].px += ux * push; P[b].py += uy * push;
      }
      for (const q of P) {
        const mx = q.px - q.rx, my = q.py - q.ry, m = Math.hypot(mx, my);
        if (m > maxMove) { q.px = q.rx + (mx / m) * maxMove; q.py = q.ry + (my / m) * maxMove; }
      }
    }
    return P.map(q => ({ ...q, x: Number((q.px * rx).toFixed(3)), y: Number((q.py * ry).toFixed(3)) }));
  }, [rs, full]);
  const topGp = useMemo(() => [...cats].sort((a, b) => b.gp - a.gp), [cats]);
  if (!showCosts) {
    return <div className={PAGE}><PageHeader title="Profitability Matrix" /><div className={`${CARD} p-10 text-center text-slate-400 font-semibold`}>Cost data is hidden for your account, so profitability cannot be shown.</div></div>;
  }

  const groups = (Object.keys(Q) as Cat['quadrant'][]).map(k => ({ k, items: rs.filter(c => c.quadrant === k).sort((a, b) => b.gp - a.gp) }));

  if (open) {
    return (
      <div className={PAGE}>
        <div className="flex items-center justify-between">
          <button onClick={() => setOpen(false)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-sm font-bold text-slate-700 hover:text-[#B8860B]"><ArrowLeft className="w-4 h-4" />Back</button>
        </div>
        <Panel title="Sales Share vs Gross Margin" subtitle={`Dashed lines: average share (${pct1(avgShare)}) and overall margin (${pct1(t.gpPct)}) · bubble size = gross profit`}>
          <div className="h-[calc(100vh-260px)] min-h-[560px]">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 20, right: 30, left: 0, bottom: 20 }} style={{ overflow: 'visible' }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" dataKey="x" name="Sales share" domain={[full.x0, full.x1]} allowDataOverflow tick={axis} tickFormatter={v => (Number(v) < 0 ? '' : `${Number(Number(v).toFixed(1))}%`)} label={{ value: 'Share of net sales', position: 'insideBottom', offset: -10, fill: '#64748B', fontSize: 12 }} />
                <YAxis type="number" dataKey="y" name="GP %" domain={[full.y0, full.y1]} allowDataOverflow tick={axis} tickFormatter={v => `${Number(Number(v).toFixed(0))}%`} />
                <ZAxis type="number" dataKey="z" range={[80, 700]} />
                <ReferenceLine x={avgShare} stroke="#94A3B8" strokeDasharray="6 4" />
                <ReferenceLine y={t.gpPct} stroke="#94A3B8" strokeDasharray="6 4" />
                <ReferenceLine y={0} stroke={COLORS.red} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={tooltipStyle}
                  content={({ payload }: any) => {
                    const p = payload?.[0]?.payload; if (!p) return null;
                    return (<div className="bg-white rounded-xl shadow-lg p-3 text-sm"><div className="font-black text-slate-900 mb-1">{p.name}</div>
                      <div>Sales: <b>{f0(p.sales)}</b> ({pct1(p.salesShare)})</div><div>GP: <b>{f0(p.gp)}</b></div><div>Margin: <b>{pct1(p.gpPct)}</b></div></div>);
                  }} />
                <Scatter data={points}>
                  {points.map(p => <Cell key={p.key} fill={Q[p.quadrant].color} fillOpacity={0.75} stroke={Q[p.quadrant].color} />)}
                  <LabelList dataKey="name" position="top" style={{ fontSize: 11, fill: '#334155', fontWeight: 600 }} />
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className={PAGE}>
      <PageHeader title="Profitability Matrix" subtitle="Every category placed by its sales weight and gross margin (bubble size = gross profit)" />

      <Panel title="Top Profit Contributors" subtitle="All categories ranked by gross profit">
        <div className="mb-5 grid grid-cols-3 gap-3 bg-gradient-to-br from-slate-900 to-slate-800 rounded-xl p-4 text-center">
          <div><div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Total GP</div><div className="font-mono font-black text-xl text-white">{f0(t.gp)}</div></div>
          <div><div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Margin</div><div className="font-mono font-black text-xl text-[#D4AF37]">{pct1(t.gpPct)}</div></div>
          <div><div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">GP Share</div><div className="font-mono font-black text-xl text-white">{pct1(topGp.reduce((a, c) => a + c.gpShare, 0))}</div></div>
        </div>
        <div className="space-y-3">
          {topGp.map(c => {
            const max = Math.max(...topGp.map(x => Math.abs(x.gp)), 1);
            return (
              <div key={c.key}>
                <div className="flex justify-between text-sm mb-1"><span className="font-bold text-slate-700">{c.name}</span><span className="font-mono text-slate-600"><span className="text-indigo-600">{pct1(c.salesShare)} of sales</span> <span className="text-slate-300">·</span> GP {f0(c.gp)} <span className="text-slate-400">· margin {pct1(c.gpPct)} · share {pct1(c.gpShare)}</span></span></div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className="h-full rounded-full" style={{ width: `${(Math.abs(c.gp) / max) * 100}%`, background: c.gp < 0 ? COLORS.red : COLORS.green }} /></div>
              </div>
            );
          })}
        </div>
      </Panel>

      <button onClick={() => setOpen(true)} className={`${CARD} w-full p-6 flex items-center justify-between text-left hover:border-[#D4AF37] transition-colors group`}>
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-slate-900 flex items-center justify-center"><ScatterIcon className="w-6 h-6 text-[#D4AF37]" /></div>
          <div><div className="text-lg font-black text-slate-900">Sales Share vs Gross Margin</div><div className="text-sm text-slate-500">Open the interactive chart in a full page and hover every category</div></div>
        </div>
        <ChevronRight className="w-6 h-6 text-slate-400 group-hover:text-[#B8860B]" />
      </button>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {groups.map(({ k, items }) => (
          <div key={k} className={`${CARD} p-6 border-l-4`} style={{ borderLeftColor: Q[k].color }}>
            <div className="flex items-center justify-between mb-1"><h3 className="text-lg font-black text-slate-900">{Q[k].title}</h3><Badge tone={Q[k].tone}>{items.length}</Badge></div>
            <p className="text-sm text-slate-500 mb-4">{Q[k].hint}</p>
            {items.length === 0 ? <div className="text-sm text-slate-300 font-semibold">None</div> : (
              <div className="divide-y divide-slate-100">
                {items.map(c => (
                  <div key={c.key} className="py-2 flex items-center justify-between text-sm">
                    <span className="font-bold text-slate-700">{c.name}</span>
                    <span className="font-mono text-slate-500">{pct1(c.salesShare)} sales · <span className={c.gpPct < 0 ? 'text-red-600 font-bold' : 'text-emerald-600 font-bold'}>{pct1(c.gpPct)}</span></span>
                  </div>))}
              </div>)}
          </div>
        ))}
      </div>
    </div>
  );
}
