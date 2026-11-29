'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, Save, Loader2 } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import NoData from '@/app/Components/DataState/NoDataTab';
import { fetchTransferProducts, saveTransfer } from '../Service/InventoryTransferService';
import type { TransferProduct } from '../Utils/InventoryTransferTypes';

// One row = one product. The last row is always an empty one: as soon as it gets a product, a new empty row appears (like Petty Cash).
type Row = { key: number; product: TransferProduct | null; query: string; qty: string };

export default function NewTransferTab({ onSaved }: { onSaved: () => void }) {
  const keyRef = useRef(2);
  const [products, setProducts] = useState<TransferProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Row[]>([{ key: 1, product: null, query: '', qty: '' }]);
  const [activeKey, setActiveKey] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const searchRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const qtyRefs = useRef<Record<number, HTMLInputElement | null>>({});

  useEffect(() => {
    fetchTransferProducts()
      .then(setProducts)
      .catch((e) => toast.error(e?.message || 'Failed to load products'))
      .finally(() => setLoading(false));
  }, []);

  const activeRow = rows.find((r) => r.key === activeKey) || null;
  const matches = useMemo(() => {
    if (!activeRow || activeRow.product) return [];
    const q = activeRow.query.trim().toLowerCase();
    if (!q) return [];
    const exact = products.filter((p) => p.barcode.toLowerCase() === q);
    if (exact.length) return exact;
    return products.filter((p) => p.barcode.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)).slice(0, 12);
  }, [products, activeRow]);

  const patch = (key: number, data: Partial<Row>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...data } : r)));

  const pick = (key: number, p: TransferProduct) => {
    setRows((prev) => {
      // the same product already in another row → just move to that row's quantity
      const dup = prev.find((r) => r.key !== key && r.product?.productId === p.productId);
      if (dup) {
        setTimeout(() => qtyRefs.current[dup.key]?.focus(), 0);
        return prev.map((r) => (r.key === key ? { ...r, product: null, query: '' } : r));
      }
      const next = prev.map((r) => (r.key === key ? { ...r, product: p, query: p.name } : r));
      if (next[next.length - 1].product) next.push({ key: keyRef.current++, product: null, query: '', qty: '' });
      setTimeout(() => qtyRefs.current[key]?.focus(), 0);
      return next;
    });
    setActiveKey(null);
  };

  const removeRow = (key: number) =>
    setRows((prev) => {
      const next = prev.filter((r) => r.key !== key);
      return next.length ? next : [{ key: keyRef.current++, product: null, query: '', qty: '' }];
    });

  const filled = rows.filter((r) => r.product);
  const totalQty = filled.reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const invalid = filled.some((r) => !(Number(r.qty) > 0));

  const save = async () => {
    if (!filled.length || invalid || saving) return;
    setSaving(true);
    try {
      const { transferId } = await saveTransfer(filled.map((r) => ({ productId: r.product!.productId, qty: Number(r.qty) })));
      setRows([{ key: keyRef.current++, product: null, query: '', qty: '' }]);
      toast.success(`Transfer ${transferId} saved successfully!`);
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || 'Failed to save transfer');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black text-slate-900">New Transfer</h1>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-visible">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-900 text-[#D4AF37] text-xs uppercase tracking-wider">
              <th className="px-3 py-3 text-center w-12 rounded-tl-2xl">#</th>
              <th className="px-3 py-3 text-center w-56">Barcode</th>
              <th className="px-3 py-3 text-center">Product</th>
              <th className="px-3 py-3 text-center w-40">Qty</th>
              <th className="px-3 py-3 w-12 rounded-tr-2xl" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const isLast = i === rows.length - 1;
              return (
                <tr key={r.key} className="border-t border-slate-100">
                  <td className="px-3 py-2 text-center text-slate-500">{i + 1}</td>
                  <td className="px-3 py-2 text-center font-mono text-xs">{r.product?.barcode || '—'}</td>
                  <td className="px-3 py-2 relative">
                    <input
                      ref={(el) => { searchRefs.current[r.key] = el; }}
                      value={r.query}
                      disabled={loading}
                      onChange={(e) => { patch(r.key, { query: e.target.value, product: null }); setActiveKey(r.key); }}
                      onFocus={() => setActiveKey(r.key)}
                      onBlur={() => setTimeout(() => setActiveKey((k) => (k === r.key ? null : k)), 150)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && r.key === activeKey && matches.length > 0) {
                          e.preventDefault();
                          pick(r.key, matches[0]);
                        }
                      }}
                      placeholder={loading ? 'Loading products…' : isLast ? 'Scan barcode or type product name' : ''}
                      autoFocus={isLast && rows.length === 1}
                      className="w-full text-center px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                    />
                    {r.key === activeKey && !r.product && r.query.trim() && matches.length === 0 && !loading && (
                      <div className="absolute z-30 left-3 right-3 top-full -mt-1 bg-white border border-slate-200 rounded-xl shadow-xl">
                        <NoData title="No Products Found" message="No product matches this barcode or name." />
                      </div>
                    )}
                    {r.key === activeKey && matches.length > 0 && (
                      <div className="absolute z-30 left-3 right-3 top-full -mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-64 overflow-y-auto">
                        {matches.map((p) => (
                          <button
                            key={p.productId}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => pick(r.key, p)}
                            className="w-full text-center px-4 py-2.5 hover:bg-amber-50 border-b border-slate-100 last:border-0 cursor-pointer"
                          >
                            <div className="text-sm font-bold text-slate-900">{p.name}</div>
                            <div className="text-xs text-slate-500 font-mono">{p.barcode || '—'}</div>
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <input
                      ref={(el) => { qtyRefs.current[r.key] = el; }}
                      type="number"
                      min="0"
                      step="any"
                      value={r.qty}
                      disabled={!r.product}
                      onChange={(e) => patch(r.key, { qty: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const next = rows[i + 1];
                          if (next) searchRefs.current[next.key]?.focus();
                        }
                      }}
                      className="w-28 text-center px-2 py-2 rounded-lg border border-slate-200 font-bold outline-none focus:border-amber-500 disabled:bg-slate-50"
                    />
                  </td>
                  <td className="px-3 py-2 text-center">
                    {(r.product || r.query) && (
                      <button onClick={() => removeRow(r.key)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer" title="Remove">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {filled.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 font-black">
                <td colSpan={3} className="px-3 py-3 text-center">TOTAL ({filled.length} products)</td>
                <td className="px-3 py-3 text-center">{Math.round(totalQty * 1000) / 1000}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <button
          onClick={save}
          disabled={!filled.length || invalid || saving}
          className="flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-900 text-[#D4AF37] font-bold text-sm disabled:opacity-40 cursor-pointer hover:bg-black"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save Transfer
        </button>
      </div>
    </div>
  );
}
