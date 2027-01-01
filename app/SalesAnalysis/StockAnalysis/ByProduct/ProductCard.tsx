'use client';

import { useState } from 'react';
import { FileSpreadsheet, FileText, Search, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { exportProductExcel, exportProductPdf, productFigures } from './ProductReports';

/** Product card: the customers who bought it, with their prices (and profit when costs are visible). */
export default function ProductCard({ product, showCosts, onClose }: { product: any; showCosts: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const { rows } = productFigures(product);
  const q = query.trim().toLowerCase();
  const shown = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
  const run = (job: Promise<void>) => void job.catch(() => toast.error('Could not create the file'));
  const th = 'py-3 px-2 text-center text-xs font-bold text-slate-100 uppercase tracking-wider';

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-md animate-in fade-in duration-300" onClick={onClose} />
      <div className="relative bg-white rounded-[28px] shadow-2xl w-full max-w-6xl max-h-[85vh] flex flex-col animate-in zoom-in-95 duration-300 overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-8 pt-7 pb-4">
          <div className="min-w-0">
            <h2 className="text-xl font-black text-slate-900 tracking-tight truncate" title={product.product}>{product.product}</h2>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mt-1">{product.barcode} · {rows.length} customers</p>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 bg-slate-50 hover:bg-slate-100 rounded-full shrink-0" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-8 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search customers..." className="w-full h-10 pl-10 pr-4 bg-white focus:border-[#D4AF37] outline-none text-sm font-medium rounded-2xl border border-slate-200/60" />
          </div>
          <button onClick={() => run(exportProductExcel(product, showCosts))} className="h-10 w-10 flex items-center justify-center bg-white border border-[#D4AF37] text-emerald-600 rounded-xl hover:bg-slate-900 hover:text-white" title="Excel">
            <FileSpreadsheet className="w-4 h-4" />
          </button>
          <button onClick={() => run(exportProductPdf(product, showCosts))} className="h-10 w-10 flex items-center justify-center bg-white border border-red-200 text-red-600 rounded-xl hover:bg-red-600 hover:text-white hover:border-red-600" title="PDF">
            <FileText className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-8 py-6">
          <div className="rounded-2xl border border-slate-200/60 overflow-x-auto">
            <table className="w-full table-fixed min-w-[640px]">
              <thead className="bg-slate-900">
                <tr>
                  <th className={`${th} w-[34%]`}>Customer</th>
                  <th className={th}>Most Price</th>
                  <th className={th}>Last Price</th>
                  {showCosts && <th className={th}>Cost</th>}
                  {showCosts && <th className={th}>Diff</th>}
                  {showCosts && <th className={th}>%</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {shown.map((r) => (
                  <tr key={r.name} className="hover:bg-slate-50 text-center">
                    <td className="py-2.5 px-4 text-sm font-semibold text-slate-800 truncate" title={r.name}>{r.name}</td>
                    <td className="py-2.5 px-2 text-xs font-bold text-slate-700">{r.price.toFixed(2)}</td>
                    <td className="py-2.5 px-2 text-xs font-bold text-slate-500">{r.last.toFixed(2)}</td>
                    {showCosts && <td className="py-2.5 px-2 text-xs font-bold text-slate-500">{r.cost.toFixed(2)}</td>}
                    {showCosts && <td className={`py-2.5 px-2 text-xs font-bold ${r.diff < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{r.diff.toFixed(2)}</td>}
                    {showCosts && <td className={`py-2.5 px-2 text-xs font-bold ${r.diff < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{r.pct.toFixed(1)}%</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {!shown.length && <div className="py-10 text-center text-sm font-semibold text-slate-400">No customers</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
