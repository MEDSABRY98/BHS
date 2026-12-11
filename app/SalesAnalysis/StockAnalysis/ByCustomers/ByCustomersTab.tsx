'use client';

import { useState, useMemo, useEffect } from 'react';
import { SalesInvoice } from '@/app/api/Supabase/supabaseShared';;
import { Search, ChevronLeft, ChevronRight, FileSpreadsheet } from 'lucide-react';
import { useCustomerReports } from './Utils/CustomerReports';
import BulkExportModal from './Components/BulkExportModal';
import CustomerCard from './Components/CustomerCard';
import AnalysisColumnsModal, { type AnalysisCols } from './Components/AnalysisColumnsModal';
import NoData from '@/app/Components/DataState/NoDataTab';
import SalesTabLoader from '@/app/SalesAnalysis/Shared/TabLoader';

interface ByCustomersTabProps {
  customersData: any[];
  subCustomersData?: any[];
  refreshTrigger?: number;
  loading: boolean;
  showCosts?: boolean;
}

const ITEMS_PER_PAGE = 24;

export default function ByCustomersTab({ customersData, subCustomersData = [], loading, refreshTrigger, showCosts = true }: ByCustomersTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const { isGenerating, generationProgress, handleDownload, handleExportStandardExcel, handleExportAnalysisExcel, handleDownloadAllPDFs } = useCustomerReports(showCosts);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [analysisModalConfig, setAnalysisModalConfig] = useState<{ isOpen: boolean; customer: any | null; mode: 'pdf' | 'excel' | 'bulk_pdf' } | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  // Users who can't see costs: fixed columns (Barcode, Product, Most Price) and no column popup
  const BASIC_ANALYSIS_COLS = { barcode: true, product: true, mostPrice: true, maxPrice: false, cost: false, diff: false, margin: false };
  const openAnalysis = (customer: any, mode: 'pdf' | 'excel') => {
    if (showCosts) {
      setAnalysisModalConfig({ isOpen: true, customer, mode });
      return;
    }
    if (mode === 'pdf') void handleDownload(customer, 'analysis', 'most', BASIC_ANALYSIS_COLS);
    else void handleExportAnalysisExcel(customer, BASIC_ANALYSIS_COLS);
  };
  const [selectedAnalysisCols, setSelectedAnalysisCols] = useState<AnalysisCols>({ barcode: true, product: true, mostPrice: true, maxPrice: true, cost: showCosts, diff: showCosts, margin: showCosts });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const filteredCustomers = useMemo(() => {
    if (!debouncedSearchQuery.trim()) return customersData;
    const query = debouncedSearchQuery.toLowerCase().trim();
    return customersData.filter(c =>
      c.customer.toLowerCase().includes(query) ||
      c.customerId.toLowerCase().includes(query) ||
      (c.allNames && c.allNames.some((name: string) => name.includes(query)))
    );
  }, [customersData, debouncedSearchQuery]);

  const totalPages = Math.ceil(filteredCustomers.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedCustomers = filteredCustomers.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  useEffect(() => { setCurrentPage(1); }, [debouncedSearchQuery]);

  // sub customers grouped under their main customer
  const subsByMain = useMemo(() => {
    const map = new Map<string, any[]>();
    subCustomersData.forEach((sub: any) => {
      (sub.mainNames || []).forEach((m: string) => {
        map.set(m, [...(map.get(m) || []), sub]);
      });
    });
    return map;
  }, [subCustomersData]);
  const subsOf = (c: any): any[] => (subsByMain.get(String(c.customer || '').trim().toLowerCase()) || []).slice().sort((a, b) => a.customer.localeCompare(b.customer));

  const openCustomer = (c: any) => {
    setSelectedCustomer(c);
  };


  if (loading) return <SalesTabLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center justify-center pt-2">
        <div className="flex items-center gap-3 w-full max-w-2xl">
          <div className="relative flex-1 group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-green-600 transition-colors" />
            <input
              type="text"
              placeholder="Search customers..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white focus:border-[#D4AF37] outline-none transition-all text-sm font-medium rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]"
            />
          </div>
          <div className="flex flex-col items-center gap-1">
            <button
              onClick={() => setShowDownloadModal(true)}
              disabled={isGenerating || filteredCustomers.length === 0}
              className="h-10 w-10 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group disabled:opacity-30 shrink-0"
              title="Bulk Export"
            >
              <FileSpreadsheet className={`h-5 w-5 ${isGenerating ? 'opacity-50' : 'transition-transform group-hover:scale-110'}`} />
            </button>
            {isGenerating && (
              <span className="text-[8px] font-black text-green-600 uppercase animate-pulse">{generationProgress.current}/{generationProgress.total}</span>
            )}
          </div>


        </div>
      </div>

      {filteredCustomers.length === 0 ? (
        <NoData />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {paginatedCustomers.map((c, i) => {
              const subsCount = subsOf(c).length;
              return (
                <button
                  key={`${c.customerId}-${i}`}
                  type="button"
                  onClick={() => openCustomer(c)}
                  className="group text-left bg-white rounded-2xl border border-slate-200/60 p-5 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] hover:border-[#D4AF37] hover:shadow-[0_8px_24px_-6px_rgba(212,175,55,0.35)] transition-all"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-[#D4AF37] to-[#B8860B] text-white flex items-center justify-center text-base font-black shrink-0">
                      {String(c.customer || '?').trim().charAt(0).toUpperCase()}
                    </div>
                    <p className="text-sm font-bold text-slate-900 leading-snug line-clamp-2" title={c.customer}>{c.customer}</p>
                  </div>
                  <div className="flex items-center gap-2 mt-4">
                    <span className="px-2.5 py-1 bg-slate-100 text-slate-600 rounded-lg text-[11px] font-bold">{c.products.length} items</span>
                    <span className="px-2.5 py-1 bg-slate-100 text-slate-600 rounded-lg text-[11px] font-bold">{subsCount} sub</span>
                    <ChevronRight className="w-4 h-4 ml-auto text-slate-300 group-hover:text-slate-700 transition-colors" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Pagination UI */}
          {filteredCustomers.length > ITEMS_PER_PAGE && (
            <div className="bg-white overflow-hidden rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
              <div className="px-6 py-4 bg-slate-50/30 flex items-center justify-between">
                <span className="text-sm text-slate-500 font-medium">Found {filteredCustomers.length} results</span>
                <div className="flex items-center gap-2">
                  <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-all"><ChevronLeft className="w-5 h-5" /></button>
                  <div className="px-4 py-1.5 bg-white text-sm font-bold text-slate-700 rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">Page {currentPage} / {totalPages}</div>
                  <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-all"><ChevronRight className="w-5 h-5" /></button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}


      {showDownloadModal && (
        <BulkExportModal
          count={filteredCustomers.length}
          showCosts={showCosts}
          onClose={() => setShowDownloadModal(false)}
          onStock={() => { setShowDownloadModal(false); void handleDownloadAllPDFs(filteredCustomers, 'order'); }}
          onProfit={() => { setShowDownloadModal(false); setAnalysisModalConfig({ isOpen: true, customer: null, mode: 'bulk_pdf' }); }}
          onPricelist={(strategy) => { setShowDownloadModal(false); void handleDownloadAllPDFs(filteredCustomers, 'pricelist', strategy); }}
        />
      )}

      {selectedCustomer && (
        <CustomerCard
          customer={selectedCustomer}
          subs={subsOf(selectedCustomer)}
          isGenerating={isGenerating}
          showCosts={showCosts}
          onClose={() => setSelectedCustomer(null)}
          onStandardExcel={handleExportStandardExcel}
          onStandardPdf={(c) => handleDownload(c, 'order')}
          onAnalysis={openAnalysis}
        />
      )}

      {analysisModalConfig?.isOpen && (
        <AnalysisColumnsModal
          showCosts={showCosts}
          cols={selectedAnalysisCols}
          setCols={setSelectedAnalysisCols}
          onClose={() => setAnalysisModalConfig(null)}
          onGenerate={() => {
            const { customer, mode } = analysisModalConfig;
            setAnalysisModalConfig(null);
            if (mode === 'bulk_pdf') void handleDownloadAllPDFs(filteredCustomers, 'analysis', 'most', selectedAnalysisCols);
            else if (mode === 'pdf' && customer) void handleDownload(customer, 'analysis', 'most', selectedAnalysisCols);
            else if (mode === 'excel' && customer) void handleExportAnalysisExcel(customer, selectedAnalysisCols);
          }}
        />
      )}
    </div>
  );
}
