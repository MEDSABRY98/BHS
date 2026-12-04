import React, { useEffect, useRef, useState } from "react";
import NoData from '@/app/Components/DataState/NoDataTab';
import { Info, Loader2, Search, CheckCircle, ChevronDown, PlusCircle, Plus, Trash2, X } from "lucide-react";

type AllCustomerItem = {
  id: string;
  name: string;
};

type ConfigType = "percentage" | "fixed_amount";
type Line = { key: number; name: string; type: ConfigType; value: string };

interface AddDiscountProps {
  handleAddSubmit: (items: { name: string; type: ConfigType; value: string }[]) => void;
  addError: string;
  loadingAllCustomers: boolean;
  addSearch: string;
  setAddSearch: (s: string) => void;
  filteredAllCustomers: AllCustomerItem[];
  selectedAddCustomerId: string;
  setSelectedAddCustomerId: (id: string) => void;
  startMonth: string; // "YYYY-MM"
  setStartMonth: (v: string) => void;
  isSubmitting: boolean;
  onClose: () => void;
}

const inputCls =
  "w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#D4AF37] focus:bg-white transition-all text-gray-900 font-medium text-sm";

/** Pop-up with a FIXED height: customer drop-down, start month, then one or more lines (e.g. a fixed amount + a rent). */
export default function AddDiscount({
  handleAddSubmit,
  addError,
  loadingAllCustomers,
  addSearch,
  setAddSearch,
  filteredAllCustomers,
  selectedAddCustomerId,
  setSelectedAddCustomerId,
  startMonth,
  setStartMonth,
  isSubmitting,
  onClose,
}: AddDiscountProps) {
  const [open, setOpen] = useState(false);
  const [selectedName, setSelectedName] = useState('');
  const [lines, setLines] = useState<Line[]>([{ key: 1, name: '', type: 'fixed_amount', value: '' }]);
  const nextKey = useRef(2);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (boxRef.current && !boxRef.current.contains(t) && !listRef.current?.contains(t)) {
        setOpen(false);
        setAddSearch('');
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [setAddSearch]);

  const updateLine = (key: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const addLine = () => setLines((prev) => [...prev, { key: nextKey.current++, name: '', type: 'fixed_amount', value: '' }]);
  const removeLine = (key: number) => setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    handleAddSubmit(lines.map(({ name, type, value }) => ({ name, type, value })));
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={submit}
        className="w-full max-w-5xl h-[600px] max-h-[92vh] flex flex-col bg-white rounded-3xl shadow-2xl animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* header */}
        <div className="flex items-center justify-between px-8 pt-6 pb-4 shrink-0">
          <h2 className="text-2xl font-bold text-gray-900">Add New</h2>
          <button type="button" onClick={onClose} className="p-2 rounded-xl text-gray-400 hover:text-gray-900 hover:bg-gray-100 transition-all" title="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* customer drop-down */}
        <div className="px-8 shrink-0 flex items-end gap-4">
          <div className="w-48 shrink-0">
            <label className="block text-sm font-bold text-gray-900 mb-2">Starts From</label>
            <input
              type="month"
              value={startMonth}
              onChange={(e) => setStartMonth(e.target.value)}
              className="w-full px-4 py-3.5 bg-gray-50 border border-gray-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#D4AF37] focus:bg-white transition-all text-gray-900 font-bold text-sm"
              required
            />
          </div>
          <div className="flex-1 min-w-0" ref={boxRef}>
          <label className="block text-sm font-bold text-gray-900 mb-2">Customer</label>
          <div className="relative">
            <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search & select customer..."
              value={open ? addSearch : selectedName || addSearch}
              onFocus={() => {
                setOpen(true);
                if (selectedName) setAddSearch('');
              }}
              onChange={(e) => {
                setAddSearch(e.target.value);
                setOpen(true);
              }}
              className="w-full pl-12 pr-10 py-3.5 bg-gray-50 border border-gray-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#D4AF37] focus:bg-white transition-all text-gray-900 font-medium"
            />
            <ChevronDown className={`w-5 h-5 absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none transition-transform ${open ? 'rotate-180' : ''}`} />
            {open && (
              <div ref={listRef} className="absolute z-30 left-0 right-0 top-full mt-1.5 max-h-48 overflow-y-auto bg-white border border-gray-200 rounded-2xl shadow-xl divide-y divide-gray-100 custom-scrollbar">
                {loadingAllCustomers ? (
                  <div className="p-6 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#D4AF37]" /></div>
                ) : filteredAllCustomers.length === 0 ? (
                  <NoData message="No customers found" />
                ) : (
                  filteredAllCustomers.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => {
                        setSelectedAddCustomerId(c.id);
                        setSelectedName(c.name);
                        setAddSearch('');
                        setOpen(false);
                      }}
                      className={`px-4 py-3 cursor-pointer transition-all flex items-center justify-between ${
                        selectedAddCustomerId === c.id ? 'bg-[#D4AF37]/10 text-gray-900 font-bold' : 'hover:bg-gray-50 text-gray-700'
                      }`}
                    >
                      {c.name}
                      {selectedAddCustomerId === c.id && <CheckCircle className="w-5 h-5 text-[#D4AF37]" />}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
          </div>
        </div>

        {/* body: start month + config lines */}
        <div className="flex-1 min-h-0 overflow-y-auto px-8 py-4 custom-scrollbar">
          {/* config lines */}
          {(
            <div className="space-y-5">
              {addError && (
                <div className="p-3 bg-red-50 text-red-700 rounded-2xl font-medium border border-red-100 flex items-center gap-3 text-sm">
                  <Info className="w-5 h-5 text-red-500 shrink-0" />
                  {addError}
                </div>
              )}

              {/* lines: description / type / value (+ another line when needed, e.g. fixed + rent) */}
              <div className="space-y-3">
                <div className="hidden sm:grid grid-cols-[1fr_1fr_1fr_36px] gap-3 text-xs font-black uppercase tracking-wider text-gray-400 px-1">
                  <span>Description</span>
                  <span>Type</span>
                  <span>Value</span>
                  <span />
                </div>
                {lines.map((l) => (
                  <div key={l.key} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_36px] gap-3 items-center">
                    <input
                      type="text"
                      placeholder="e.g. Shop Rent"
                      value={l.name}
                      onChange={(e) => updateLine(l.key, { name: e.target.value })}
                      className={inputCls}
                      required
                    />
                    <div className="flex bg-gray-50 p-1 rounded-2xl border border-gray-200 h-[46px]">
                      {(['fixed_amount', 'percentage'] as ConfigType[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => updateLine(l.key, { type: t })}
                          className={`flex-1 rounded-xl font-bold text-sm transition-all ${
                            l.type === t ? 'bg-white text-gray-900 shadow-sm border border-gray-100' : 'text-gray-500 hover:text-gray-700'
                          }`}
                        >
                          {t === 'fixed_amount' ? 'Fixed' : 'Percent'}
                        </button>
                      ))}
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        placeholder="e.g. 500"
                        value={l.value}
                        onChange={(e) => updateLine(l.key, { value: e.target.value })}
                        className={`${inputCls} pr-12 font-bold`}
                        required
                        min="0"
                        step="0.01"
                      />
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-xs pointer-events-none">
                        {l.type === 'percentage' ? '%' : 'AED'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeLine(l.key)}
                      disabled={lines.length === 1}
                      className="p-2 rounded-xl text-gray-400 hover:text-red-600 hover:bg-red-50 transition-all disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400"
                      title="Remove line"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={addLine}
                  className="flex items-center justify-center w-10 h-10 rounded-2xl border border-dashed border-[#D4AF37]/60 text-[#B8860B] hover:bg-[#D4AF37]/10 transition-all"
                  title="Add another line"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* footer */}
        <div className="px-8 py-5 border-t border-gray-100 flex justify-end shrink-0">
          <button
            type="submit"
            disabled={isSubmitting || !selectedAddCustomerId || loadingAllCustomers}
            className="bg-[#D4AF37] hover:bg-[#C5A030] text-gray-900 font-bold px-8 py-3.5 rounded-2xl transition-all shadow-lg hover:shadow-xl flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed text-base"
          >
            {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <PlusCircle className="w-5 h-5" />}
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
