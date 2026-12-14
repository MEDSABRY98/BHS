'use client';

// Supplier Comparison: pick two suppliers (searchable lists) and see every product either of them sold us,
// A→Z, with each supplier's latest purchase price side by side. The cheaper one is green.

import { useMemo, useState } from 'react';
import { ArrowLeftRight, Search } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import NiceSelect, { type NiceOption } from '@/app/Reports/Scheduled/Components/NiceSelect';
import { PurchaseRecord, Product, Supplier } from '../page';
import { FormatPurchasePrice, SamePurchasePrice } from '../Utils/PriceFormat';

interface Props {
  purchases: PurchaseRecord[];
  products: Product[];
  suppliers: Supplier[];
}

type Latest = { price: number; date: string };
type View = 'all' | 'both';

export default function SupplierComparison({ purchases, products, suppliers }: Props) {
  const [supplierA, setSupplierA] = useState('');
  const [supplierB, setSupplierB] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<View>('all');

  // only suppliers that have purchases in the current filters
  const supplierOptions = useMemo(() => {
    const used = new Set(purchases.map((p) => p.supplierId));
    return suppliers
      .filter((s) => used.has(s.id))
      .map((s) => ({ value: s.id, label: s.name || s.id }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [purchases, suppliers]);

  // products each supplier has sold us
  const productsOf = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const p of purchases) {
      if (!m.has(p.supplierId)) m.set(p.supplierId, new Set());
      m.get(p.supplierId)!.add(p.productId);
    }
    return m;
  }, [purchases]);

  // the list of the other supplier: once one is chosen, split into suppliers with common products and the rest
  const optionsFor = (other: string): NiceOption[] => {
    const base = supplierOptions.filter((s) => s.value !== other);
    const head: NiceOption = { value: '', label: 'Select supplier' };
    if (!other) return [head, ...base];
    const mine = productsOf.get(other) || new Set<string>();
    const common = (id: string) => {
      let n = 0;
      productsOf.get(id)?.forEach((p) => { if (mine.has(p)) n++; });
      return n;
    };
    const withCount = base.map((s) => ({ s, n: common(s.value) }));
    return [
      head,
      ...withCount.filter((x) => x.n > 0).map((x) => ({ ...x.s, group: 'Same products', hint: `${x.n} common product${x.n === 1 ? '' : 's'}` })),
      ...withCount.filter((x) => x.n === 0).map((x) => ({ ...x.s, group: 'Different products' })),
    ];
  };

  const nameOf = (id: string) => supplierOptions.find((s) => s.value === id)?.label || suppliers.find((s) => s.id === id)?.name || id;

  // latest purchase price of every product, for each of the two suppliers
  const rows = useMemo(() => {
    if (!supplierA || !supplierB) return [];
    const latest = (supplierId: string) => {
      const map = new Map<string, Latest>();
      for (const p of purchases) {
        if (p.supplierId !== supplierId) continue;
        const cur = map.get(p.productId);
        if (!cur || p.date > cur.date) map.set(p.productId, { price: p.unitPrice, date: p.date });
      }
      return map;
    };
    const a = latest(supplierA);
    const b = latest(supplierB);
    const byId = new Map(products.map((p) => [p.id, p]));
    const ids = new Set([...a.keys(), ...b.keys()]);
    return Array.from(ids)
      .map((id) => {
        const prod = byId.get(id);
        return { id, name: prod?.name || id, barcode: prod?.barcode || '', a: a.get(id) || null, b: b.get(id) || null };
      })
      .sort((x, y) => x.name.localeCompare(y.name));
  }, [supplierA, supplierB, purchases, products]);

  const counts = useMemo(() => ({ all: rows.length, both: rows.filter((r) => r.a && r.b).length }), [rows]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => (view === 'both' ? r.a && r.b : true))
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || r.barcode.toLowerCase().includes(q));
  }, [rows, view, search]);

  const summary = useMemo(() => {
    let aCheaper = 0;
    let bCheaper = 0;
    let same = 0;
    for (const r of rows) {
      if (!r.a || !r.b) continue;
      if (SamePurchasePrice(r.a.price, r.b.price)) same++;
      else if (r.a.price < r.b.price) aCheaper++;
      else bCheaper++;
    }
    return { aCheaper, bCheaper, same };
  }, [rows]);

  const swap = () => {
    setSupplierA(supplierB);
    setSupplierB(supplierA);
  };

  const ready = !!supplierA && !!supplierB;

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div>
        <h2 className="text-3xl font-black text-slate-900 tracking-tight">Supplier Comparison</h2>
      </div>

      {/* the two suppliers */}
      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-5">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-end">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-2">Supplier 1</p>
            <NiceSelect
              value={supplierA}
              onChange={setSupplierA}
              searchPlaceholder="Search supplier..."
              options={optionsFor(supplierB)}
            />
          </div>
          <button
            type="button"
            onClick={swap}
            disabled={!supplierA && !supplierB}
            className="h-11 w-11 mx-auto rounded-xl border border-slate-200 bg-white text-slate-400 hover:text-black hover:border-black disabled:opacity-40 flex items-center justify-center transition-all"
            title="Swap the suppliers"
            aria-label="Swap the suppliers"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-2">Supplier 2</p>
            <NiceSelect
              value={supplierB}
              onChange={setSupplierB}
              searchPlaceholder="Search supplier..."
              options={optionsFor(supplierA)}
            />
          </div>
        </div>
      </div>

      {!ready ? (
        <NoData message="Choose two suppliers to compare their prices." />
      ) : rows.length === 0 ? (
        <NoData message="Neither supplier has purchases in the current filters." />
      ) : (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <Kpi label="Products" value={counts.all} sub={`${counts.both} bought from both`} />
            <Kpi label={`${nameOf(supplierA)} cheaper`} value={summary.aCheaper} tone="emerald" />
            <Kpi label={`${nameOf(supplierB)} cheaper`} value={summary.bCheaper} tone="emerald" />
            <Kpi label="Same price" value={summary.same} />
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['all', `All products (${counts.all})`],
                  ['both', `Both suppliers (${counts.both})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setView(id)}
                  className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all ${view === id ? 'bg-[#D4AF37] text-black shadow-sm' : 'bg-white border border-slate-200 text-slate-500 hover:border-[#D4AF37] hover:text-slate-700'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative w-full md:w-96">
              <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search product name, barcode or ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-white border border-slate-200 pl-12 pr-4 py-3 rounded-2xl outline-none focus:ring-2 focus:ring-[#D4AF37]/50 focus:border-[#D4AF37] font-medium transition-all shadow-sm"
              />
            </div>
          </div>

          {shown.length === 0 ? (
            <NoData message={search ? 'No products found matching your search.' : 'No products bought from both suppliers.'} />
          ) : (
            <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse min-w-[720px]">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="px-4 py-4 text-[11px] font-black uppercase tracking-widest text-center w-14">#</th>
                      <th className="px-4 py-4 text-[11px] font-black uppercase tracking-widest text-center">Product</th>
                      <th className="px-4 py-4 text-[11px] font-black uppercase tracking-widest text-center">{nameOf(supplierA)}</th>
                      <th className="px-4 py-4 text-[11px] font-black uppercase tracking-widest text-center">{nameOf(supplierB)}</th>
                      <th className="px-4 py-4 text-[11px] font-black uppercase tracking-widest text-center">Difference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shown.map((r, i) => {
                      const both = r.a && r.b;
                      const same = both && SamePurchasePrice(r.a!.price, r.b!.price);
                      const aWins = both && !same && r.a!.price < r.b!.price;
                      const bWins = both && !same && r.b!.price < r.a!.price;
                      const diff = both ? Math.abs(r.a!.price - r.b!.price) : 0;
                      const pct = both && !same ? (diff / Math.min(r.a!.price, r.b!.price)) * 100 : 0;
                      return (
                        <tr key={r.id} className="hover:bg-slate-50/70 text-center">
                          <td className="px-4 py-3 text-xs font-black text-slate-400">{i + 1}</td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-800" dir="auto">{r.name}</p>
                            <p className="text-[11px] font-mono font-bold text-[#D4AF37]">{r.barcode || r.id}</p>
                          </td>
                          <PriceCell latest={r.a} win={!!aWins} />
                          <PriceCell latest={r.b} win={!!bWins} />
                          <td className="px-4 py-3">
                            {both ? (
                              same ? (
                                <span className="text-xs font-black text-slate-400">Same</span>
                              ) : (
                                <span className="text-sm font-black text-slate-700">
                                  {FormatPurchasePrice(diff)}
                                  <span className="block text-[11px] font-bold text-slate-400">{pct.toFixed(1)}%</span>
                                </span>
                              )
                            ) : (
                              <span className="text-slate-300 font-black">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PriceCell({ latest, win }: { latest: Latest | null; win: boolean }) {
  if (!latest) {
    return (
      <td className="px-4 py-3">
        <span className="text-slate-300 font-black">—</span>
      </td>
    );
  }
  return (
    <td className={`px-4 py-3 ${win ? 'bg-emerald-50/60' : ''}`}>
      <span className={`font-black text-base ${win ? 'text-emerald-600' : 'text-slate-900'}`}>{FormatPurchasePrice(latest.price)}</span>
      <span className="text-xs text-slate-400 ml-1">AED</span>
      <span className="block text-[11px] font-semibold text-slate-400">{latest.date}</span>
    </td>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: number; sub?: string; tone?: 'emerald' }) {
  return (
    <div className={`bg-white p-5 rounded-3xl border border-slate-100 shadow-sm border-t-4 ${tone === 'emerald' ? 'border-t-emerald-500' : 'border-t-[#D4AF37]'}`}>
      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 truncate" title={label}>{label}</p>
      <p className={`text-3xl font-black ${tone === 'emerald' ? 'text-emerald-600' : 'text-slate-900'}`}>{value.toLocaleString()}</p>
      {sub && <p className="text-xs font-bold text-slate-400 mt-1">{sub}</p>}
    </div>
  );
}
