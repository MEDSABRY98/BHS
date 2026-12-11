'use client';

import { useState, useMemo, memo } from 'react';
import { SalesInvoice } from '@/app/api/Supabase/supabaseShared';;
import { Search, Download, FileSpreadsheet } from 'lucide-react';
import { useSalesModuleFilters } from '@/app/SalesAnalysis/Model/SalesFilters';
import { exportSalesExcelTable } from '@/app/SalesAnalysis/Export/ExcelExport';
import { getCategoriesData } from '@/app/SalesAnalysis/Service/sales_products_service';
import { useSalesDataContext } from '@/app/SalesAnalysis/Context/SalesDataContext';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import SalesTabLoader from '@/app/SalesAnalysis/Shared/TabLoader';
import SalesCategoryDetails from '@/app/SalesAnalysis/CategoryDetails/CategoryDetails';

interface SalesCategoriesTabProps {
  userId: string;
}

const CategoryRow = memo(({ item, rowNumber, salesShare, onCategoryClick }: { item: { category: string; amount: number; avgMonthly: number; qty: number; customers: number; mainCustomers: number; productsCount: number }; rowNumber: number; salesShare: number; onCategoryClick: (category: string) => void }) => {
  return (
    <tr className="border-b border-slate-100 hover:bg-slate-50 text-center">
      <td className="py-3 px-4 text-sm text-slate-600 font-medium">{rowNumber}</td>
      <td
        className="py-3 px-4 text-sm text-slate-800 font-medium cursor-pointer hover:text-[#B8860B] hover:underline"
        onClick={() => onCategoryClick(item.category)}
      >
        {item.category}
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">{item.productsCount || 0}</td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">{item.mainCustomers || 0}</td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">{item.customers}</td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">
        {item.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">
        {(item.avgMonthly || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </td>
      <td className="py-3 px-4 text-sm text-indigo-600 font-bold">
        {salesShare.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%
      </td>
      <td className="py-3 px-4 text-sm text-slate-800 font-semibold">
        {item.qty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
      </td>
    </tr>
  );
});

CategoryRow.displayName = 'CategoryRow';

export default function SalesCategoriesTab({ userId }: SalesCategoriesTabProps) {
  const { commonFilters: filters } = useSalesModuleFilters();
  const { dataVersion } = useSalesDataContext();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const { data: categoriesData, isInitialLoading, error, reload, loading } = useSalesTabFetch({
    tabKey: 'categories',
    userId,
    filters,
    dataVersion,
    fetcher: () => getCategoriesData(userId, filters),
    initialData: [] as any[],
  });

  const categoryRows = categoriesData ?? [];

  const filteredCategories = useMemo(() => {
    let filtered = [...categoryRows];

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      filtered = filtered.filter(item =>
        item.category.toLowerCase().includes(query)
      );
    }

    // Sort by amount descending
    filtered.sort((a, b) => b.amount - a.amount);

    return filtered;
  }, [categoryRows, searchQuery]);

  const totals = useMemo(() => {
    const allUniqueCustomers = new Set<string>();
    const allUniqueMainCustomers = new Set<string>();

    const totalsData = filteredCategories.reduce((acc, item) => {
      acc.totalAmount += item.amount;
      acc.totalAvgMonthly += (item.avgMonthly || 0);
      acc.totalQty += item.qty;
      acc.totalProducts += item.productsCount || 0;
      if (item.customerIds) {
        item.customerIds.forEach((id: string) => allUniqueCustomers.add(id));
      }
      if (item.mainCustomerIds) {
        item.mainCustomerIds.forEach((id: string) => allUniqueMainCustomers.add(id));
      }
      return acc;
    }, {
      totalAmount: 0,
      totalAvgMonthly: 0,
      totalQty: 0,
      totalProducts: 0
    });

    return {
      ...totalsData,
      totalCustomers: allUniqueCustomers.size,
      totalMainCustomers: allUniqueMainCustomers.size
    };
  }, [filteredCategories]);

  const exportToExcel = async () => {
    const headers = ['#', 'Category', 'Products Count', 'Main Customers', 'Sub Customers', 'Amount', 'Monthly Avg', '% of Total', 'Qty'];

    const rows = filteredCategories.map((item, index) => {
      const salesShare = totals.totalAmount > 0 ? (item.amount / totals.totalAmount) * 100 : 0;
      return [
        index + 1,
        item.category,
        item.productsCount || 0,
        item.mainCustomers || 0,
        item.customers,
        item.amount,
        item.avgMonthly || 0,
        Number(salesShare.toFixed(2)),
        item.qty,
      ];
    });

    if (filteredCategories.length > 0) {
      rows.push(['', 'Total', totals.totalProducts, totals.totalMainCustomers, totals.totalCustomers, totals.totalAmount, totals.totalAvgMonthly, 100, totals.totalQty]);
    }

    const filename = `sales_categories_${new Date().toISOString().split('T')[0]}.xlsx`;
    await exportSalesExcelTable(headers, rows, filename, {
      sheetName: 'Categories',
      numericColumns: ['Amount', '% of Total', 'Qty'],
    });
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

  if (selectedCategory) {
    return (
      <SalesCategoryDetails
        category={selectedCategory}
        userId={userId}
        onBack={() => setSelectedCategory(null)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h1 className="text-3xl font-black text-slate-900 tracking-tight">Sales Product Category</h1>

        <div className="flex items-center gap-3 flex-1 max-w-2xl">
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="w-4 h-4 text-slate-400 group-focus-within:text-green-600 transition-colors" />
            </div>
            <input
              type="text"
              placeholder="Search by category name..."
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

      {/* Categories Table */}
      {filteredCategories.length === 0 ? (
        <NoData />
      ) : (
        <div className="bg-white overflow-hidden rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-900">
                <tr className="border-b border-slate-800 text-center">
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-[5%]">#</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-[25%]">Category</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-[10%]">Products</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-[10%]">Main Customers</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-[10%]">Sub Customers</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-[15%]">Amount</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-[15%]">Monthly Avg</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-[10%]">% of Total</th>
                  <th className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider w-[15%]">Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredCategories.map((item, index) => (
                  <CategoryRow
                    key={item.category}
                    item={item}
                    rowNumber={index + 1}
                    onCategoryClick={setSelectedCategory}
                    salesShare={totals.totalAmount > 0 ? (item.amount / totals.totalAmount) * 100 : 0}
                  />
                ))}
              </tbody>
              <tfoot className="bg-slate-50/50 font-bold border-t border-slate-100">
                <tr className="text-center">
                  <td className="py-4 px-4 text-sm text-slate-800" colSpan={2}>Grand Total</td>
                  <td className="py-4 px-4 text-sm text-slate-800">
                    {totals.totalProducts.toLocaleString()}
                  </td>
                  <td className="py-4 px-4 text-sm text-slate-800">
                    {totals.totalMainCustomers.toLocaleString()}
                  </td>
                  <td className="py-4 px-4 text-sm text-slate-800">
                    {totals.totalCustomers.toLocaleString()}
                  </td>
                  <td className="py-4 px-4 text-sm text-slate-800">
                    {totals.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="py-4 px-4 text-sm text-slate-800">
                    {totals.totalAvgMonthly.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="py-4 px-4 text-sm text-indigo-600">100.00%</td>
                  <td className="py-4 px-4 text-sm text-slate-800">
                    {totals.totalQty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

