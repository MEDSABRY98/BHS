'use client';

import { useState } from 'react';
import { FileDown, FileSpreadsheet, FileText, Package, Search, Users, X } from 'lucide-react';
import { exportMarginExcel, exportMarginPdf, marginOf } from '../Utils/CustomerMarginReports';

interface Props {
  customer: any;
  subs: any[];
  isGenerating: boolean;
  showCosts: boolean;
  onClose: () => void;
  onStandardExcel: (c: any) => void;
  onStandardPdf: (c: any) => void;
  onAnalysis: (c: any, mode: 'pdf' | 'excel') => void;
}

/** Customer card: a "Reports" tab (the customer's own reports) and a "Sub Customers" tab (reports per sub name). */
export default function CustomerCard({ customer, subs, isGenerating, showCosts, onClose, onStandardExcel, onStandardPdf, onAnalysis }: Props) {
  const [detailTab, setDetailTab] = useState<'reports' | 'products' | 'subs'>('reports');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const filteredProducts = q ? customer.products.filter((p: any) => `${p.product || ''} ${p.barcode || ''}`.toLowerCase().includes(q)) : customer.products;
  const filteredSubs = q ? subs.filter((sub) => String(sub.customer || '').toLowerCase().includes(q)) : subs;
  return (
          <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-md animate-in fade-in duration-300" onClick={() => onClose()} />
            <div className="relative bg-white rounded-[28px] shadow-2xl w-full max-w-6xl max-h-[85vh] flex flex-col animate-in zoom-in-95 duration-300 border border-white/20 overflow-hidden">
              <div className="flex items-start justify-between gap-4 px-8 pt-7 pb-4">
                <div className="min-w-0">
                  <h2 className="text-xl font-black text-slate-900 tracking-tight truncate" title={customer.customer}>{customer.customer}</h2>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mt-1">{customer.products.length} items · {subs.length} sub customers</p>
                </div>
                <button onClick={() => onClose()} className="p-2 text-slate-400 hover:text-slate-600 bg-slate-50 hover:bg-slate-100 rounded-full transition-colors shrink-0">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="px-8">
                <div className="flex bg-slate-100 p-1 rounded-2xl">
                  {([['reports', 'Reports', FileDown], ['products', 'Products', Package], ['subs', 'Sub Customers', Users]] as const).map(([key, label, Icon]) => (
                    <button
                      key={key}
                      onClick={() => { setDetailTab(key); setQuery(''); }}
                      className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${detailTab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                    >
                      <Icon className="w-4 h-4" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex-1 overflow-y-auto px-8 py-6">
                {detailTab !== 'reports' && (detailTab === 'products' ? customer.products.length > 0 : subs.length > 0) && (
                  <div className="relative mb-4 group">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#B8860B] transition-colors" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={detailTab === 'products' ? 'Search products or barcode...' : 'Search sub customers...'}
                      className="w-full pl-10 pr-4 py-2 bg-white focus:border-[#D4AF37] outline-none text-sm font-medium rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]"
                    />
                  </div>
                )}
                {detailTab === 'reports' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-slate-200/70 p-5">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Standard</p>
                      <div className="flex gap-2">
                        <button onClick={() => onStandardExcel(customer)} disabled={isGenerating} className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-[#D4AF37] text-emerald-600 rounded-lg text-xs font-bold hover:bg-slate-900 hover:text-white transition-all disabled:opacity-30"><FileSpreadsheet className="w-4 h-4" />Excel</button>
                        <button onClick={() => onStandardPdf(customer)} disabled={isGenerating} className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-red-200 text-red-600 rounded-lg text-xs font-bold hover:bg-red-600 hover:text-white hover:border-red-600 transition-all disabled:opacity-30"><FileText className="w-4 h-4" />PDF</button>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200/70 p-5">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Analysis</p>
                      <div className="flex gap-2">
                        <button onClick={() => onAnalysis(customer, 'excel')} disabled={isGenerating} className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-[#D4AF37] text-emerald-600 rounded-lg text-xs font-bold hover:bg-slate-900 hover:text-white transition-all disabled:opacity-30"><FileSpreadsheet className="w-4 h-4" />Excel</button>
                        <button onClick={() => onAnalysis(customer, 'pdf')} disabled={isGenerating} className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-red-200 text-red-600 rounded-lg text-xs font-bold hover:bg-red-600 hover:text-white hover:border-red-600 transition-all disabled:opacity-30"><FileText className="w-4 h-4" />PDF</button>
                      </div>
                    </div>
                  </div>
                ) : detailTab === 'products' ? (
                  customer.products.length === 0 ? (
                    <div className="py-10 text-center text-sm font-semibold text-slate-400">No products</div>
                  ) : (
                    <div className="space-y-3">
                      {showCosts && (
                        <div className="flex items-center justify-end gap-2">
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-1">Profit / Loss</span>
                          <button onClick={() => void exportMarginExcel(customer)} className="p-2 bg-white border border-[#D4AF37] text-emerald-600 rounded-lg hover:bg-slate-900 hover:text-white transition-all" title="Profit / Loss Excel"><FileSpreadsheet className="w-4 h-4" /></button>
                          <button onClick={() => void exportMarginPdf(customer)} className="p-2 bg-white border border-red-200 text-red-600 rounded-lg hover:bg-red-600 hover:text-white hover:border-red-600 transition-all" title="Profit / Loss PDF"><FileText className="w-4 h-4" /></button>
                        </div>
                      )}
                      <div className="rounded-2xl border border-slate-200/60 overflow-hidden">
                        <table className="w-full table-fixed">
                          <thead className="bg-slate-900">
                            <tr>
                              <th className="py-3 px-4 text-center text-xs font-bold text-slate-100 uppercase tracking-wider">Product</th>
                              <th className="py-3 px-2 text-center text-xs font-bold text-slate-100 uppercase tracking-wider w-[90px]">Price</th>
                              {showCosts && <th className="py-3 px-2 text-center text-xs font-bold text-slate-100 uppercase tracking-wider w-[90px]">Cost</th>}
                              {showCosts && <th className="py-3 px-2 text-center text-xs font-bold text-slate-100 uppercase tracking-wider w-[90px]">Diff</th>}
                              {showCosts && <th className="py-3 px-2 text-center text-xs font-bold text-slate-100 uppercase tracking-wider w-[70px]">%</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50">
                            {filteredProducts.map((p: any, i: number) => {
                              const m = marginOf(p);
                              return (
                                <tr key={i} className="hover:bg-slate-50 transition-colors">
                                  <td className="py-2.5 px-4 text-center text-sm font-semibold text-slate-800 truncate" title={`${p.barcode} · ${p.product}`}>
                                    <span className="block truncate">{p.product}</span>
                                    <span className="block text-[10px] font-bold text-slate-400">{p.barcode}</span>
                                  </td>
                                  <td className="py-2.5 px-2 text-center text-xs font-bold text-slate-700">{m.sell.toFixed(2)}</td>
                                  {showCosts && <td className="py-2.5 px-2 text-center text-xs font-bold text-slate-500">{m.cost.toFixed(2)}</td>}
                                  {showCosts && <td className={`py-2.5 px-2 text-center text-xs font-bold ${m.diff < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{m.diff.toFixed(2)}</td>}
                                  {showCosts && <td className={`py-2.5 px-2 text-center text-xs font-bold ${m.diff < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{m.pct.toFixed(1)}%</td>}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )
                ) : subs.length === 0 ? (
                  <div className="py-10 text-center text-sm font-semibold text-slate-400">No sub customers</div>
                ) : (
                  <div className="rounded-2xl border border-slate-200/60 overflow-hidden">
                    <table className="w-full table-fixed">
                      <thead className="bg-slate-900">
                        <tr>
                          <th className="py-3 px-5 text-center text-xs font-bold text-slate-100 uppercase tracking-wider">Sub Customer</th>
                          <th className="py-3 px-3 text-center text-xs font-bold text-slate-100 uppercase tracking-wider w-[70px]">Items</th>
                          <th className="py-3 px-3 text-center text-xs font-bold text-slate-100 uppercase tracking-wider w-[110px]">Standard</th>
                          <th className="py-3 px-3 text-center text-xs font-bold text-slate-100 uppercase tracking-wider w-[110px]">Analysis</th>
                          {showCosts && <th className="py-3 px-3 text-center text-xs font-bold text-slate-100 uppercase tracking-wider w-[110px]">Profit</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {filteredSubs.map((sub, i) => (
                          <tr key={`${sub.customerId}-${i}`} className="hover:bg-slate-50 transition-colors">
                            <td className="py-2.5 px-5 text-center text-sm font-semibold text-slate-800 truncate" title={sub.customer}>{sub.customer}</td>
                            <td className="py-2.5 px-3 text-center text-xs font-bold text-slate-600">{sub.products.length}</td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center justify-center gap-2">
                                <button onClick={() => onStandardExcel(sub)} disabled={isGenerating} className="p-2 bg-white border border-[#D4AF37] text-emerald-600 rounded-lg hover:bg-slate-900 hover:text-white transition-all disabled:opacity-30" title="Standard Excel"><FileSpreadsheet className="w-4 h-4" /></button>
                                <button onClick={() => onStandardPdf(sub)} disabled={isGenerating} className="p-2 bg-white border border-red-200 text-red-600 rounded-lg hover:bg-red-600 hover:text-white hover:border-red-600 transition-all disabled:opacity-30" title="Standard PDF"><FileText className="w-4 h-4" /></button>
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center justify-center gap-2">
                                <button onClick={() => onAnalysis(sub, 'excel')} disabled={isGenerating} className="p-2 bg-white border border-[#D4AF37] text-emerald-600 rounded-lg hover:bg-slate-900 hover:text-white transition-all disabled:opacity-30" title="Analysis Excel"><FileSpreadsheet className="w-4 h-4" /></button>
                                <button onClick={() => onAnalysis(sub, 'pdf')} disabled={isGenerating} className="p-2 bg-white border border-red-200 text-red-600 rounded-lg hover:bg-red-600 hover:text-white hover:border-red-600 transition-all disabled:opacity-30" title="Analysis PDF"><FileText className="w-4 h-4" /></button>
                              </div>
                            </td>
                            {showCosts && (
                              <td className="py-2.5 px-3">
                                <div className="flex items-center justify-center gap-2">
                                  <button onClick={() => void exportMarginExcel(sub)} className="p-2 bg-white border border-[#D4AF37] text-emerald-600 rounded-lg hover:bg-slate-900 hover:text-white transition-all" title="Profit / Loss Excel"><FileSpreadsheet className="w-4 h-4" /></button>
                                  <button onClick={() => void exportMarginPdf(sub)} className="p-2 bg-white border border-red-200 text-red-600 rounded-lg hover:bg-red-600 hover:text-white hover:border-red-600 transition-all" title="Profit / Loss PDF"><FileText className="w-4 h-4" /></button>
                                </div>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
  );
}
