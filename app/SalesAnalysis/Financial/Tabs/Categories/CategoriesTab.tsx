'use client';

import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useFinSales } from '@/app/SalesAnalysis/Financial/Context/FinSalesContext';
import { Cat, GROUP_ORDER, groupIndex, f0, f2, pct1 } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';
import { PAGE, PageHeader, SearchBox, Select, ExcelButton, Badge, gpTone, THEAD, THCELL, Pills } from '@/app/SalesAnalysis/Financial/Components/FinSalesUi';
import NoData from '@/app/Components/DataState/NoDataTab';
import { exportStyledExcelTable as exportSalesExcelTable } from '@/app/Components/Export/ExcelExport';
import CategoryDetailsView from './Details/CategoryDetailsView';

type SortKey = { k: keyof Cat | 'groupOrder'; dir: 1 | -1 };
const PRESETS: { id: string; label: string; keys: SortKey[]; needsCost?: boolean }[] = [
  { id: 'group-name', label: 'Group → Name', keys: [{ k: 'groupOrder', dir: 1 }, { k: 'name', dir: 1 }] },
  { id: 'group-sales-high', label: 'Group → Sales (high to low)', keys: [{ k: 'groupOrder', dir: 1 }, { k: 'sales', dir: -1 }] },
  { id: 'group-sales-low', label: 'Group → Sales (low to high)', keys: [{ k: 'groupOrder', dir: 1 }, { k: 'sales', dir: 1 }] },
  { id: 'group-gp-high', label: 'Group → GP (high to low)', keys: [{ k: 'groupOrder', dir: 1 }, { k: 'gp', dir: -1 }], needsCost: true },
  { id: 'group-gppct-high', label: 'Group → GP % (high to low)', keys: [{ k: 'groupOrder', dir: 1 }, { k: 'gpPct', dir: -1 }], needsCost: true },
  { id: 'name', label: 'Name only', keys: [{ k: 'name', dir: 1 }] },
  { id: 'sales-high', label: 'Sales only (high to low)', keys: [{ k: 'sales', dir: -1 }] },
  { id: 'sales-low', label: 'Sales only (low to high)', keys: [{ k: 'sales', dir: 1 }] },
  { id: 'gp-high', label: 'GP only (high to low)', keys: [{ k: 'gp', dir: -1 }], needsCost: true },
  { id: 'gppct-high', label: 'GP % only (high to low)', keys: [{ k: 'gpPct', dir: -1 }], needsCost: true },
];

export default function CategoriesTab() {
  const { cats, showCosts } = useFinSales();
  const [group, setGroup] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [preset, setPreset] = useState('sales-high');
  const [custom, setCustom] = useState<SortKey | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const visible = useMemo(() => {
    let r = cats.filter(x => group === 'All' || x.group === group);
    if (search.trim()) { const q = search.toLowerCase(); r = r.filter(x => x.name.toLowerCase().includes(q) || x.key.toLowerCase().includes(q)); }
    const keys = custom ? [custom] : (PRESETS.find(p => p.id === preset)?.keys ?? PRESETS[6].keys);
    return [...r].sort((a, b) => {
      for (const { k, dir } of keys) {
        const av: any = k === 'groupOrder' ? groupIndex(a.group) : a[k];
        const bv: any = k === 'groupOrder' ? groupIndex(b.group) : b[k];
        const c = typeof av === 'string' ? av.localeCompare(bv) : av - bv;
        if (c !== 0) return c * dir;
      }
      return 0;
    });
  }, [cats, group, search, preset, custom]);

  const tot = useMemo(() => {
    const t = visible.reduce((a, r) => ({ sales: a.sales + r.sales, gp: a.gp + r.gp, paid: a.paid + r.paid, free: a.free + r.free, returns: a.returns + r.returns, freeCost: a.freeCost + r.freeCost, cost: a.cost + r.cost }),
      { sales: 0, gp: 0, paid: 0, free: 0, returns: 0, freeCost: 0, cost: 0 });
    return { ...t, gpPct: t.sales ? (t.gp / t.sales) * 100 : 0 };
  }, [visible]);

  const sel = selected ? cats.find(c => c.key === selected) : null;
  if (sel) return <CategoryDetailsView cat={sel} onBack={() => setSelected(null)} />;

  const exportExcel = async () => {
    const headers = ['Category', 'Group', 'SKUs', 'Paid Units', 'Free Units', 'Net Sales', 'Sales Share %', 'Avg Selling Price',
      ...(showCosts ? ['Unit Cost', 'GP / Unit', 'GP', 'GP %', 'GP Share %', 'GP Rank'] : []), 'Returns'];
    const rows = visible.map(r => [r.name, r.group, r.skus, r.paid, r.free, r.sales, Number(r.salesShare.toFixed(2)), Number(r.avgPrice.toFixed(2)),
      ...(showCosts ? [Number(r.unitCost.toFixed(2)), Number(r.gpUnit.toFixed(2)), r.gp, Number(r.gpPct.toFixed(2)), Number(r.gpShare.toFixed(2)), r.rank] : []), r.returns]);
    await exportSalesExcelTable(headers, rows, `financial_categories_${new Date().toISOString().split('T')[0]}.xlsx`, { sheetName: 'Categories', numericColumns: ['Net Sales', 'GP', 'Returns'] });
  };

  const th = (label: string, k: keyof Cat, hide = false) => hide ? null : (
    <th className={THCELL} onClick={() => setCustom(c => ({ k, dir: c && c.k === k ? (c.dir === 1 ? -1 : 1) : -1 }))}>
      {label}{custom && custom.k === k ? (custom.dir === 1 ? ' ▲' : ' ▼') : ''}
    </th>);

  return (
    <div className={PAGE}>
      <PageHeader title="Categories Financials" subtitle="Click a category for the full financial analysis">
        <SearchBox value={search} onChange={setSearch} placeholder="Search category..." />
        <Select value={custom ? 'custom' : preset} minWidth={260} onChange={v => { setCustom(null); setPreset(v); }}
          options={[...(custom ? [{ value: 'custom', label: 'Custom (column header)' }] : []), ...PRESETS.filter(p => showCosts || !p.needsCost).map(p => ({ value: p.id, label: p.label }))]} />
        <ExcelButton onClick={exportExcel} />
      </PageHeader>

      <Pills items={(['All', ...GROUP_ORDER.filter(g => cats.some(c => c.group === g))].map(g => [g, g]) as unknown) as readonly (readonly [string, string])[]} value={group} onChange={setGroup} />

      <div className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] overflow-hidden">
        <table className="w-full text-xs [&_th]:!px-2 [&_th]:!py-3 [&_td]:px-2 [&_td]:py-3">
          <thead className={THEAD}><tr>
            <th className="w-8" />
            {th('Category', 'name')}{th('Group', 'group')}{th('SKUs', 'skus')}{th('Paid Units', 'paid')}{th('Free Units', 'free')}
            {th('Net Sales', 'sales')}{th('Share', 'salesShare')}{th('Avg Price', 'avgPrice')}
            {th('Unit Cost', 'unitCost', !showCosts)}{th('GP / Unit', 'gpUnit', !showCosts)}{th('GP', 'gp', !showCosts)}
            {th('GP %', 'gpPct', !showCosts)}{th('GP Share', 'gpShare', !showCosts)}
            
          </tr></thead>
          <tbody className="text-center divide-y divide-slate-50">
            {visible.length === 0 && <NoData isTable colSpan={15} title="NO CATEGORIES FOUND" message="Try another search or section." />}
            {visible.map(r => (
              <tr key={r.key} className="hover:bg-slate-50/60 transition-colors cursor-pointer group" onClick={() => setSelected(r.key)}>
                <td><ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#D4AF37]" /></td>
                <td className="font-bold text-slate-800">{r.name}</td>
                <td className="text-slate-500 font-medium">{r.group}</td>
                <td className="font-mono text-slate-600">{r.skus}</td><td className="font-mono text-slate-600">{f0(r.paid)}</td><td className="font-mono text-slate-600">{f0(r.free)}</td>
                <td className="font-mono font-black text-[#B8860B]">{f2(r.sales)}</td>
                <td className="font-mono text-indigo-600">{pct1(r.salesShare)}</td>
                <td className="font-mono text-slate-600">{f2(r.avgPrice)}</td>
                {showCosts && <>
                  <td className="font-mono text-slate-600">{f2(r.unitCost)}</td>
                  <td className={`font-mono ${r.gpUnit < 0 ? 'text-red-600' : 'text-slate-600'}`}>{f2(r.gpUnit)}</td>
                  <td className={`font-mono font-bold ${r.gp < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{f2(r.gp)}</td>
                  <td><Badge tone={gpTone(r.gpPct)}>{pct1(r.gpPct)}</Badge></td>
                  <td className="font-mono text-indigo-600">{pct1(r.gpShare)}</td>
                                  </>}
              </tr>
            ))}
            {visible.length > 0 && (
              <tr className="bg-slate-50 font-black border-t-2 border-slate-200">
                <td /><td className="py-4 text-slate-800 uppercase tracking-wider">Total</td><td /><td />
                <td className="font-mono">{f0(tot.paid)}</td><td className="font-mono">{f0(tot.free)}</td>
                <td className="font-mono text-[#B8860B]">{f2(tot.sales)}</td><td /><td />
                {showCosts && <><td /><td /><td className={`font-mono ${tot.gp < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{f2(tot.gp)}</td>
                  <td><Badge tone={gpTone(tot.gpPct)}>{pct1(tot.gpPct)}</Badge></td><td /></>}
                              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
