'use client';

import { useMemo, useState, Fragment } from 'react';
import { exportDebitExcelTable } from '@/app/CustomersAnalysis/Utils/ExcelExport';
import {
  useReactTable,
  getCoreRowModel,
  getPaginationRowModel,
  flexRender,
  createColumnHelper,
  PaginationState,
} from '@tanstack/react-table';
import { FileSpreadsheet, Activity } from 'lucide-react';
import { InvoiceRow } from '@/types';
import NoData from '@/app/Components/DataState/NoDataTab';
import { useDebouncedValue } from '../Hooks/useDebouncedValue';

interface CustomersOpenMatchesTabProps {
  data: InvoiceRow[];
}

interface OpenMatchItem {
  customerName: string;
  date: Date;
  number: string;
  debit: number;
  credit: number;
  remainingAmount: number;
  type: 'Payment' | 'R-Payment' | 'Discount' | 'Return' | 'Sales' | 'OB' | 'Our-Paid';
  matching?: string;
}

const columnHelper = createColumnHelper<OpenMatchItem>();

const parseDate = (dateStr: string): Date | null => {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) return d;

  const parts = dateStr.split(/[\/\-]/);
  if (parts.length === 3) {
    const p1 = parseInt(parts[0]);
    const p2 = parseInt(parts[1]);
    const p3 = parseInt(parts[2]);
    if (p1 > 12 || p3 > 31) {
      return new Date(p3, p2 - 1, p1);
    }
  }
  return null;
};

export default function OpenTransactionsTab({ data }: CustomersOpenMatchesTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery);
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [selectedInvoiceNumber, setSelectedInvoiceNumber] = useState<string | null>(null);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 50,
  });
  const [viewMode, setViewMode] = useState<'details' | 'byCustomer'>('details');
  const [expandedCustomer, setExpandedCustomer] = useState<string | null>(null);

  const openMatches = useMemo(() => {
    const customerGroups = new Map<string, InvoiceRow[]>();
    data.forEach(row => {
      const customer = row.customerName;
      if (!customerGroups.has(customer)) {
        customerGroups.set(customer, []);
      }
      customerGroups.get(customer)!.push(row);
    });

    const items: OpenMatchItem[] = [];

    customerGroups.forEach((customerInvoices, customerName) => {
      // Legacy matching index logic removed to strictly respect Google Sheet residualAmount column
      // (Simplified loop to prep for mapping)

      const invoicesWithNetDebt = customerInvoices.map((invoice, index) => {
        let residual: number | undefined = undefined;

        // Strictly use residualAmount from Google Sheet if available
        if (invoice.matching && invoice.residualAmount !== undefined && Math.abs(invoice.residualAmount) > 0.01) {
          residual = invoice.residualAmount;
        }

        return {
          ...invoice,
          netDebt: invoice.debit - invoice.credit,
          residual
        };
      });

      // Filter for open items (unmatched OR with residual)
      const openInvoices = invoicesWithNetDebt.filter(inv => {
        if (!inv.matching) {
          return Math.abs(inv.netDebt) > 0.01;
        }
        return inv.residual !== undefined && Math.abs(inv.residual) > 0.01;
      }).map(inv => {
        let difference = inv.residual !== undefined ? inv.residual : inv.netDebt;

        const adjustedCredit = inv.debit - difference;

        return {
          ...inv,
          credit: adjustedCredit,
          difference
        };
      });

      // Categorize and add open items
      openInvoices.forEach(inv => {
        const num = inv.number?.toString().toUpperCase() || '';
        const rowDate = parseDate(inv.date);
        if (!rowDate) return;

        let type: OpenMatchItem['type'] | null = null;

        if (num.startsWith('OB')) {
          type = 'OB';
        } else if (num.startsWith('BNK')) {
          // Bank transfers with Debit are 'R-Payment' (Bounced/Refund)
          type = inv.debit > 0.01 ? 'R-Payment' : 'Payment';
        } else if (num.startsWith('PBNK') && inv.debit > 0.01) {
          type = 'Our-Paid';
        } else if ((num.startsWith('SAL') || num.startsWith('INV'))) {
          // Only show SAL if it's partially closed (has matching and residual)
          // Don't show unmatched SAL (fully open)
          if (inv.matching && inv.residual !== undefined && Math.abs(inv.residual) > 0.01) {
            type = 'Sales';
          }
        } else if ((num.startsWith('RSAL') || num.startsWith('RINV'))) {
          type = 'Return';
        } else if (num.startsWith('JV') || num.startsWith('BIL')) {
          type = 'Discount';
        } else if (inv.credit > 0.01) {
          // Payment (credit > 0, not SAL/RSAL/BIL/JV/OB)
          type = 'Payment';
        }

        if (type && Math.abs(inv.difference) > 0.01) {
          items.push({
            customerName,
            date: rowDate,
            number: inv.number || '',
            debit: inv.debit,
            credit: inv.credit,
            remainingAmount: inv.difference, // Keep the sign (positive or negative)
            type,
            matching: inv.matching
          });
        }
      });
    });

    // Sort by date descending
    return items.sort((a, b) => b.date.getTime() - a.date.getTime());
  }, [data]);

  const filteredItems = useMemo(() => {
    let filtered = openMatches;

    // Type filter
    if (typeFilter !== 'ALL') {
      if (typeFilter === 'ALL - R') {
        filtered = filtered.filter(item => Math.abs(item.debit) > 0.01 && Math.abs(item.credit) > 0.01);
      } else if (typeFilter.endsWith(' - R')) {
        const baseType = typeFilter.replace(' - R', '');
        filtered = filtered.filter(item =>
          item.type === baseType &&
          Math.abs(item.debit) > 0.01 &&
          Math.abs(item.credit) > 0.01
        );
      } else {
        filtered = filtered.filter(item => item.type === typeFilter);
      }
    }

    // Date range filter
    if (dateFrom || dateTo) {
      filtered = filtered.filter(item => {
        const itemDate = new Date(item.date);
        itemDate.setHours(0, 0, 0, 0);

        if (dateFrom) {
          const fromDate = new Date(dateFrom);
          fromDate.setHours(0, 0, 0, 0);
          if (itemDate < fromDate) return false;
        }

        if (dateTo) {
          const toDate = new Date(dateTo);
          toDate.setHours(23, 59, 59, 999);
          if (itemDate > toDate) return false;
        }

        return true;
      });
    }

    // Search query filter
    if (debouncedSearch.trim()) {
      const query = debouncedSearch.toLowerCase();
      filtered = filtered.filter(item =>
        item.customerName.toLowerCase().includes(query) ||
        item.number.toLowerCase().includes(query) ||
        item.date.toLocaleDateString('en-GB').toLowerCase().includes(query) ||
        item.debit.toString().includes(query) ||
        item.credit.toString().includes(query) ||
        item.remainingAmount.toString().includes(query) ||
        item.matching?.toLowerCase().includes(query)
      );
    }

    return filtered;
  }, [openMatches, typeFilter, dateFrom, dateTo, debouncedSearch]);

  const groupedByCustomer = useMemo(() => {
    const map = new Map<
      string,
      {
        customerName: string;
        itemCount: number;
        totalDebit: number;
        totalCredit: number;
        totalRemaining: number;
      }
    >();

    filteredItems.forEach((item) => {
      const key = item.customerName || 'Unknown';
      if (!map.has(key)) {
        map.set(key, {
          customerName: key,
          itemCount: 0,
          totalDebit: 0,
          totalCredit: 0,
          totalRemaining: 0,
        });
      }
      const entry = map.get(key)!;
      entry.itemCount += 1;
      entry.totalDebit += item.debit;
      entry.totalCredit += item.credit;
      entry.totalRemaining += item.remainingAmount;
    });

    return Array.from(map.values()).sort((a, b) =>
      a.customerName.localeCompare(b.customerName),
    );
  }, [filteredItems]);

  const getTypeColor = (type: OpenMatchItem['type']) => {
    switch (type) {
      case 'Payment':
        return 'bg-green-100 text-green-700';
      case 'R-Payment':
        return 'bg-red-100 text-red-700';
      case 'Discount':
        return 'bg-yellow-100 text-yellow-700';
      case 'Return':
        return 'bg-orange-100 text-orange-700';
      case 'Sales':
        return 'bg-amber-50 text-[#B8860B]';
      case 'OB':
        return 'bg-purple-100 text-purple-700';
      case 'Our-Paid':
        return 'bg-emerald-100 text-emerald-800';
      default:
        return 'bg-slate-100 text-slate-700';
    }
  };

  const columns = useMemo(
    () => [
      columnHelper.accessor('customerName', {
        header: 'Customer Name',
        cell: (info) => info.getValue(),
      }),
      columnHelper.accessor('date', {
        header: 'Date',
        cell: (info) => info.getValue().toLocaleDateString('en-GB'),
      }),
      columnHelper.accessor('number', {
        header: 'Invoice Number',
        cell: (info) => {
          const invoiceNumber = info.getValue();
          const maxLength = 20;
          const displayText = invoiceNumber.length > maxLength
            ? `${invoiceNumber.substring(0, maxLength)}...`
            : invoiceNumber;

          return (
            <button
              onClick={() => setSelectedInvoiceNumber(invoiceNumber)}
              className="text-[#B8860B] hover:text-[#B8860B] hover:underline cursor-pointer font-mono text-sm truncate max-w-full block mx-auto"
              title={invoiceNumber}
            >
              {displayText}
            </button>
          );
        },
      }),
      columnHelper.accessor('type', {
        header: 'Type',
        cell: (info) => (
          <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getTypeColor(info.getValue())}`}>
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor('debit', {
        header: 'Debit',
        cell: (info) =>
          <span className="font-black text-black">{info.getValue().toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>,
      }),
      columnHelper.accessor('credit', {
        header: 'Credit',
        cell: (info) =>
          <span className="font-black text-slate-500">{info.getValue().toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>,
      }),
      columnHelper.accessor('remainingAmount', {
        header: 'Remaining Amount',
        cell: (info) => {
          const value = info.getValue();
          const isNegative = value < 0;
          return (
            <span className={`font-black ${isNegative ? 'text-green-600' : 'text-orange-600'}`}>
              {value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          );
        },
      }),
      columnHelper.accessor('matching', {
        header: 'Matching',
        cell: (info) => {
          const matching = info.getValue();
          return matching ? (
            <span className="text-[#B8860B] font-mono text-sm">{matching}</span>
          ) : (
            <span className="text-slate-400">-</span>
          );
        },
      }),
    ],
    []
  );

  const table = useReactTable({
    data: filteredItems,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    state: {
      pagination,
    },
    onPaginationChange: setPagination,
  });

  const exportToExcel = async () => {
    const headers = ['Customer Name', 'Date', 'Invoice Number', 'Type', 'Debit', 'Credit', 'Remaining Amount', 'Matching'];
    const rows = filteredItems.map((item) => [
      item.customerName,
      item.date.toLocaleDateString('en-GB'),
      item.number,
      item.type,
      item.debit,
      item.credit,
      item.remainingAmount,
      item.matching || '',
    ]);

    const totalDebit = filteredItems.reduce((sum, item) => sum + item.debit, 0);
    const totalCredit = filteredItems.reduce((sum, item) => sum + item.credit, 0);
    const totalRemaining = filteredItems.reduce((sum, item) => sum + item.remainingAmount, 0);
    rows.push(['Total', '', '', '', totalDebit, totalCredit, totalRemaining, '']);

    await exportDebitExcelTable(
      headers,
      rows,
      `open_transactions_${new Date().toISOString().split('T')[0]}`,
      {
        sheetName: 'Open Items',
        numericColumns: ['Debit', 'Credit', 'Remaining Amount'],
      }
    );
  };

  return (
    <div className="font-sans">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-3">
            <Activity className="w-8 h-8 text-[#B8860B] shrink-0" />
            Open Transactions
          </h1>
          <div className="flex flex-wrap gap-2">
            <span className="bg-amber-50 text-[#B8860B] px-3 py-1 rounded-full text-xs font-black border border-[#D4AF37]/50 shadow-sm">
              {filteredItems.length.toLocaleString()} {debouncedSearch && `of ${openMatches.length.toLocaleString()}`} Items
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="inline-flex items-center bg-white rounded-xl shadow-sm border border-slate-200 p-1">
            <button
              type="button"
              onClick={() => setViewMode('details')}
              className={`px-4 py-2 font-black text-xs uppercase tracking-wider rounded-lg transition-all ${viewMode === 'details'
                ? 'bg-slate-900 text-white shadow'
                : 'text-slate-500 hover:text-black'
                }`}
            >
              Detail View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('byCustomer')}
              className={`px-4 py-2 font-black text-xs uppercase tracking-wider rounded-lg transition-all ${viewMode === 'byCustomer'
                ? 'bg-slate-900 text-white shadow'
                : 'text-slate-500 hover:text-black'
                }`}
            >
              Group by Customer
            </button>
          </div>
          
          <button
            onClick={exportToExcel}
            className="flex items-center justify-center h-11 w-11 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors shadow-sm shrink-0 cursor-pointer"
            title="Export to Excel"
          >
            <FileSpreadsheet className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Filters - Unified Row */}
      <div className="mb-6 flex flex-wrap items-center justify-center gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100 shadow-sm">
        {/* Search Box */}
        <div className="flex-1 min-w-[300px] max-w-md">
          <input
            type="text"
            placeholder="Search transactions..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4AF37] shadow-sm"
          />
        </div>

        {/* Date Filters Wrapper */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">From:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4AF37] text-sm bg-white shadow-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">To:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4AF37] text-sm bg-white shadow-sm"
            />
          </div>
        </div>

        {/* Type Filter */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Type:</span>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4AF37] text-sm bg-white shadow-sm min-w-[160px]"
          >
            <option value="ALL">All Types</option>
            <option value="ALL - R">All Types - R</option>
            <option value="Payment">Payments</option>
            <option value="Payment - R">Payments - R</option>
            <option value="R-Payment">R-Payment</option>
            <option value="R-Payment - R">R-Payment - R</option>
            <option value="Discount">Discounts</option>
            <option value="Discount - R">Discounts - R</option>
            <option value="Return">Returns</option>
            <option value="Return - R">Returns - R</option>
            <option value="Sales">Sales</option>
            <option value="Sales - R">Sales - R</option>
            <option value="OB">Opening Balance</option>
            <option value="OB - R">Opening Balance - R</option>
            <option value="Our-Paid">Our-Paid</option>
            <option value="Our-Paid - R">Our-Paid - R</option>
          </select>
        </div>

        {(dateFrom || dateTo) && (
          <button
            onClick={() => {
              setDateFrom('');
              setDateTo('');
            }}
            className="px-4 py-2 bg-white text-red-600 border border-red-100 rounded-lg hover:bg-red-50 transition-colors text-xs font-bold uppercase tracking-wider shadow-sm"
          >
            Clear
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        {viewMode === 'details' ? (
          <>
            <div className="overflow-x-auto">
              {table.getRowModel().rows.length === 0 ? (
                <NoData />
              ) : (
                <table className="w-full text-center border-collapse" style={{ tableLayout: 'fixed', minWidth: '1100px', direction: 'ltr' }}>
                  <thead className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
                    {table.getHeaderGroups().map((headerGroup) => (
                      <tr key={headerGroup.id} className="text-center">
                        {headerGroup.headers.map((header) => {
                          const getWidth = () => {
                            const columnId = header.column.id;
                            if (columnId === 'customerName') return '25%';
                            if (columnId === 'date') return '10%';
                            if (columnId === 'number') return '12%';
                            if (columnId === 'type') return '10%';
                            if (columnId === 'debit') return '10%';
                            if (columnId === 'credit') return '10%';
                            if (columnId === 'remainingAmount') return '13%';
                            if (columnId === 'matching') return '10%';
                            return 'auto';
                          };
                          return (
                            <th
                              key={header.id}
                              className="py-4.5 px-4 text-xs font-black uppercase tracking-wider text-center"
                              style={{ width: getWidth() }}
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                            </th>
                          );
                        })}
                      </tr>
                    ))}
                  </thead>
                  <tbody className="divide-y divide-slate-150">
                    {table.getRowModel().rows.map((row) => (
                      <tr key={row.id} className="group hover:bg-slate-50/50 transition-all text-center">
                        {row.getVisibleCells().map((cell) => {
                          const getWidth = () => {
                            const columnId = cell.column.id;
                            if (columnId === 'customerName') return '25%';
                            if (columnId === 'date') return '10%';
                            if (columnId === 'number') return '12%';
                            if (columnId === 'type') return '10%';
                            if (columnId === 'debit') return '10%';
                            if (columnId === 'credit') return '10%';
                            if (columnId === 'remainingAmount') return '13%';
                            if (columnId === 'matching') return '10%';
                            return 'auto';
                          };
                          return (
                            <td
                              key={cell.id}
                              className="py-5 px-4 text-center text-sm"
                              style={{ width: getWidth() }}
                            >
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                    {filteredItems.length > 0 && (
                      <tr className="bg-slate-100 font-bold border-t-2 border-slate-300 text-center">
                        <td className="py-5 px-4 text-sm font-black text-black">Total</td>
                        <td className="py-5 px-4">-</td>
                        <td className="py-5 px-4">-</td>
                        <td className="py-5 px-4">-</td>
                        <td className="py-5 px-4 text-sm font-black text-black">
                          {filteredItems.reduce((sum, item) => sum + item.debit, 0).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="py-5 px-4 text-sm font-black text-slate-500">
                          {filteredItems.reduce((sum, item) => sum + item.credit, 0).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="py-5 px-4 text-sm font-black">
                          {(() => {
                            const total = filteredItems.reduce((sum, item) => sum + item.remainingAmount, 0);
                            const isNegative = total < 0;
                            return (
                              <span
                                className={`font-black ${isNegative ? 'text-green-600' : 'text-orange-600'
                                  }`}
                              >
                                {total.toLocaleString('en-US', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-5 px-4">-</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>

            {/* Pagination Controls */}
            {table.getRowModel().rows.length > 0 && filteredItems.length > 0 && (
              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => table.setPageIndex(0)}
                    disabled={!table.getCanPreviousPage()}
                    className="px-3 py-1 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {'<<'}
                  </button>
                  <button
                    onClick={() => table.previousPage()}
                    disabled={!table.getCanPreviousPage()}
                    className="px-3 py-1 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {'<'}
                  </button>
                  <button
                    onClick={() => table.nextPage()}
                    disabled={!table.getCanNextPage()}
                    className="px-3 py-1 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {'>'}
                  </button>
                  <button
                    onClick={() => table.setPageIndex(table.getPageCount() - 1)}
                    disabled={!table.getCanNextPage()}
                    className="px-3 py-1 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {'>>'}
                  </button>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-sm text-slate-700">
                    Page{' '}
                    <strong>
                      {table.getState().pagination.pageIndex + 1} of {table.getPageCount()}
                    </strong>
                  </span>
                  <span className="text-sm text-slate-700">
                    Showing {table.getRowModel().rows.length} of {filteredItems.length} items
                  </span>
                  <select
                    value={table.getState().pagination.pageSize}
                    onChange={(e) => {
                      table.setPageSize(Number(e.target.value));
                    }}
                    className="px-2 py-1 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {[25, 50, 100, 200, 250].map((pageSize) => (
                      <option key={pageSize} value={pageSize}>
                        Show {pageSize}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="overflow-x-auto">
            {groupedByCustomer.length === 0 ? (
              <NoData />
            ) : (
              <table className="w-full text-center border-collapse" style={{ tableLayout: 'fixed', minWidth: '1100px', direction: 'ltr' }}>
                <thead className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
                  <tr className="text-center">
                    <th className="py-4.5 px-4 text-xs font-black uppercase tracking-wider text-left" style={{ width: '35%' }}>
                      Customer Name
                    </th>
                    <th className="py-4.5 px-4 text-xs font-black uppercase tracking-wider text-center" style={{ width: '15%' }}>
                      Transactions
                    </th>
                    <th className="py-4.5 px-4 text-xs font-black uppercase tracking-wider text-center" style={{ width: '15%' }}>
                      Total Debit
                    </th>
                    <th className="py-4.5 px-4 text-xs font-black uppercase tracking-wider text-center" style={{ width: '15%' }}>
                      Total Credit
                    </th>
                    <th className="py-4.5 px-4 text-xs font-black uppercase tracking-wider text-center" style={{ width: '20%' }}>
                      Total Remaining
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {groupedByCustomer.map((row) => {
                    const isNegative = row.totalRemaining < 0;
                    const isExpanded = expandedCustomer === row.customerName;
                    return (
                      <Fragment key={row.customerName}>
                        <tr
                          className="border-b hover:bg-slate-50 cursor-pointer"
                          onClick={() =>
                            setExpandedCustomer((prev) =>
                              prev === row.customerName ? null : row.customerName,
                            )
                          }
                        >
                          <td className="px-4 py-3 text-left text-base font-semibold text-slate-900">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold ${isExpanded
                                  ? 'bg-slate-900 text-white border-[#D4AF37]/50'
                                  : 'bg-white text-[#B8860B] border-[#D4AF37]/50'
                                  }`}
                              >
                                {isExpanded ? '-' : '+'}
                              </span>
                              <span>{row.customerName}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center text-base">
                            <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-semibold bg-amber-50 text-[#B8860B] border border-[#D4AF37]/50">
                              {row.itemCount}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center text-base">
                            {row.totalDebit.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="px-4 py-3 text-center text-base">
                            {row.totalCredit.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="px-4 py-3 text-center text-base">
                            <span
                              className={`font-semibold ${isNegative ? 'text-green-600' : 'text-orange-600'
                                }`}
                            >
                              {row.totalRemaining.toLocaleString('en-US', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50 border-b">
                            <td colSpan={5} className="px-4 py-3">
                              <div className="text-sm font-semibold text-slate-700 mb-2">
                                Open items for {row.customerName}
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-sm text-center border-collapse" style={{ direction: 'ltr' }}>
                                  <thead className="bg-slate-800 text-white">
                                    <tr className="text-center">
                                      <th className="py-3 px-3 text-[10px] font-black uppercase tracking-wider text-center">Date</th>
                                      <th className="py-3 px-3 text-[10px] font-black uppercase tracking-wider text-center">
                                        Invoice #
                                      </th>
                                      <th className="py-3 px-3 text-[10px] font-black uppercase tracking-wider text-center">Type</th>
                                      <th className="py-3 px-3 text-[10px] font-black uppercase tracking-wider text-center">Debit</th>
                                      <th className="py-3 px-3 text-[10px] font-black uppercase tracking-wider text-center">Credit</th>
                                      <th className="py-3 px-3 text-[10px] font-black uppercase tracking-wider text-center">
                                        Remaining
                                      </th>
                                      <th className="py-3 px-3 text-[10px] font-black uppercase tracking-wider text-center">
                                        Matching
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {filteredItems
                                      .filter((i) => i.customerName === row.customerName)
                                      .map((item, idx) => {
                                        const isNeg = item.remainingAmount < 0;
                                        return (
                                          <tr key={`${item.number}-${idx}`} className="border-b">
                                            <td className="px-3 py-1.5 text-center">
                                              {item.date.toLocaleDateString('en-GB')}
                                            </td>
                                            <td className="px-3 py-1.5 text-center text-sm font-mono">
                                              {item.number}
                                            </td>
                                            <td className="px-3 py-1.5 text-center">
                                              <span
                                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${getTypeColor(
                                                  item.type,
                                                )}`}
                                              >
                                                {item.type}
                                              </span>
                                            </td>
                                            <td className="px-3 py-1.5 text-center">
                                              {item.debit.toLocaleString('en-US', {
                                                minimumFractionDigits: 2,
                                                maximumFractionDigits: 2,
                                              })}
                                            </td>
                                            <td className="px-3 py-1.5 text-center">
                                              {item.credit.toLocaleString('en-US', {
                                                minimumFractionDigits: 2,
                                                maximumFractionDigits: 2,
                                              })}
                                            </td>
                                            <td className="px-3 py-1.5 text-center">
                                              <span
                                                className={`font-semibold ${isNeg ? 'text-green-600' : 'text-orange-600'
                                                  }`}
                                              >
                                                {item.remainingAmount.toLocaleString('en-US', {
                                                  minimumFractionDigits: 2,
                                                  maximumFractionDigits: 2,
                                                })}
                                              </span>
                                            </td>
                                            <td className="px-3 py-1.5 text-center text-xs text-slate-600">
                                              {item.matching || '-'}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
                    <td className="px-4 py-3 text-left text-base">
                      Total ({groupedByCustomer.length.toLocaleString('en-US')} customer
                      {groupedByCustomer.length === 1 ? '' : 's'})
                    </td>
                    <td className="px-4 py-3 text-center text-base">
                      {groupedByCustomer.reduce((sum, row) => sum + row.itemCount, 0)}
                    </td>
                    <td className="px-4 py-3 text-center text-base">
                      {groupedByCustomer
                        .reduce((sum, row) => sum + row.totalDebit, 0)
                        .toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                    </td>
                    <td className="px-4 py-3 text-center text-base">
                      {groupedByCustomer
                        .reduce((sum, row) => sum + row.totalCredit, 0)
                        .toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                    </td>
                    <td className="px-4 py-3 text-center text-base">
                      {(() => {
                        const totalRemaining = groupedByCustomer.reduce(
                          (sum, row) => sum + row.totalRemaining,
                          0,
                        );
                        const isNegative = totalRemaining < 0;
                        return (
                          <span
                            className={`font-semibold ${isNegative ? 'text-green-600' : 'text-orange-600'
                              }`}
                          >
                            {totalRemaining.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        );
                      })()}
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Invoice Number Popup */}
      {selectedInvoiceNumber && (
        <div
          className="fixed inset-0 bg-slate-900/20 backdrop-blur-[2px] flex items-center justify-center z-50"
          onClick={() => setSelectedInvoiceNumber(null)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl p-6 max-w-md w-full mx-4 border border-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold text-slate-900">Invoice Number</h3>
              <button
                onClick={() => setSelectedInvoiceNumber(null)}
                className="text-slate-500 hover:text-slate-700 text-2xl font-bold"
              >
                ×
              </button>
            </div>
            <div className="bg-slate-50 p-4 rounded-lg mb-4">
              <p className="text-lg font-mono break-all">{selectedInvoiceNumber}</p>
            </div>
            <button
              onClick={() => setSelectedInvoiceNumber(null)}
              className="w-full bg-slate-900 text-white px-4 py-2 rounded-lg hover:bg-slate-900 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

