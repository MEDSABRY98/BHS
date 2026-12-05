'use client';

import { useState, useEffect } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import type { ProductSalesRow } from '../Types';

interface ProductsTabProps {
  productsData: ProductSalesRow[];
  showCosts: boolean;
  onExport: () => void;
}

export default function ProductsTab({ productsData, showCosts, onExport }: ProductsTabProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 50;

  useEffect(() => {
    setCurrentPage(1);
  }, [productsData]);

  const totalPages = Math.ceil(productsData.length / rowsPerPage);
  const startIndex = (currentPage - 1) * rowsPerPage;
  const currentData = productsData.slice(startIndex, startIndex + rowsPerPage);

  const totalAmount = productsData.reduce((sum, item) => sum + item.amount, 0);
  const totalQty = productsData.reduce((sum, item) => sum + item.qty, 0);
  const totalInvoices = productsData.reduce((sum, item) => sum + (item.invoiceCount || 0), 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-black text-slate-900 tracking-tight">Products Sales</h2>
        <button
          onClick={onExport}
          className="h-10 w-10 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group"
          title="Export Products to Excel"
        >
          <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />
        </button>
      </div>
      {productsData.length === 0 ? (
        <NoData />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full table-fixed">
            <thead className="bg-slate-900">
              <tr className="border-b border-slate-800">
                <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-16 uppercase tracking-wider">#</th>
                <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-36 uppercase tracking-wider">Barcode</th>
                <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider">Product</th>
                <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-32 uppercase tracking-wider">Amount</th>
                {showCosts && <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-28 uppercase tracking-wider">Avg Cost</th>}
                <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-28 uppercase tracking-wider">Avg Price</th>
                <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-24 uppercase tracking-wider">Quantity</th>
                <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-28 uppercase tracking-wider">Purchase Count</th>
                <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-28 uppercase tracking-wider">LID</th>
              </tr>
            </thead>
            <tbody>
              {currentData.map((item, index) => {
                const actualIndex = startIndex + index + 1;
                return (
                <tr
                  key={index}
                  className={`border-b border-slate-100 hover:bg-slate-50 ${
                    item.isDuplicate ? 'bg-yellow-50 hover:bg-yellow-100' : ''
                  }`}
                >
                  <td className="py-3 px-4 text-base text-slate-600 font-medium text-center">{actualIndex}</td>
                  <td
                    className={`py-3 px-4 text-base font-medium text-center ${
                      item.isDuplicate ? 'text-red-600 font-bold' : 'text-slate-800'
                    }`}
                  >
                    {item.barcode || '-'}
                  </td>
                  <td className="py-3 px-4 text-base text-slate-800 font-medium text-center whitespace-normal break-words" title={item.product}>
                    {item.product}
                  </td>
                  <td className="py-3 px-4 text-base text-slate-800 font-semibold text-center">
                    {item.amount.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                  {showCosts && (
                    <td className="py-3 px-4 text-base text-slate-800 font-semibold text-center">
                      {item.avgCost % 1 === 0
                        ? item.avgCost.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
                        : item.avgCost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  )}
                  <td className="py-3 px-4 text-base text-slate-800 font-semibold text-center">
                    {item.avgPrice % 1 === 0
                      ? item.avgPrice.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
                      : item.avgPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 px-4 text-base text-slate-800 font-semibold text-center">
                    {item.qty.toLocaleString('en-US', {
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 0,
                    })}
                  </td>
                  <td className="py-3 px-4 text-base text-slate-800 font-semibold text-center">
                    {item.invoiceCount || 0}
                  </td>
                  <td className="py-3 px-4 text-base text-slate-800 font-medium text-center">
                    {item.lastInvoiceDate
                      ? new Date(item.lastInvoiceDate).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })
                      : '-'}
                  </td>
                </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-amber-50 border-t-2 border-[#D4AF37]">
                <td colSpan={3} className="py-4 px-4 text-base text-slate-800 font-bold text-right">
                  
                </td>
                <td className="py-4 px-4 text-base text-slate-900 font-bold text-center">
                  {totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                {showCosts && <td className="py-4 px-4"></td>}
                <td className="py-4 px-4"></td>
                <td className="py-4 px-4 text-base text-slate-900 font-bold text-center">
                  {totalQty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </td>
                <td className="py-4 px-4 text-base text-slate-900 font-bold text-center">
                  {totalInvoices.toLocaleString('en-US')}
                </td>
                <td className="py-4 px-4"></td>
              </tr>
            </tfoot>
          </table>
          
          {totalPages > 1 && (
            <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4">
              <div className="text-sm text-slate-500">
                Showing{' '}
                <span className="font-semibold text-slate-900">
                  {Math.min(startIndex + 1, productsData.length)}
                </span>{' '}
                to{' '}
                <span className="font-semibold text-slate-900">
                  {Math.min(startIndex + rowsPerPage, productsData.length)}
                </span>{' '}
                of <span className="font-semibold text-slate-900">{productsData.length}</span> products
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]"
                >
                  Previous
                </button>
                <div className="flex items-center gap-1">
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
                        className={`w-10 h-10 flex items-center justify-center text-sm font-medium rounded-lg transition-all ${
                          currentPage === pageNum
                            ? 'bg-slate-900 text-white shadow-md'
                            : 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}
                </div>
                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
