import React, { useMemo } from 'react';
import { flexRender, Table } from '@tanstack/react-table';
import { Printer, Mail } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { CustomerAnalysis } from '@/types';
import { copyToClipboard, calculateDebtRating, formatDmy } from '../CstomersUtils';

interface NoTagsViewProps {
  table: Table<CustomerAnalysis>;
  selectedCustomersForDownload: Set<string>;
  toggleCustomerSelection: (name: string) => void;
  setSelectedCustomer: (name: string) => void;
  setSelectedCustomerForMonths: (name: string) => void;
  setSelectedCollectionStats: (stats: any) => void;
  setSelectedRatingCustomer: (customer: CustomerAnalysis) => void;
  setRatingBreakdown: (breakdown: any) => void;

  mode?: string;
  customerAnalysis: CustomerAnalysis[];
  filteredData: CustomerAnalysis[];
  isDateFilterActive: boolean;
}

const NoTagsView: React.FC<NoTagsViewProps> = ({
  table,
  selectedCustomersForDownload,
  toggleCustomerSelection,
  setSelectedCustomer,
  setSelectedCustomerForMonths,
  setSelectedCollectionStats,
  setSelectedRatingCustomer,
  setRatingBreakdown,
  mode,
  customerAnalysis,
  filteredData,
  isDateFilterActive,
}) => {
  const untaggedData = useMemo(() => {
    return filteredData.filter(c => !c.customerTags || c.customerTags.size === 0);
  }, [filteredData]);

  const untaggedRows = useMemo(() => {
    return table.getRowModel().rows.filter(row => !row.original.customerTags || row.original.customerTags.size === 0);
  }, [table.getRowModel().rows]);
  return (
    <>
      <div className="mb-4 bg-slate-900 p-4 rounded-xl border border-slate-800">
        <div className="grid grid-cols-1 md:grid-cols-7 gap-4">
          {table.getHeaderGroups().map((headerGroup) => (
            <div key={headerGroup.id} className="contents">
              {headerGroup.headers.filter(h => h.column.id !== 'select').map((header) => {
                const columnId = header.column.id;
                const isName = columnId === 'customerName';
                const isCity = columnId === 'city';
                return (
                  <div
                    key={header.id}
                    className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg transition-all duration-200 font-semibold text-sm uppercase tracking-wider text-white ${isName ? 'md:col-span-3' : 'md:col-span-1'
                      } ${isCity ? 'hidden md:flex' : ''} hover:bg-slate-800 cursor-pointer`}
                  >
                    <div className="flex items-center justify-center gap-2 w-full">
                      {isName && (
                        <div className="flex items-center gap-2 mr-2">
                          {(() => {
                            const selectHeader = headerGroup.headers.find(h => h.column.id === 'select');
                            return selectHeader ? flexRender(selectHeader.column.columnDef.header, selectHeader.getContext()) : null;
                          })()}
                        </div>
                      )}
                      <button
                        onClick={header.column.getToggleSortingHandler()}
                        className="flex items-center justify-center gap-2 text-white"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <span className="text-white">
                          {{
                            asc: '↑',
                            desc: '↓',
                          }[header.column.getIsSorted() as string] ?? (
                              <span className="text-slate-400">↕</span>
                            )}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {untaggedRows.length === 0 ? (
        <NoData />
      ) : (
        <>
          <div className="space-y-2 mb-6">
            {untaggedRows.map((row, index) => {
              const customer = row.original;
              const netDebt = customer.netDebt;
              const totalDebit = customer.totalDebit;
              const collectionRate = totalDebit > 0 ? ((customer.totalCredit / totalDebit) * 100) : 0;
              const creditDenom = customer.totalCredit || 0;
              const payRate = creditDenom > 0 ? ((customer.creditPayments || 0) / creditDenom * 100) : 0;
              const returnRate = creditDenom > 0 ? ((customer.creditReturns || 0) / creditDenom * 100) : 0;
              const discountRate = creditDenom > 0 ? ((customer.creditDiscounts || 0) / creditDenom * 100) : 0;
              const rating = calculateDebtRating(customer);
              const ratingColor = rating === 'Good' ? 'from-emerald-500 to-green-600' : rating === 'Medium' ? 'from-amber-500 to-yellow-600' : 'from-red-500 to-rose-600';
              const ratingBg = rating === 'Good' ? 'bg-emerald-50 border-emerald-200' : rating === 'Medium' ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200';
              const ratingText = rating === 'Good' ? 'text-emerald-700' : rating === 'Medium' ? 'text-amber-700' : 'text-red-700';

              return (
                <div
                  key={row.id}
                  className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] hover:shadow-[0_8px_28px_-6px_rgba(0,0,0,0.10)] transition-all duration-300 hover:border-[#D4AF37]/50 overflow-hidden group"
                >
                  <div className="py-3 px-4">
                    <div className="grid grid-cols-1 md:grid-cols-7 gap-4">
                      <div className="md:col-span-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-slate-400 min-w-[24px]">#{index + 1}</span>
                          <input
                            type="checkbox"
                            checked={selectedCustomersForDownload.has(customer.customerName)}
                            onChange={() => toggleCustomerSelection(customer.customerName)}
                            onClick={(e) => e.stopPropagation()}
                            className="w-5 h-5 text-[#B8860B] bg-slate-100 border-slate-300 rounded focus:ring-[#D4AF37] cursor-pointer shrink-0"
                          />
                          <button
                            onClick={() => setSelectedCustomer(customer.customerName)}
                            className="text-lg font-bold text-slate-900 hover:text-[#B8860B] transition-colors text-left flex-1 group-hover:underline"
                          >
                            {customer.customerName}
                          </button>
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              const buttonEl = (e.currentTarget as HTMLButtonElement | null);
                              const originalTitle = buttonEl?.title || 'Copy customer name';
                              const success = await copyToClipboard(customer.customerName);
                              if (success && buttonEl) {
                                buttonEl.title = 'Copied!';
                                setTimeout(() => { buttonEl.title = originalTitle; }, 2000);
                              }
                            }}
                            className="flex flex-col gap-0.5 p-1 hover:bg-slate-100 rounded transition-colors shrink-0 ml-auto"
                            title="Copy customer name"
                          >
                            <div className="w-3 h-3 border border-slate-600 rounded-sm"></div>
                            <div className="w-3 h-3 border border-slate-600 rounded-sm"></div>
                          </button>
                        </div>
                      </div>

                      <div className="md:col-span-1 hidden md:flex items-center justify-center">
                        <span className="text-sm font-semibold text-slate-700 text-center">
                          {(() => {
                            const val = customer.cities;
                            if (val && val instanceof Set && val.size > 0) return Array.from(val).join(', ');
                            if (Array.isArray(val) && val.length > 0) return val.join(', ');
                            return '-';
                          })()}
                        </span>
                      </div>

                      <div className="md:col-span-1">
                        <button
                          onClick={() => setSelectedCustomerForMonths(customer.customerName)}
                          className={`text-xl font-bold transition-colors w-full text-center ${netDebt > 0 ? 'text-red-600 hover:text-red-700' : netDebt < 0 ? 'text-green-600 hover:text-green-700' : 'text-slate-600 hover:text-slate-700'}`}
                          title="Click to view monthly debt breakdown"
                        >
                          {netDebt.toLocaleString('en-US')}
                        </button>
                      </div>



                      <div className="md:col-span-1 flex items-center justify-center">
                        <div className="text-center">
                          <span className="text-lg font-bold text-slate-700">
                            {customer.avgPaymentInterval ? `${customer.avgPaymentInterval.toFixed(1)} days` : '-'}
                          </span>
                        </div>
                      </div>

                      <div className="md:col-span-1">
                        <div className="flex justify-center">
                          <button
                            onClick={() => {
                              const breakdown = calculateDebtRating(customer, true);
                              setSelectedRatingCustomer(customer);
                              setRatingBreakdown(breakdown);
                            }}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold ${ratingText} ${ratingBg} border-2 transition-all hover:shadow-lg hover:scale-105 cursor-pointer`}
                            title="اضغط لعرض تفاصيل التقييم"
                          >
                            <div className={`w-2 h-2 rounded-full bg-gradient-to-r ${ratingColor}`}></div>
                            {rating}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] mt-6 overflow-hidden">
            <div className="py-3 px-4">
              <div className="grid grid-cols-1 md:grid-cols-7 gap-4 items-center">
                <div className="md:col-span-3"></div>
                <div className="md:col-span-1 hidden md:block"></div>
                <div className="md:col-span-1">
                  <p className={`text-xl font-bold text-center ${untaggedData.reduce((sum, c) => sum + c.netDebt, 0) > 0 ? 'text-red-600' : untaggedData.reduce((sum, c) => sum + c.netDebt, 0) < 0 ? 'text-green-600' : 'text-slate-600'}`}>
                    {untaggedData.reduce((sum, c) => sum + c.netDebt, 0).toLocaleString('en-US')}
                  </p>
                </div>
                <div className="md:col-span-1 flex items-center justify-center">
                  <div className="text-center">
                    <span className="text-lg font-bold text-slate-700">
                      {(() => {
                        const c = untaggedData.filter(d => d.avgPaymentInterval);
                        if (!c.length) return '-';
                        const avg = c.reduce((sum, d) => sum + (d.avgPaymentInterval || 0), 0) / c.length;
                        return `${avg.toFixed(1)} days`;
                      })()}
                    </span>
                  </div>
                </div>
                <div className="md:col-span-1"><p className="text-xl font-bold text-[#B8860B] text-center" title="Total Customers Count">{untaggedData.length}</p></div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
};

export default NoTagsView;
