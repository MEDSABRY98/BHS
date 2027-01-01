'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileSpreadsheet, Search } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { toast } from '@/app/Components/Notification';
import SalesTabLoader from '@/app/SalesAnalysis/Shared/TabLoader';
import ProductCard from './ProductCard';
import { exportProductListExcel, productSummary } from './ProductReports';

const ITEMS_PER_PAGE = 50;

export default function ByProductsTab({ productList, loading, showCosts = true }: { productList: any[]; loading: boolean; showCosts?: boolean }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<any | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return productList;
    return productList.filter(
      (p) => `${p.product} ${p.barcode} ${p.productId}`.toLowerCase().includes(q) || p.allNames?.some((n: string) => n.includes(q)) || p.allBarcodes?.some((b: string) => b.includes(q)),
    );
  }, [productList, query]);
  useEffect(() => setPage(1), [query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const current = Math.min(page, totalPages);
  const shown = filtered.slice((current - 1) * ITEMS_PER_PAGE, current * ITEMS_PER_PAGE);

  if (loading) return <SalesTabLoader />;

  return (
    <div className="space-y-6">
      <div className="flex justify-center pt-2">
        <div className="flex items-center gap-3 w-full max-w-2xl">
          <div className="relative flex-1 group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-green-600 transition-colors" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products or barcode..." className="w-full pl-10 pr-4 py-2 bg-white focus:border-[#D4AF37] outline-none text-sm font-medium rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]" />
          </div>
          <button
            onClick={() => void exportProductListExcel(filtered, showCosts).catch(() => toast.error('Could not create the file'))}
            disabled={!filtered.length}
            className="h-10 w-10 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 shadow-sm disabled:opacity-30 shrink-0"
            title="Products Excel"
          >
            <FileSpreadsheet className="h-5 w-5" />
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <NoData />
      ) : (
        <div className="space-y-5">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead>
                <tr className="bg-black text-[11px] font-black uppercase tracking-[0.15em] text-white text-center border-b-2 border-[#C4A052]">
                  {['Barcode', 'Product', 'Customers', 'Most Price', 'Last Price', ...(showCosts ? ['Cost', 'Diff', '%'] : [])].map((h) => (
                    <th key={h} className="px-3 py-4 text-center whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((p, i) => {
                  const r = productSummary(p);
                  const tone = r.diff < 0 ? 'text-red-600' : 'text-emerald-600';
                  const td = 'px-3 py-3 text-xs font-bold whitespace-nowrap';
                  return (
                    <tr key={`${p.productId || p.barcode}-${i}`} onClick={() => setSelected(p)} className="cursor-pointer text-center hover:bg-slate-50 transition-colors">
                      <td className={`${td} text-slate-500`}>{p.barcode}</td>
                      <td className="px-3 py-3 text-sm font-semibold text-slate-800">{p.product}</td>
                      <td className={`${td} text-slate-600`}>{r.count}</td>
                      <td className={`${td} text-slate-900`}>{r.most.toFixed(2)}</td>
                      <td className={`${td} text-slate-700`}>{r.last.toFixed(2)}</td>
                      {showCosts && <td className={`${td} text-slate-500`}>{r.cost.toFixed(2)}</td>}
                      {showCosts && <td className={`${td} ${tone}`}>{r.diff.toFixed(2)}</td>}
                      {showCosts && <td className={`${td} ${tone}`}>{r.pct.toFixed(1)}%</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filtered.length > ITEMS_PER_PAGE && (
            <div className="bg-white rounded-2xl border border-slate-200/60 px-6 py-4 flex items-center justify-between">
              <span className="text-sm text-slate-500 font-medium">Found {filtered.length} results</span>
              <div className="flex items-center gap-2">
                <button onClick={() => setPage(Math.max(1, current - 1))} disabled={current === 1} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40" aria-label="Previous page"><ChevronLeft className="w-5 h-5" /></button>
                <div className="px-4 py-1.5 text-sm font-bold text-slate-700 rounded-2xl border border-slate-200/60">Page {current} / {totalPages}</div>
                <button onClick={() => setPage(Math.min(totalPages, current + 1))} disabled={current === totalPages} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40" aria-label="Next page"><ChevronRight className="w-5 h-5" /></button>
              </div>
            </div>
          )}
        </div>
      )}

      {selected && <ProductCard product={selected} showCosts={showCosts} onClose={() => setSelected(null)} />}
    </div>
  );
}
