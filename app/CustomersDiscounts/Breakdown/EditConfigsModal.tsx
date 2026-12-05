import React, { useEffect, useState } from 'react';
import { toast } from '@/app/Components/Notification';
import { getDiscountStarts } from '../Service/discounts_service';
import { Loader2, Save, Trash2, X } from 'lucide-react';

type ConfigType = 'percentage' | 'fixed_amount';

export type BreakdownConfig = { id: string; name: string; type: ConfigType; value: number };
export type BreakdownConfigEdit = { id: string; name: string; type: ConfigType; value: string; remove: boolean; start: string; startOriginal: string };

interface EditConfigsModalProps {
  customerName: string;
  configs: BreakdownConfig[];
  onClose: () => void;
  /** returns true when everything was saved (the pop-up then closes) */
  onSave: (items: BreakdownConfigEdit[]) => Promise<boolean>;
}

const inputCls =
  'w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#D4AF37] focus:bg-white transition-all text-gray-900 font-medium text-sm';

/** Edit the configs (discounts / rents) of one customer; the trash marks a line for deletion, Save applies everything. */
export default function EditConfigsModal({ customerName, configs, onClose, onSave }: EditConfigsModalProps) {
  const [items, setItems] = useState<BreakdownConfigEdit[]>(() =>
    configs.map((c) => ({ id: c.id, name: c.name, type: c.type, value: String(c.value), remove: false, start: '', startOriginal: '' })),
  );
  const [startsLoaded, setStartsLoaded] = useState(false);

  // the current start month of every config (its first settlement month)
  useEffect(() => {
    let alive = true;
    getDiscountStarts(configs.map((c) => c.id))
      .then((res) => {
        if (!alive) return;
        if (!res.success) toast.error(res.error);
        if (res.success) setItems((prev) => prev.map((i) => ({ ...i, start: res.starts[i.id] || '', startOriginal: res.starts[i.id] || '' })));
        setStartsLoaded(true);
      })
      .catch(() => {
        if (!alive) return;
        toast.error('Could not load the start months.');
        setStartsLoaded(true);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [saving, setSaving] = useState(false);

  const patch = (id: string, p: Partial<BreakdownConfigEdit>) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...p } : i)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (await onSave(items)) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[40] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={submit}
        className="w-full max-w-4xl max-h-[85vh] flex flex-col bg-white rounded-3xl shadow-2xl animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-8 pt-6 pb-4 shrink-0">
          <h2 className="text-xl font-bold text-gray-900 truncate">Edit — {customerName}</h2>
          <button type="button" onClick={onClose} className="p-2 rounded-xl text-gray-400 hover:text-gray-900 hover:bg-gray-100 transition-all" title="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-8 pb-4 space-y-3 custom-scrollbar">
          <div className="hidden sm:grid grid-cols-[1fr_1fr_1fr_1fr_36px] gap-3 text-xs font-black uppercase tracking-wider text-gray-400 px-1">
            <span>Starts From</span>
            <span>Description</span>
            <span>Type</span>
            <span>Value</span>
            <span />
          </div>
          {items.map((i) => (
            <div key={i.id} className={`grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_1fr_36px] gap-3 items-center ${i.remove ? 'opacity-40' : ''}`}>
              <input
                type="month"
                value={i.start}
                disabled={i.remove || !startsLoaded || !i.startOriginal}
                onChange={(e) => patch(i.id, { start: e.target.value })}
                className={`${inputCls} font-bold`}
                title="The month the discount starts from"
              />
              <input
                type="text"
                value={i.name}
                disabled={i.remove}
                onChange={(e) => patch(i.id, { name: e.target.value })}
                className={`${inputCls} ${i.remove ? 'line-through' : ''}`}
              />
              <div className="flex bg-gray-50 p-1 rounded-2xl border border-gray-200 h-[46px]">
                {(['fixed_amount', 'percentage'] as ConfigType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={i.remove}
                    onClick={() => patch(i.id, { type: t })}
                    className={`flex-1 rounded-xl font-bold text-sm transition-all ${
                      i.type === t ? 'bg-white text-gray-900 shadow-sm border border-gray-100' : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    {t === 'fixed_amount' ? 'Fixed' : 'Percent'}
                  </button>
                ))}
              </div>
              <div className="relative">
                <input
                  type="number"
                  value={i.value}
                  disabled={i.remove}
                  onChange={(e) => patch(i.id, { value: e.target.value })}
                  className={`${inputCls} pr-12 font-bold`}
                  min="0"
                  step="0.01"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-xs pointer-events-none">
                  {i.type === 'percentage' ? '%' : 'AED'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => patch(i.id, { remove: !i.remove })}
                className={`p-2 rounded-xl transition-all ${i.remove ? 'text-red-600 bg-red-50' : 'text-gray-400 hover:text-red-600 hover:bg-red-50'}`}
                title={i.remove ? 'Undo delete' : 'Delete this config'}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="px-8 py-5 border-t border-gray-100 flex justify-end shrink-0">
          <button
            type="submit"
            disabled={saving}
            className="bg-[#D4AF37] hover:bg-[#C5A030] text-gray-900 font-bold px-8 py-3.5 rounded-2xl transition-all shadow-lg flex items-center gap-3 disabled:opacity-50 text-base"
          >
            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
