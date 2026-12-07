'use client';

import type { Dispatch, SetStateAction } from 'react';
import { Settings2, X } from 'lucide-react';

export type AnalysisCols = { barcode: boolean; product: boolean; mostPrice: boolean; maxPrice: boolean; cost: boolean; diff: boolean; margin: boolean };

interface Props {
  showCosts: boolean;
  cols: AnalysisCols;
  setCols: Dispatch<SetStateAction<AnalysisCols>>;
  onClose: () => void;
  onGenerate: () => void;
}

export default function AnalysisColumnsModal({ showCosts, cols, setCols, onClose, onGenerate }: Props) {
  return (
            <div className="fixed inset-0 z-[1100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-md animate-in fade-in duration-300" onClick={() => onClose()} />
          <div className="relative bg-white rounded-[32px] shadow-2xl p-8 max-w-sm w-full animate-in zoom-in-95 duration-300 border border-white/20">
            <button onClick={() => onClose()} className="absolute top-6 right-6 p-2 text-slate-400 hover:text-slate-600 bg-slate-50 hover:bg-slate-100 rounded-full transition-colors">
              <X className="w-5 h-5" />
            </button>
            <div className="w-16 h-16 bg-blue-50 rounded-[24px] flex items-center justify-center mx-auto mb-6">
              <Settings2 className="w-8 h-8 text-blue-600" />
            </div>
            <h2 className="text-xl font-black text-slate-900 text-center mb-1 tracking-tight">Select Columns</h2>
            <p className="text-slate-500 text-center text-xs font-bold uppercase tracking-wider mb-8">Customize your report</p>
            
            <div className="space-y-2 mb-8">
              {Object.keys(cols).map((key) => {
                const labelMap: any = { barcode: 'Barcode', product: 'Product', mostPrice: 'Most Price', maxPrice: 'Max Price', cost: 'Cost', diff: 'Difference', margin: 'Margin %' };
                if ((key === 'cost' || key === 'diff' || key === 'margin') && !showCosts) return null;
                const isChecked = (cols as any)[key];
                
                return (
                  <label key={key} className={`flex items-center justify-between p-3.5 rounded-2xl cursor-pointer transition-all border ${isChecked ? 'bg-blue-50/50 border-blue-100 shadow-sm scale-[1.02]' : 'bg-slate-50 border-transparent hover:bg-slate-100'}`}>
                    <span className={`text-sm font-bold transition-colors ${isChecked ? 'text-blue-900' : 'text-slate-500'}`}>{labelMap[key]}</span>
                    <div className="relative flex items-center">
                      <input 
                        type="checkbox" 
                        className="sr-only" 
                        checked={isChecked} 
                        onChange={(e) => setCols(prev => ({ ...prev, [key]: e.target.checked }))} 
                      />
                      <div className={`w-12 h-6 rounded-full transition-colors duration-300 ${isChecked ? 'bg-blue-600' : 'bg-slate-200'}`}>
                        <div className={`absolute left-[2px] top-[2px] w-5 h-5 rounded-full transition-transform duration-300 flex items-center justify-center bg-white shadow-sm ${isChecked ? 'translate-x-6' : 'translate-x-0'}`} />
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <button
              onClick={onGenerate}
              className="w-full py-4 bg-slate-900 text-white font-black text-xs uppercase tracking-[0.1em] rounded-xl hover:bg-slate-800 transition-all shadow-lg flex items-center justify-center gap-2"
            >
              Generate Report
            </button>
          </div>
        </div>
  );
}
