'use client';

import { FileDown, FileText, Search } from 'lucide-react';

interface Props {
  count: number;
  showCosts: boolean;
  onClose: () => void;
  onStock: () => void;
  onProfit: () => void;
  onPricelist: (strategy: 'most' | 'max') => void;
}

export default function BulkExportModal({ count, showCosts, onClose, onStock, onProfit, onPricelist }: Props) {
  return (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-md animate-in fade-in duration-300" onClick={() => onClose()} />
          <div className="relative bg-white rounded-[40px] shadow-2xl p-10 max-w-sm w-full animate-in zoom-in-95 duration-300 border border-white/20">
            <div className="w-20 h-20 bg-amber-50 rounded-[30px] flex items-center justify-center mx-auto mb-8">
              <FileDown className="w-10 h-10 text-green-600" />
            </div>
            <h2 className="text-2xl font-black text-slate-900 text-center mb-2 tracking-tight">Bulk Document Engine</h2>
            <p className="text-slate-400 text-center text-xs font-bold uppercase tracking-[0.1em] mb-10">Exporting {count} entities</p>
            <div className="flex flex-col gap-4">
              <button
                onClick={() => onStock()}
                className="w-full py-5 bg-slate-900 text-white font-black text-xs uppercase tracking-[0.1em] rounded-2xl hover:bg-slate-800 transition-all shadow-xl flex items-center justify-center gap-3"
              >
                <div className="w-6 h-6 bg-white/10 rounded-lg flex items-center justify-center">
                  <FileText className="w-3.5 h-3.5" />
                </div>
                Generate Stock Reports
              </button>

              {showCosts && (
                <button
                  onClick={onProfit}
                  className="w-full py-5 bg-slate-900 text-white font-black text-xs uppercase tracking-[0.1em] rounded-2xl hover:bg-emerald-500 transition-all shadow-xl flex items-center justify-center gap-3"
                >
                  <div className="w-6 h-6 bg-white/10 rounded-lg flex items-center justify-center">
                    <Search className="w-3.5 h-3.5" />
                  </div>
                  Generate Profit Analysis
                </button>
              )}

              <div className="space-y-2 mt-2">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-center mb-2">Price List Exports</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => onPricelist('most')}
                    className="py-5 bg-indigo-600 text-white font-black text-[10px] uppercase tracking-widest rounded-2xl hover:bg-indigo-700 transition-all shadow-lg flex flex-col items-center gap-2"
                  >
                    <span className="text-white/70 text-[8px]">Mode 1</span>
                    <span>Most Price</span>
                  </button>
                  <button
                    onClick={() => onPricelist('max')}
                    className="py-5 bg-amber-100 text-amber-700 font-black text-[10px] uppercase tracking-widest rounded-2xl hover:bg-amber-200 transition-all shadow-sm flex flex-col items-center gap-2"
                  >
                    <span className="text-amber-500/70 text-[8px]">Mode 2</span>
                    <span>Max Price</span>
                  </button>
                </div>
              </div>

            </div>
            <button onClick={() => onClose()} className="mt-8 w-full text-xs font-black text-slate-400 hover:text-slate-600 uppercase tracking-widest transition-colors">Abort Engine</button>
          </div>
        </div>
  );
}
