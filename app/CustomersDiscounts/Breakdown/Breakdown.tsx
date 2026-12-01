import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Loader2, Search, Table2 } from 'lucide-react';
import { exportBreakdownExcel } from './ExportExcel';
import type { CustomerView } from '../page';

interface BreakdownProps {
  customers: CustomerView[];
}

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Customer name · discount % · monthly rent amount (percentage configs = discount, fixed-amount configs = rent). */
export default function Breakdown({ customers }: BreakdownProps) {
  const [query, setQuery] = useState('');
  const [exporting, setExporting] = useState(false);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers
      .map((c) => {
        let discount = 0;
        let rent = 0;
        for (const d of c.discounts) {
          const v = Number(d.value) || 0;
          if (d.type === 'percentage') discount += v;
          else rent += v;
        }
        return { id: c.customerId, name: c.customerName, discount, rent };
      })
      .filter((r) => r.discount > 0 || r.rent > 0)
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [customers, query]);

  return (
    <div className="flex-1 overflow-y-auto p-8 animate-in fade-in duration-300">
      <div className="max-w-[1100px] mx-auto">
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="bg-[#D4AF37]/10 p-3 rounded-2xl">
              <Table2 className="w-6 h-6 text-[#D4AF37]" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              Breakdown
              <span className="text-gray-400 text-lg">({rows.length})</span>
            </h2>
            <button
              type="button"
              onClick={async () => {
                try {
                  setExporting(true);
                  await exportBreakdownExcel(rows);
                } catch (e) {
                  console.error('Breakdown export failed', e);
                  alert('Failed to export Excel.');
                } finally {
                  setExporting(false);
                }
              }}
              disabled={exporting || rows.length === 0}
              className="flex items-center justify-center p-3 bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 rounded-2xl transition-all disabled:opacity-50 shadow-sm shrink-0"
              title="Export to Excel"
            >
              {exporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileSpreadsheet className="w-5 h-5" />}
            </button>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customer..."
              className="w-full pl-9 pr-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
        </div>

        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-black text-[#D4AF37] text-xs uppercase tracking-wider">
                <th className="px-5 py-3.5 text-center font-bold">Customer Name</th>
                <th className="px-5 py-3.5 text-center font-bold w-44">Discount %</th>
                <th className="px-5 py-3.5 text-center font-bold w-56">Monthly Rent (AED)</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-5 py-12 text-center text-gray-400">No data</td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100 hover:bg-gray-50/60">
                    <td className="px-5 py-3 text-center font-semibold text-gray-900">{r.name}</td>
                    <td className="px-5 py-3 text-center tabular-nums">{r.discount > 0 ? `${money(r.discount)}%` : '-'}</td>
                    <td className="px-5 py-3 text-center tabular-nums">{r.rent > 0 ? money(r.rent) : '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
