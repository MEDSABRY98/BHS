'use client';

import { useState, useMemo, useEffect, memo, useRef } from 'react';
import { SalesInvoice } from '@/app/api/Supabase/supabaseShared';;
import { Search, ChevronLeft, ChevronRight, Download, X, FileSpreadsheet, Layers, LayoutGrid, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { useSalesModuleFilters } from '@/app/SalesAnalysis/Model/SalesFilters';
import { exportSalesExcelTable } from '@/app/SalesAnalysis/Export/ExcelExport';
import SalesCustomerDetails from '@/app/SalesAnalysis/CustomerDetails/CustomerDetails';
import { getCustomersData } from '@/app/SalesAnalysis/Service/sales_customers_service';
import { useSalesDataContext } from '@/app/SalesAnalysis/Context/SalesDataContext';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import SalesTabLoader from '@/app/SalesAnalysis/Shared/TabLoader';
import { trackSalesCustomersTab } from '@/app/Admin/Audit/Model/SalesTabAudit';

interface SalesCustomersTabProps {
  userId: string;
  onUploadMapping?: (mapping: Record<string, any>) => void;
  showCosts?: boolean;
}

const ITEMS_PER_PAGE = 50;

// Memoized row component for better performance
const CustomerRow = memo(({ item, rowNumber, onCustomerClick, totalAmountSum }: { item: { customerId: string; customer: string; area: string; totalAmount: number; totalQty: number; averageAmount: number; averageQty: number; productsCount: number; transactions: number }; rowNumber: number; onCustomerClick: (id: string, name: string) => void; totalAmountSum: number }) => {
  const percentage = totalAmountSum > 0 ? (item.totalAmount / totalAmountSum) * 100 : 0;
  return (
    <tr className="border-b border-slate-100 hover:bg-slate-50 group text-center">
      <td className="py-3 px-4 text-sm text-slate-600 font-medium">{rowNumber}</td>
      <td
        className="py-3 px-4 text-sm text-slate-800 font-medium cursor-pointer hover:text-[#B8860B] hover:underline w-56 truncate"
        onClick={() => onCustomerClick(item.customerId, item.customer)}
        title={item.customer}
      >
        {item.customer}
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold truncate max-w-[150px]" title={item.area || ''}>
        {item.area || '-'}
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-bold">
        {item.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </td>
      <td className="py-3 px-4 text-sm text-emerald-600 font-bold bg-amber-50/30">
        {percentage.toFixed(2)}%
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">
        {item.averageAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">{item.totalQty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">{item.productsCount}</td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">{item.transactions}</td>
    </tr>
  );
});

CustomerRow.displayName = 'CustomerRow';

export default function SalesCustomersTab({ userId, onUploadMapping, showCosts = true }: SalesCustomersTabProps) {
  const { commonFilters: filters } = useSalesModuleFilters();
  const { dataVersion } = useSalesDataContext();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedCustomer, setSelectedCustomer] = useState<{ id: string; name: string } | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'main' | 'sub'>('main');
  useEffect(() => {
    trackSalesCustomersTab(activeTab);
  }, [activeTab]);
  const [sortField, setSortField] = useState<'customer' | 'area' | 'totalAmount' | 'averageAmount' | 'totalQty' | 'productsCount' | 'transactions'>('totalAmount');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  const { data: customersData, isInitialLoading, error, reload, loading } = useSalesTabFetch<any[]>({
    tabKey: 'customers',
    userId,
    filters,
    dataVersion,
    extraKey: activeTab,
    fetcher: () => getCustomersData(userId, filters, activeTab),
    initialData: [] as any[],
  });

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const customerRows = customersData ?? [];

  const filteredCustomers = useMemo(() => {
    if (customerRows.length === 0) return [];
    let filtered = [...customerRows];

    if (debouncedSearchQuery.trim()) {
      const query = debouncedSearchQuery.toLowerCase().trim();
      filtered = filtered.filter(item => item.customer.toLowerCase().includes(query));
    }

    filtered.sort((a, b) => {
      let aValue: any = a[sortField];
      let bValue: any = b[sortField];

      if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
    return filtered;
  }, [customerRows, debouncedSearchQuery, sortField, sortDirection]);

  const handleSort = (field: typeof sortField) => {
    if (sortField === field) setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDirection('desc'); }
  };

  const getSortIcon = (field: typeof sortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-4 h-4 inline ml-1 opacity-20" />;
    return sortDirection === 'asc' ? <ArrowUp className="w-4 h-4 inline ml-1 text-green-600" /> : <ArrowDown className="w-4 h-4 inline ml-1 text-green-600" />;
  };

  const totalPages = Math.ceil(filteredCustomers.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedCustomers = filteredCustomers.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  const totals = useMemo(() => {
    if (filteredCustomers.length === 0) return { totalAmount: 0, totalAverageAmount: 0, totalQty: 0, totalAverageQty: 0, totalProductsCount: 0, totalTransactions: 0 };
    return filteredCustomers.reduce((acc, item) => {
      acc.totalAmount += item.totalAmount;
      acc.totalAverageAmount += item.averageAmount;
      acc.totalQty += item.totalQty;
      acc.totalAverageQty += item.averageQty;
      acc.totalProductsCount += item.productsCount;
      acc.totalTransactions += item.transactions;
      return acc;
    }, { totalAmount: 0, totalAverageAmount: 0, totalQty: 0, totalAverageQty: 0, totalProductsCount: 0, totalTransactions: 0 });
  }, [filteredCustomers]);

  const exportToExcel = async (mode: 'standard' | 'months') => {
    if (mode === 'months') {
      const allMonths = new Set<string>();
      customerRows.forEach(item => {
        if (item.monthlyData) {
          Object.keys(item.monthlyData).forEach(m => allMonths.add(m));
        }
      });

      const sortedMonths = Array.from(allMonths).sort();
      const monthHeaders = sortedMonths.map(m => new Date(m).toLocaleDateString('en-US', { month: 'short', year: '2-digit' }));
      const headers = ['Customer', 'Area', 'Market', ...monthHeaders, 'Total'];

      const amountRows = customerRows.map(item => {
        const row: unknown[] = [item.customer, item.area || '', item.market || ''];
        let total = 0;
        sortedMonths.forEach(m => {
          const val = item.monthlyData?.[m]?.amount || 0;
          row.push(val);
          total += val;
        });
        row.push(total);
        return row;
      }).sort((a, b) => String(a[0]).localeCompare(String(b[0])));

      await exportSalesExcelTable(headers, amountRows, `customer_revenue_distribution_${new Date().toISOString().split('T')[0]}.xlsx`, {
        sheetName: 'Revenue Distribution',
        numericColumns: [...monthHeaders, 'Total'],
      });
    } else {
      const headers = ['#', 'Customer Name', 'City', 'Amount', '% of Total', 'Amount Average', 'QTY', 'SKUs', 'Invoices'];
      const rows = filteredCustomers.map((item, i) => {
        const percentage = totals.totalAmount > 0 ? ((item.totalAmount / totals.totalAmount) * 100).toFixed(2) + '%' : '0%';
        return [
          i + 1, item.customer, item.area || '-', item.totalAmount, percentage, item.averageAmount,
          item.totalQty, item.productsCount, item.transactions
        ];
      });
      rows.push(['', 'TOTALS', '', totals.totalAmount, '100%', totals.totalAverageAmount, totals.totalQty, totals.totalProductsCount, totals.totalTransactions]);
      await exportSalesExcelTable(headers, rows, `customers_analysis_${new Date().toISOString().split('T')[0]}.xlsx`, {
        sheetName: 'Customers Analysis',
        numericColumns: ['Amount', 'Amount Average', 'QTY'],
      });
    }
    setShowExportModal(false);
  };

  if (isInitialLoading) {
    return <SalesTabLoader />;
  }

  if (error) {
    return (
      <TabFetchError
        message={error}
        onRetry={() => void reload()}
        isRetrying={loading}
        className="min-h-[360px]"
      />
    );
  } if (selectedCustomer) return (
    <SalesCustomerDetails
      customerName={selectedCustomer.name}
      customerId={selectedCustomer.id}
      customerType={activeTab}
      userId={userId}
      onBack={() => setSelectedCustomer(null)}
      showCosts={showCosts}
      auditParentTabId="sales-customers"
      onOpenMainCustomer={(mainCustomerName) => {
        setActiveTab('main');
        setSelectedCustomer({ id: '', name: mainCustomerName });
      }}
    />
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">Sales Customers</h1>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-sm transition-all overflow-hidden">
            <button
              onClick={() => setActiveTab('main')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'main' ? 'bg-white text-green-700 shadow-sm border border-slate-100' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <div className="flex items-center gap-1.5">
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Main Customers</span>
              </div>
            </button>
            <button
              onClick={() => setActiveTab('sub')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'sub' ? 'bg-white text-green-700 shadow-sm border border-slate-100' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <div className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                <span>Sub Customers</span>
              </div>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-1 max-w-2xl">
          <div className="relative flex-1 group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-green-600 transition-colors" />
            <input
              type="text"
              placeholder={`Search ${activeTab === 'main' ? 'Main Customers' : 'Sub Customers'}...`}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white focus:border-[#D4AF37] outline-none transition-all text-sm font-medium rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]"
            />
          </div>
          <button
            onClick={() => setShowExportModal(true)}
            className="h-10 w-10 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group"
            title="Export to Excel"
          >
            <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />
          </button>
        </div>
      </div>

      {/* Main Table */}
      {filteredCustomers.length === 0 ? (
        <NoData />
      ) : (
        <div className="bg-white overflow-hidden rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
          <div className="overflow-x-auto">
            <table className="w-full table-fixed">
              <thead className="bg-slate-900">
                <tr className="border-b border-slate-800">
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider text-center w-16">#</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider text-center cursor-pointer hover:text-[#D4AF37] w-56" onClick={() => handleSort('customer')}>
                    Customer {getSortIcon('customer')}
                  </th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider text-center cursor-pointer hover:text-[#D4AF37] w-32" onClick={() => handleSort('area')}>
                    City {getSortIcon('area')}
                  </th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider text-center cursor-pointer hover:text-[#D4AF37] w-32" onClick={() => handleSort('totalAmount')}>
                    Amount {getSortIcon('totalAmount')}
                  </th>
                  <th className="py-4 px-4 text-xs font-bold text-emerald-600 bg-amber-50/50 uppercase tracking-wider text-center w-24">
                    %
                  </th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider text-center cursor-pointer hover:text-[#D4AF37] w-40" onClick={() => handleSort('averageAmount')}>
                    Amount Average {getSortIcon('averageAmount')}
                  </th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider text-center cursor-pointer hover:text-[#D4AF37] w-28" onClick={() => handleSort('totalQty')}>
                    QTY {getSortIcon('totalQty')}
                  </th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider text-center cursor-pointer hover:text-[#D4AF37] w-24" onClick={() => handleSort('productsCount')}>
                    SKUs {getSortIcon('productsCount')}
                  </th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider text-center cursor-pointer hover:text-[#D4AF37] w-24" onClick={() => handleSort('transactions')}>
                    Invoices {getSortIcon('transactions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {paginatedCustomers.map((item, idx) => (
                  <CustomerRow key={item.customerId} item={item} rowNumber={startIndex + idx + 1} onCustomerClick={(id, name) => setSelectedCustomer({ id, name })} totalAmountSum={totals.totalAmount} />
                ))}
              </tbody>
              <tfoot className="bg-slate-50/50 font-bold border-t border-slate-100">
                <tr className="text-center">
                  <td colSpan={3} className="py-4 px-4 text-xs text-slate-500 uppercase tracking-widest">Totals</td>
                  <td className="py-4 px-4 text-sm text-slate-800">{totals.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                  <td className="py-4 px-4 text-sm text-emerald-600 bg-amber-50/50 font-bold">100%</td>
                  <td className="py-4 px-4 text-sm text-slate-800">{totals.totalAverageAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                  <td className="py-4 px-4 text-sm text-slate-800">{totals.totalQty.toLocaleString()}</td>
                  <td className="py-4 px-4 text-sm text-slate-800">{totals.totalProductsCount.toLocaleString()}</td>
                  <td className="py-4 px-4 text-sm text-slate-800">{totals.totalTransactions.toLocaleString()}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Pagination UI */}
          {filteredCustomers.length > ITEMS_PER_PAGE && (
            <div className="px-6 py-4 bg-slate-50/30 border-t border-slate-100 flex items-center justify-between">
              <span className="text-sm text-slate-500 font-medium">Found {filteredCustomers.length} results</span>
              <div className="flex items-center gap-2">
                <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-all"><ChevronLeft className="w-5 h-5" /></button>
                <div className="px-4 py-1.5 bg-white text-sm font-bold text-slate-700 rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">Page {currentPage} / {totalPages}</div>
                <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-all"><ChevronRight className="w-5 h-5" /></button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Export Selection Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setShowExportModal(false)} />
          <div className="relative bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 bg-amber-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
              <FileSpreadsheet className="w-8 h-8 text-green-600" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 text-center mb-2">Export Report</h3>
            <p className="text-slate-500 text-center text-sm mb-8">Select the format you want to export the data in.</p>

            <div className="space-y-3">
              <button
                onClick={() => exportToExcel('standard')}
                className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl hover:bg-slate-800 transition-all shadow-lg shadow-slate-200 active:scale-95"
              >
                Snapshot Analysis
              </button>
              <button
                onClick={() => exportToExcel('months')}
                className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl hover:bg-slate-800 transition-all shadow-lg shadow-slate-900/20 active:scale-95"
              >
                Monthly Distribution
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

