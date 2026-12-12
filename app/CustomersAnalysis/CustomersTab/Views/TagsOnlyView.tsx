import React, { useMemo, Fragment } from 'react';
import { flexRender, Table, Row } from '@tanstack/react-table';
import { Printer, Mail, Tag } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { CustomerAnalysis } from '@/types';
import { copyToClipboard, calculateDebtRating, formatDmy } from '../CstomersUtils';

interface TagsOnlyViewProps {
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

const TagsOnlyView: React.FC<TagsOnlyViewProps> = ({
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
  const taggedData = useMemo(() => {
    return filteredData.filter(c => c.customerTags && c.customerTags.size > 0);
  }, [filteredData]);

  const groupedRows = useMemo(() => {
    const taggedRows = table.getRowModel().rows.filter(row => row.original.customerTags && row.original.customerTags.size > 0);
    const groups: Record<string, typeof taggedRows> = {};

    taggedRows.forEach(row => {
      const tags = Array.from(row.original.customerTags || []);
      tags.forEach(tag => {
        if (!groups[tag]) groups[tag] = [];
        groups[tag].push(row);
      });
    });

    const sortedTags = Object.keys(groups).sort();

    const result: { tag: string; rows: typeof taggedRows }[] = [];
    sortedTags.forEach(tag => {
      const rows = groups[tag];
      rows.sort((a, b) => {
        const cityA = (Array.from(a.original.cities || [])[0] as string) || '';
        const cityB = (Array.from(b.original.cities || [])[0] as string) || '';
        if (cityA !== cityB) return cityA.localeCompare(cityB);

        const nameA = a.original.customerName || '';
        const nameB = b.original.customerName || '';
        if (nameA !== nameB) return nameA.localeCompare(nameB);

        return (b.original.netDebt || 0) - (a.original.netDebt || 0);
      });
      result.push({ tag, rows });
    });

    return result;
  }, [table.getRowModel().rows]);
  return (
    <>
      <div className="mb-3 bg-[#182E56] px-4 py-3 rounded-2xl border-b-[3px] border-[#C4A052] shadow-sm">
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
                    className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg transition-all duration-200 font-black text-[11px] uppercase tracking-[0.1em] text-[#C4A052] ${isName ? 'md:col-span-3' : 'md:col-span-1'
                      } ${isCity ? 'hidden md:flex' : ''} hover:bg-[#223a6b] cursor-pointer`}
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
                        className="flex items-center justify-center gap-2 text-[#C4A052]"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <span className="text-[#C4A052]">
                          {{
                            asc: '↑',
                            desc: '↓',
                          }[header.column.getIsSorted() as string] ?? (
                              <span className="text-[#C4A052]/50">↕</span>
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

      {groupedRows.length === 0 ? (
        <NoData />
      ) : (
        <>
          <div className="space-y-6 mb-6">
            {groupedRows.map((group) => {
              const groupNetDebt = group.rows.reduce((sum, row) => sum + row.original.netDebt, 0);
              return (
                <div key={group.tag} className="space-y-2">
                  <div className="flex items-center gap-2 px-2 py-3 bg-[#182E56]/[0.06] rounded-2xl border border-[#182E56]/10">
                    <Tag className="w-5 h-5 text-[#C4A052]" />
                    <h3 className="text-base font-black text-[#182E56]">{group.tag}</h3>
                    <span className="ml-auto bg-white px-3 py-1 rounded-full text-[#182E56] font-bold text-sm border border-[#182E56]/15">
                      {group.rows.length} Customers
                    </span>
                  </div>

                  {group.rows.map((row, index) => {
                    const customer = row.original;
                    const netDebt = customer.netDebt;
                    const totalDebit = customer.totalDebit;
                    const rating = calculateDebtRating(customer);
                    const ratingColor = rating === 'Good' ? 'from-emerald-500 to-green-600' : rating === 'Medium' ? 'from-amber-500 to-yellow-600' : 'from-red-500 to-rose-600';
                    const ratingBg = rating === 'Good' ? 'bg-emerald-50 border-emerald-200' : rating === 'Medium' ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200';
                    const ratingText = rating === 'Good' ? 'text-emerald-700' : rating === 'Medium' ? 'text-amber-700' : 'text-red-700';

                    return (
                      <div
                        key={`${group.tag}-${row.id}`}
                        className="bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-md hover:border-[#C4A052]/60 hover:bg-[#C4A052]/[0.04] transition-all duration-200 overflow-hidden group ml-4"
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
                                  className="w-5 h-5 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 cursor-pointer shrink-0"
                                />
                                <button
                                  onClick={() => setSelectedCustomer(customer.customerName)}
                                  className="text-[15px] font-black text-slate-900 hover:text-[#182E56] transition-colors text-left flex-1 group-hover:underline"
                                >
                                  {customer.customerName}
                                </button>
                              </div>
                            </div>

                            <div className="md:col-span-1 hidden md:flex items-center justify-center">
                              <span className="text-sm font-semibold text-gray-700 text-center">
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
                                className={`text-base font-black transition-colors w-full text-center ${netDebt > 0 ? 'text-red-600 hover:text-red-700' : netDebt < 0 ? 'text-green-600 hover:text-green-700' : 'text-gray-600 hover:text-gray-700'}`}
                              >
                                {netDebt.toLocaleString('en-US')}
                              </button>
                            </div>

                            <div className="md:col-span-1 flex items-center justify-center">
                              <div className="text-center">
                                <span className="text-sm font-bold text-slate-700">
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

                  {/* Tag Total Row */}
                  <div className="ml-4 bg-[#F6F0E0] rounded-2xl border-2 border-[#C4A052] p-3 mt-2 shadow-sm">
                    <div className="grid grid-cols-1 md:grid-cols-7 gap-4 items-center">
                      <div className="md:col-span-3">
                        <span className="font-bold text-gray-700">Total for {group.tag}</span>
                      </div>
                      <div className="md:col-span-1 hidden md:block"></div>
                      <div className="md:col-span-1 text-center">
                        <span className={`text-base font-black ${groupNetDebt > 0 ? 'text-red-600' : groupNetDebt < 0 ? 'text-green-600' : 'text-gray-600'}`}>
                          {groupNetDebt.toLocaleString('en-US')}
                        </span>
                      </div>
                      <div className="md:col-span-1 text-center">
                        <span className="font-bold text-gray-500">
                          {(() => {
                            const c = group.rows.filter(d => d.original.avgPaymentInterval);
                            if (!c.length) return '-';
                            const avg = c.reduce((sum, d) => sum + (d.original.avgPaymentInterval || 0), 0) / c.length;
                            return `${avg.toFixed(1)} days`;
                          })()}
                        </span>
                      </div>
                      <div className="md:col-span-1"></div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-[#F6F0E0] rounded-2xl border-2 border-[#C4A052] shadow-sm mt-6 overflow-hidden">
            <div className="py-3 px-4">
              <div className="grid grid-cols-1 md:grid-cols-7 gap-4 items-center">
                <div className="md:col-span-3"></div>
                <div className="md:col-span-1 hidden md:block"></div>
                <div className="md:col-span-1">
                  <p className={`text-base font-black text-center ${taggedData.reduce((sum, c) => sum + c.netDebt, 0) > 0 ? 'text-red-600' : taggedData.reduce((sum, c) => sum + c.netDebt, 0) < 0 ? 'text-green-600' : 'text-gray-600'}`}>
                    {taggedData.reduce((sum, c) => sum + c.netDebt, 0).toLocaleString('en-US')}
                  </p>
                </div>
                <div className="md:col-span-1 flex items-center justify-center">
                  <div className="text-center">
                    <span className="text-sm font-bold text-slate-700">
                      {(() => {
                        const c = taggedData.filter(d => d.avgPaymentInterval);
                        if (!c.length) return '-';
                        const avg = c.reduce((sum, d) => sum + (d.avgPaymentInterval || 0), 0) / c.length;
                        return `${avg.toFixed(1)} days`;
                      })()}
                    </span>
                  </div>
                </div>
                <div className="md:col-span-1"><p className="text-base font-black text-[#182E56] text-center" title="Total Customers Count">{taggedData.length}</p></div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
};

export default TagsOnlyView;
