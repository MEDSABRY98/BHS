'use client';

import { useState, useMemo, useEffect, memo } from 'react';
import { SalesInvoice } from '@/app/api/Supabase/supabaseShared';;
import { Search, ChevronLeft, ChevronRight, Download, FileSpreadsheet } from 'lucide-react';
import { useSalesModuleFilters } from '@/app/SalesAnalysis/Model/SalesFilters';
import { exportSalesExcelWorkbook, recordsFromTable } from '@/app/SalesAnalysis/Export/ExcelExport';
import NoData from '@/app/Components/DataState/NoDataTab';
import SalesProductDetails from '../ProductDetails/ProductDetails';
import SalesTabLoader from '@/app/SalesAnalysis/Shared/TabLoader';
import { getProductsData } from '../Service/sales_products_service';
import { useSalesDataContext } from '@/app/SalesAnalysis/Context/SalesDataContext';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import TabFetchError from '@/app/Components/DataState/TabFetchError';

interface SalesProductsTabProps {
  userId: string;
  showCosts?: boolean;
}

const ITEMS_PER_PAGE = 50;

// Memoized row component for better performance
const ProductRow = memo(({ item, rowNumber, onProductClick }: { item: { productId: string; barcode: string; product: string; unit: string; amount: number; avgMonthly: number; qty: number; avgMonthlyQty: number; transactions: number; monthlySales: Record<string, number>; monthlyQty: Record<string, number> }; rowNumber: number; onProductClick: (id: string) => void }) => {
  return (
    <tr className="border-b border-slate-100 hover:bg-slate-50 text-center">
      <td className="py-3 px-4 text-sm text-slate-600 font-medium">{rowNumber}</td>
      <td
        className="py-3 px-4 text-sm text-slate-800 font-medium cursor-pointer hover:text-[#B8860B] hover:underline"
        onClick={() => onProductClick(item.productId || item.barcode || item.product)}
      >
        {item.barcode || '-'}
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-medium whitespace-normal break-words" title={item.product}>{item.product}</td>
      <td className="py-3 px-4 text-sm text-slate-800 font-medium">{item.unit || '-'}</td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">
        {item.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">
        {(item.avgMonthly || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">
        {item.qty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">
        {(item.avgMonthlyQty || 0).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
      </td>
    </tr>
  );
});

ProductRow.displayName = 'ProductRow';

export default function SalesProductsTab({ userId, showCosts = true }: SalesProductsTabProps) {
  const { commonFilters: filters } = useSalesModuleFilters();
  const { dataVersion } = useSalesDataContext();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  const { data: productsData, isInitialLoading, error, reload, loading } = useSalesTabFetch({
    tabKey: 'products',
    userId,
    filters,
    dataVersion,
    fetcher: () => getProductsData(userId, filters),
    initialData: [] as any[],
  });

  const productRows = productsData ?? [];

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
      setCurrentPage(1); // Reset to first page when search changes
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Filter and sort products
  const filteredProducts = useMemo(() => {
    let filtered = [...productRows];

    if (debouncedSearchQuery.trim()) {
      const query = debouncedSearchQuery.toLowerCase().trim();
      filtered = filtered.filter(item =>
        item.product.toLowerCase().includes(query) ||
        item.barcode.toLowerCase().includes(query) ||
        item.productId.toLowerCase().includes(query) ||
        Array.from(item.allNames as string[]).some(name => name.includes(query)) ||
        Array.from(item.allBarcodes as string[]).some(bc => bc.includes(query))
      );
    }

    // Sort by amount descending
    filtered.sort((a, b) => b.amount - a.amount);

    return filtered;
  }, [productRows, debouncedSearchQuery]);

  // Pagination calculations
  const totalPages = Math.ceil(filteredProducts.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = startIndex + ITEMS_PER_PAGE;
  const paginatedProducts = filteredProducts.slice(startIndex, endIndex);

  // Calculate totals
  const totals = useMemo(() => {
    return filteredProducts.reduce((acc, item) => {
      acc.totalAmount += item.amount;
      acc.totalAvgMonthly += (item.avgMonthly || 0);
      acc.totalQty += item.qty;
      acc.totalAvgMonthlyQty += (item.avgMonthlyQty || 0);
      return acc;
    }, {
      totalAmount: 0,
      totalAvgMonthly: 0,
      totalQty: 0,
      totalAvgMonthlyQty: 0
    });
  }, [filteredProducts]);

  const exportToExcel = async () => {
    // Collect unique sorted months from products
    const allMonths = new Set<string>();
    filteredProducts.forEach(item => {
      if (item.monthlySales) {
        Object.keys(item.monthlySales).forEach(m => allMonths.add(m));
      }
    });
    const sortedMonths = Array.from(allMonths).sort();

    // Sheet 1: Main Overview
    const headers1 = ['#', 'Product ID', 'Barcode', 'Product Name', 'Unit', 'Amount', 'Monthly Avg', 'Qty', 'Avg Qty'];

    const rows1 = filteredProducts.map((item, index) => [
      index + 1,
      item.productId,
      item.barcode || '-',
      item.product,
      item.unit || '-',
      item.amount,
      item.avgMonthly || 0,
      item.qty,
      item.avgMonthlyQty || 0,
    ]);

    if (filteredProducts.length > 0) {
      rows1.push(['', '', '', 'Total', '', totals.totalAmount, totals.totalAvgMonthly, totals.totalQty, totals.totalAvgMonthlyQty]);
    }

    // Sheet 2: Monthly Sales (Amount)
    const headers2 = ['#', 'Product ID', 'Barcode', 'Product Name', ...sortedMonths];
    const rows2 = filteredProducts.map((item, index) => {
      const row = [
        index + 1,
        item.productId,
        item.barcode || '-',
        item.product,
      ];
      sortedMonths.forEach(m => {
        row.push(item.monthlySales?.[m] || 0);
      });
      return row;
    });

    if (filteredProducts.length > 0) {
      const totalsRow: any[] = ['', '', '', 'Total'];
      sortedMonths.forEach(m => {
        const sum = filteredProducts.reduce((acc, item) => acc + (item.monthlySales?.[m] || 0), 0);
        totalsRow.push(sum);
      });
      rows2.push(totalsRow);
    }

    // Sheet 3: Monthly Sales (Qty)
    const headers3 = ['#', 'Product ID', 'Barcode', 'Product Name', ...sortedMonths];
    const rows3 = filteredProducts.map((item, index) => {
      const row = [
        index + 1,
        item.productId,
        item.barcode || '-',
        item.product,
      ];
      sortedMonths.forEach(m => {
        row.push(item.monthlyQty?.[m] || 0);
      });
      return row;
    });

    if (filteredProducts.length > 0) {
      const totalsRow: any[] = ['', '', '', 'Total'];
      sortedMonths.forEach(m => {
        const sum = filteredProducts.reduce((acc, item) => acc + (item.monthlyQty?.[m] || 0), 0);
        totalsRow.push(sum);
      });
      rows3.push(totalsRow);
    }

    const filename = `sales_products_${new Date().toISOString().split('T')[0]}.xlsx`;
    const sheets = [
      {
        name: 'Products Overview',
        data: recordsFromTable(headers1, rows1),
        options: {
          numericColumns: ['Amount', 'Monthly Avg', 'Qty', 'Avg Qty']
        }
      },
      {
        name: 'Monthly Sales (Amount)',
        data: recordsFromTable(headers2, rows2),
        options: {
          numericColumns: sortedMonths
        }
      },
      {
        name: 'Monthly Sales (Qty)',
        data: recordsFromTable(headers3, rows3),
        options: {
          numericColumns: sortedMonths
        }
      }
    ];

    await exportSalesExcelWorkbook(sheets, filename);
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
  }

  if (selectedProductId) {
    return (
      <SalesProductDetails
        productId={selectedProductId}
        userId={userId}
        onBack={() => setSelectedProductId(null)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h1 className="text-3xl font-black text-slate-900 tracking-tight">Sales Products</h1>

        <div className="flex items-center gap-3 flex-1 max-w-2xl">
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="w-4 h-4 text-slate-400 group-focus-within:text-green-600 transition-colors" />
            </div>
            <input
              type="text"
              placeholder="Search products by name or barcode..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/20 focus:border-[#D4AF37] transition-all font-medium text-slate-700 rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]"
            />
          </div>

          <button
            onClick={exportToExcel}
            className="h-10 w-10 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group"
            title="Export to Excel"
          >
            <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />
          </button>
        </div>
      </div>

      {/* Products Table */}
      {filteredProducts.length === 0 ? (
        <NoData />
      ) : (
        <div className="bg-white overflow-hidden rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
          <div className="overflow-x-auto">
            <table className="w-full table-fixed">
              <thead className="bg-slate-900">
                <tr className="border-b border-slate-800 text-center">
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-16">#</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-32">Barcode</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider">Product Name</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-24">Unit</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-32">Amount</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-32">Monthly Avg</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-24">Qty</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-32">Avg Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {paginatedProducts.map((item, index) => (
                  <ProductRow
                    key={`${item.productId}-${item.product}`}
                    item={item}
                    rowNumber={startIndex + index + 1}
                    onProductClick={setSelectedProductId}
                  />
                ))}
              </tbody>
              <tfoot className="bg-slate-50/50 font-bold border-t border-slate-100">
                <tr className="text-center">
                  <td className="py-4 px-4 text-sm text-slate-800" colSpan={4}>Grand Total</td>
                  <td className="py-4 px-4 text-sm text-slate-800">
                    {totals.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="py-4 px-4 text-sm text-slate-800">
                    {totals.totalAvgMonthly.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="py-4 px-4 text-sm text-slate-800">
                    {totals.totalQty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </td>
                  <td className="py-4 px-4 text-sm text-slate-800">
                    {totals.totalAvgMonthlyQty.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Pagination Controls */}
          {filteredProducts.length > ITEMS_PER_PAGE && (
            <div className="px-6 py-4 bg-slate-50/30 border-t border-slate-100 flex items-center justify-between">
              <div className="text-sm text-slate-500 font-medium">
                Showing <span className="text-slate-900">{startIndex + 1}</span> to <span className="text-slate-900">{Math.min(endIndex, filteredProducts.length)}</span> of <span className="text-slate-900">{filteredProducts.length}</span> products
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className="p-2 bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                <div className="hidden sm:flex items-center gap-1.5">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let pageNum;
                    if (totalPages <= 5) pageNum = i + 1;
                    else if (currentPage <= 3) pageNum = i + 1;
                    else if (currentPage >= totalPages - 2) pageNum = totalPages - 4 + i;
                    else pageNum = currentPage - 2 + i;

                    return (
                      <button
                        key={pageNum}
                        onClick={() => setCurrentPage(pageNum)}
                        className={`min-w-[40px] h-10 px-3 rounded-lg text-sm font-bold transition-all ${currentPage === pageNum
                          ? 'bg-slate-900 text-white shadow-md shadow-slate-900/20'
                          : 'bg-white border border-slate-200 text-slate-600 hover:border-[#D4AF37] hover:text-[#B8860B]'
                          }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}
                </div>

                <button
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className="p-2 bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

