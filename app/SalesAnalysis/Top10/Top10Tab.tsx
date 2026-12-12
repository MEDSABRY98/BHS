'use client';

import { useState, useMemo } from 'react';
import { Package, Users, ArrowUp, ArrowDown, FileSpreadsheet, LayoutGrid, Layers } from 'lucide-react';
import { useSalesModuleFilters } from '@/app/SalesAnalysis/Model/SalesFilters';
import { exportStyledExcelWorkbook as exportSalesExcelWorkbook, recordsFromTable } from '@/app/Components/Export/ExcelExport';
import SalesTabLoader from '@/app/SalesAnalysis/Shared/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import { useSalesDataContext } from '@/app/SalesAnalysis/Context/SalesDataContext';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { getTop10Data } from '../Service/sales_core_service';

interface SalesTop10TabProps {
  userId: string;
}

type SortDirection = 'asc' | 'desc';
type Top10SubTab = 'main' | 'sub' | 'products';

interface Top10Row {
  customer?: string;
  barcode?: string;
  products?: string[];
  totalAmount: number;
  totalQty: number;
  transactions: number;
}

function sortAndLimitRows(
  rows: Top10Row[],
  sortBy: 'amount' | 'qty',
  direction: SortDirection,
  limit: number
) {
  const sorted = [...rows];

  if (sortBy === 'amount') {
    sorted.sort((a, b) =>
      direction === 'asc' ? a.totalAmount - b.totalAmount : b.totalAmount - a.totalAmount
    );
  } else {
    sorted.sort((a, b) =>
      direction === 'asc' ? a.totalQty - b.totalQty : b.totalQty - a.totalQty
    );
  }

  return sorted.slice(0, limit);
}

function calculateTotals(rows: Top10Row[]) {
  if (rows.length === 0) {
    return { totalAmount: 0, totalQty: 0, totalTransactions: 0 };
  }

  return {
    totalAmount: rows.reduce((sum, item) => sum + item.totalAmount, 0),
    totalQty: rows.reduce((sum, item) => sum + item.totalQty, 0),
    totalTransactions: rows.reduce((sum, item) => sum + item.transactions, 0),
  };
}

export default function SalesTop10Tab({ userId }: SalesTop10TabProps) {
  const { commonFilters: filters } = useSalesModuleFilters();
  const { dataVersion } = useSalesDataContext();
  const [topCount, setTopCount] = useState<number>(10);
  const [activeSubTab, setActiveSubTab] = useState<Top10SubTab>('main');

  const [productSortBy, setProductSortBy] = useState<'amount' | 'qty'>('amount');
  const [productSortDirection, setProductSortDirection] = useState<SortDirection>('desc');

  const [customerSortBy, setCustomerSortBy] = useState<'amount' | 'qty'>('amount');
  const [customerSortDirection, setCustomerSortDirection] = useState<SortDirection>('desc');

  const { data: top10Bundle, isInitialLoading, error, reload, loading } = useSalesTabFetch<{
    productsData: Top10Row[];
    mainCustomersData: Top10Row[];
    subCustomersData: Top10Row[];
  }>({
    tabKey: 'top10',
    userId,
    filters,
    dataVersion,
    fetcher: () => getTop10Data(userId, filters),
    initialData: { productsData: [] as Top10Row[], mainCustomersData: [] as Top10Row[], subCustomersData: [] as Top10Row[] },
  });

  const productsData = top10Bundle?.productsData ?? [];
  const mainCustomersData = top10Bundle?.mainCustomersData ?? [];
  const subCustomersData = top10Bundle?.subCustomersData ?? [];

  const sortedMainCustomers = useMemo(
    () => sortAndLimitRows(mainCustomersData, customerSortBy, customerSortDirection, topCount),
    [mainCustomersData, customerSortBy, customerSortDirection, topCount]
  );

  const sortedSubCustomers = useMemo(
    () => sortAndLimitRows(subCustomersData, customerSortBy, customerSortDirection, topCount),
    [subCustomersData, customerSortBy, customerSortDirection, topCount]
  );

  const sortedProducts = useMemo(
    () => sortAndLimitRows(productsData, productSortBy, productSortDirection, topCount),
    [productsData, productSortBy, productSortDirection, topCount]
  );

  const mainCustomerTotals = useMemo(() => calculateTotals(sortedMainCustomers), [sortedMainCustomers]);
  const subCustomerTotals = useMemo(() => calculateTotals(sortedSubCustomers), [sortedSubCustomers]);
  const productTotals = useMemo(() => calculateTotals(sortedProducts), [sortedProducts]);

  const exportToExcel = async () => {
    const buildCustomerSheet = (sheetName: string, rows: Top10Row[], totals: ReturnType<typeof calculateTotals>) => {
      const headers = ['#', 'Customer', 'Amount', 'Qty', 'Transactions'];
      const dataRows = rows.map((item, index) => [
        index + 1,
        item.customer,
        item.totalAmount,
        item.totalQty,
        item.transactions,
      ]);

      if (rows.length > 0) {
        dataRows.push(['', 'Total', totals.totalAmount, totals.totalQty, totals.totalTransactions]);
      }

      return {
        name: sheetName,
        data: recordsFromTable(headers, dataRows),
        options: { numericColumns: ['Amount', 'Qty'] },
      };
    };

    const productHeaders = ['#', 'BARCODE', 'Product', 'Amount', 'Qty', 'Transactions'];
    const productRows = sortedProducts.map((item, index) => [
      index + 1,
      item.barcode,
      (item.products || []).join(', '),
      item.totalAmount,
      item.totalQty,
      item.transactions,
    ]);

    if (sortedProducts.length > 0) {
      productRows.push(['', '', 'Total', productTotals.totalAmount, productTotals.totalQty, productTotals.totalTransactions]);
    }

    const filename = `sales_top10_${new Date().toISOString().split('T')[0]}.xlsx`;
    await exportSalesExcelWorkbook(
      [
        buildCustomerSheet('Main Customers', sortedMainCustomers, mainCustomerTotals),
        buildCustomerSheet('Sub Customers', sortedSubCustomers, subCustomerTotals),
        {
          name: 'Products',
          data: recordsFromTable(productHeaders, productRows),
          options: { numericColumns: ['Amount', 'Qty'] },
        },
      ],
      filename
    );
  };

  const renderCustomerTable = (
    rows: Top10Row[],
    totals: ReturnType<typeof calculateTotals>,
    title: string,
    accentClass: string
  ) => (
    <div className="bg-white p-6 rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
      <div className="flex items-center justify-between mb-4">
        <h3 className={`text-xl font-bold text-slate-800 flex items-center gap-2 ${accentClass}`}>
          <Users className="w-5 h-5" />
          {title}
        </h3>
        <div className="flex items-center gap-3">
          <label className="text-sm font-medium text-slate-700">Sort by:</label>
          <select
            value={customerSortBy}
            onChange={(e) => setCustomerSortBy(e.target.value as 'amount' | 'qty')}
            className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm font-medium"
          >
            <option value="amount">Value (Amount)</option>
            <option value="qty">Quantity</option>
          </select>
          <button
            onClick={() => setCustomerSortDirection(customerSortDirection === 'asc' ? 'desc' : 'asc')}
            className="p-2 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
            title="Toggle sort direction"
          >
            {customerSortDirection === 'desc' ? <ArrowDown className="w-4 h-4" /> : <ArrowUp className="w-4 h-4" />}
          </button>
        </div>
      </div>
      {rows.length === 0 ? (
        <NoData />
      ) : (
      <div className="overflow-x-auto">
        <table className="w-full table-fixed">
          <thead className="bg-slate-900">
            <tr className="border-b border-slate-800">
              <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-16 uppercase tracking-wider">#</th>
              <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-56 uppercase tracking-wider">Customer</th>
              <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-32 uppercase tracking-wider">Amount</th>
              <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-24 uppercase tracking-wider">Qty</th>
              <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-32 uppercase tracking-wider">Transactions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item, index) => (
              <tr key={index} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="py-3 px-4 text-sm text-slate-600 font-medium text-center">{index + 1}</td>
                <td className="py-3 px-4 text-sm text-slate-800 font-medium text-center w-56 truncate" title={item.customer}>{item.customer}</td>
                <td className="py-3 px-4 text-sm text-slate-800 font-semibold text-center">
                  {item.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                <td className="py-3 px-4 text-sm text-slate-800 font-semibold text-center">
                  {item.totalQty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </td>
                <td className="py-3 px-4 text-sm text-slate-800 font-semibold text-center">{item.transactions}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-slate-300 bg-slate-100 font-bold">
              <td className="py-3 px-4 text-sm text-slate-800 text-center" colSpan={2}>Total</td>
              <td className="py-3 px-4 text-sm text-slate-800 text-center">
                {totals.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </td>
              <td className="py-3 px-4 text-sm text-slate-800 text-center">
                {totals.totalQty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
              </td>
              <td className="py-3 px-4 text-sm text-slate-800 text-center">
                {totals.totalTransactions}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      )}
    </div>
  );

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

  return (
    <div className="w-full">
      <div className="mb-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">Sales TOP10</h1>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-sm w-full sm:w-[480px]">
            <button
              onClick={() => setActiveSubTab('main')}
              className={`flex-1 min-w-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeSubTab === 'main' ? 'bg-white text-green-700 shadow-sm border border-slate-100' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <div className="flex items-center justify-center gap-1.5">
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Main Customers</span>
              </div>
            </button>
            <button
              onClick={() => setActiveSubTab('sub')}
              className={`flex-1 min-w-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeSubTab === 'sub' ? 'bg-white text-green-700 shadow-sm border border-slate-100' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <div className="flex items-center justify-center gap-1.5">
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Sub Customers</span>
              </div>
            </button>
            <button
              onClick={() => setActiveSubTab('products')}
              className={`flex-1 min-w-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeSubTab === 'products' ? 'bg-white text-green-700 shadow-sm border border-slate-100' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <div className="flex items-center justify-center gap-1.5">
                <Package className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Products</span>
              </div>
            </button>
          </div>
          <button
            onClick={exportToExcel}
            className="h-10 w-10 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group"
            title="Export to Excel"
          >
            <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />
          </button>
        </div>

        <div className="flex items-center gap-3 bg-white px-4 py-2 rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
          <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Display</label>
          <input
            type="number"
            min="1"
            max="100"
            value={topCount}
            onChange={(e) => setTopCount(Number(e.target.value))}
            className="w-12 text-center font-bold text-slate-700 focus:outline-none"
          />
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-l pl-3">Results</span>
        </div>
      </div>

      {activeSubTab === 'main' && renderCustomerTable(
        sortedMainCustomers,
        mainCustomerTotals,
        `Top ${topCount} Main Customers`,
        'text-purple-600'
      )}

      {activeSubTab === 'sub' && renderCustomerTable(
        sortedSubCustomers,
        subCustomerTotals,
        `Top ${topCount} Sub Customers`,
        'text-indigo-600'
      )}

      {activeSubTab === 'products' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl font-bold text-slate-800 flex items-center gap-2 text-green-600">
              <Package className="w-5 h-5" />
              Top {topCount} Products
            </h3>
            <div className="flex items-center gap-3">
              <label className="text-sm font-medium text-slate-700">Sort by:</label>
              <select
                value={productSortBy}
                onChange={(e) => setProductSortBy(e.target.value as 'amount' | 'qty')}
                className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4AF37] text-sm font-medium"
              >
                <option value="amount">Value (Amount)</option>
                <option value="qty">Quantity</option>
              </select>
              <button
                onClick={() => setProductSortDirection(productSortDirection === 'asc' ? 'desc' : 'asc')}
                className="p-2 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
                title="Toggle sort direction"
              >
                {productSortDirection === 'desc' ? <ArrowDown className="w-4 h-4" /> : <ArrowUp className="w-4 h-4" />}
              </button>
            </div>
          </div>
          {sortedProducts.length === 0 ? (
            <NoData />
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full table-fixed">
              <thead className="bg-slate-900">
                <tr className="border-b border-slate-800">
                  <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-14 uppercase tracking-wider">#</th>
                  <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-36 uppercase tracking-wider">BARCODE</th>
                  <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-44 uppercase tracking-wider">Product</th>
                  <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-36 uppercase tracking-wider">Amount</th>
                  <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-28 uppercase tracking-wider">Qty</th>
                  <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-36 uppercase tracking-wider">Transactions</th>
                </tr>
              </thead>
              <tbody>
                {sortedProducts.map((item, index) => (
                  <tr key={index} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="py-3 px-4 text-sm text-slate-600 font-medium text-center">{index + 1}</td>
                    <td className="py-3 px-4 text-sm text-slate-800 font-medium text-center font-mono">{item.barcode}</td>
                    <td className="py-3 px-4 text-sm text-slate-800 font-medium text-center w-44">
                      <div className="flex flex-col gap-1">
                        {(item.products || []).map((product, idx) => (
                          <div key={idx} className="whitespace-normal break-words leading-snug">{product}</div>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-sm text-slate-800 font-semibold text-center">
                      {item.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-4 text-sm text-slate-800 font-semibold text-center">
                      {item.totalQty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                    </td>
                    <td className="py-3 px-4 text-sm text-slate-800 font-semibold text-center">{item.transactions}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-slate-300 bg-slate-100 font-bold">
                  <td className="py-3 px-4 text-sm text-slate-800 text-center" colSpan={3}>Total</td>
                  <td className="py-3 px-4 text-sm text-slate-800 text-center">
                    {productTotals.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 px-4 text-sm text-slate-800 text-center">
                    {productTotals.totalQty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </td>
                  <td className="py-3 px-4 text-sm text-slate-800 text-center">
                    {productTotals.totalTransactions}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}
    </div>
  );
}
