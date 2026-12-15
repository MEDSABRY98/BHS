import { useMemo, useState } from 'react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { FileSpreadsheet, Loader2, Pencil, Plus, Search, Table2, Trash2 } from 'lucide-react';
import { exportBreakdownExcel } from './ExportExcel';
import type { CustomerView } from '../page';
import EditConfigsModal, { type BreakdownConfigEdit } from './EditConfigsModal';
import { useModuleRights } from '@/app/Components/Auth/useModuleRights';

interface BreakdownProps {
  customers: CustomerView[];
  onAdd?: () => void;
  onSaveEdits?: (items: BreakdownConfigEdit[]) => Promise<boolean>;
  onDeleteCustomer?: (customerName: string, ids: string[]) => void;
}

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Customer name · discount % · monthly rent amount (percentage configs = discount, fixed-amount configs = rent). */
export default function Breakdown({ customers, onAdd, onSaveEdits, onDeleteCustomer }: BreakdownProps) {
  const rights = useModuleRights('customers-discounts');
  const [query, setQuery] = useState('');
  const [exporting, setExporting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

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
        return { id: c.customerId, name: c.customerName, discount, rent, configs: c.discounts };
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
            {onAdd && (
              <button
                type="button"
                onClick={onAdd}
                className="flex items-center justify-center p-3 bg-[#D4AF37]/10 text-[#B8860B] hover:bg-[#D4AF37]/20 border border-[#D4AF37]/40 rounded-2xl transition-all shadow-sm shrink-0"
                title="Add New"
              >
                <Plus className="w-5 h-5" />
              </button>
            )}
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
                <th className="px-5 py-3.5 text-center font-bold w-32">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <NoData isTable colSpan={4} />
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100 hover:bg-gray-50/60">
                    <td className="px-5 py-3 text-center font-semibold text-gray-900">{r.name}</td>
                    <td className="px-5 py-3 text-center tabular-nums">{r.discount > 0 ? `${money(r.discount)}%` : '-'}</td>
                    <td className="px-5 py-3 text-center tabular-nums">{r.rent > 0 ? money(r.rent) : '-'}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-center gap-2">
                        {rights.canEdit && (
                          <button
                            type="button"
                            onClick={() => setEditingId(r.id)}
                            className="p-2 rounded-xl text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-100 transition-all"
                            title="Edit"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {rights.canDelete && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomer?.(r.name, r.configs.map((d) => d.id))}
                            className="p-2 rounded-xl text-red-600 bg-red-50 hover:bg-red-100 border border-red-100 transition-all"
                            title="Delete all configs of this customer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {editingId && onSaveEdits && (() => {
        const r = rows.find((x) => x.id === editingId);
        if (!r) return null;
        return (
          <EditConfigsModal
            customerName={r.name}
            configs={r.configs.map((d) => ({ id: d.id, name: d.name, type: d.type === 'percentage' ? 'percentage' : 'fixed_amount', value: Number(d.value) || 0 }))}
            onClose={() => setEditingId(null)}
            onSave={onSaveEdits}
          />
        );
      })()}
    </div>
  );
}
