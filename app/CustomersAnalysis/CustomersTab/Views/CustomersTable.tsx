import React, { Fragment } from 'react';
import { flexRender, Row, Table } from '@tanstack/react-table';
import { Copy, Tag } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { CustomerAnalysis } from '@/types';
import { copyToClipboard, calculateDebtRating } from '../CstomersUtils';

// The one table behind the Default, No Tags and Tags Only views (same look as Customer Terms).

export interface CustomersTableGroup {
  /** tag name; '' = no grouping */
  tag: string;
  rows: Row<CustomerAnalysis>[];
}

interface Props {
  table: Table<CustomerAnalysis>;
  groups: CustomersTableGroup[];
  /** customers counted in the total row */
  totals: CustomerAnalysis[];
  showTerm?: boolean;
  selectedCustomersForDownload: Set<string>;
  toggleCustomerSelection: (name: string) => void;
  setSelectedCustomer: (name: string) => void;
  setSelectedCustomerForMonths: (name: string) => void;
  setSelectedRatingCustomer: (customer: CustomerAnalysis) => void;
  setRatingBreakdown: (breakdown: any) => void;
}

const TH = 'py-4 px-4 text-xs font-black uppercase tracking-wider';

const citiesOf = (c: CustomerAnalysis) => {
  const val: any = c.cities;
  if (val instanceof Set && val.size > 0) return Array.from(val).join(', ');
  if (Array.isArray(val) && val.length > 0) return val.join(', ');
  return '-';
};
const debtOf = (list: CustomerAnalysis[]) => list.reduce((sum, c) => sum + c.netDebt, 0);
const debtColor = (n: number) => (n > 0 ? 'text-red-600' : n < 0 ? 'text-green-600' : 'text-gray-600');
const avgPay = (list: CustomerAnalysis[]) => {
  const c = list.filter((d) => d.avgPaymentInterval);
  if (!c.length) return '-';
  return `${(c.reduce((sum, d) => sum + (d.avgPaymentInterval || 0), 0) / c.length).toFixed(1)} days`;
};

export default function CustomersTable({
  table,
  groups,
  totals,
  showTerm,
  selectedCustomersForDownload,
  toggleCustomerSelection,
  setSelectedCustomer,
  setSelectedCustomerForMonths,
  setSelectedRatingCustomer,
  setRatingBreakdown,
}: Props) {
  if (!groups.some((g) => g.rows.length > 0)) return <NoData />;

  const headers = table.getHeaderGroups()[0]?.headers.filter((h) => h.column.id !== 'select') ?? [];
  const columnCount = headers.length + 1 + (showTerm ? 1 : 0);
  const total = debtOf(totals);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mb-6 overflow-x-auto">
      <table className="w-full text-center" style={{ minWidth: 900 }}>
        <thead>
          <tr>
            <th className={`${TH} w-12`}>#</th>
            {headers.map((header) => (
              <Fragment key={header.id}>
                <th className={`${TH} cursor-pointer`} onClick={header.column.getToggleSortingHandler()}>
                  <div className="flex items-center justify-center gap-2">
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    <span>{{ asc: '↑', desc: '↓' }[header.column.getIsSorted() as string] ?? <span className="opacity-50">↕</span>}</span>
                  </div>
                </th>
                {showTerm && header.column.id === 'customerName' && <th className={TH}>Payment Term</th>}
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <Fragment key={group.tag || 'all'}>
              {group.tag && (
                <tr className="bg-slate-100">
                  <td colSpan={columnCount} className="py-3 px-4 text-left">
                    <span className="inline-flex items-center gap-2 font-black text-[#182E56]">
                      <Tag className="w-4 h-4 text-[#C4A052]" />
                      {group.tag}
                      <span className="text-xs font-bold text-slate-500">{group.rows.length} Customers</span>
                    </span>
                  </td>
                </tr>
              )}
              {group.rows.map((row, index) => {
                const customer = row.original;
                const rating = calculateDebtRating(customer);
                return (
                  <tr key={`${group.tag}-${row.id}`} className="group">
                    <td className="py-3 px-4 text-xs text-gray-400">{index + 1}</td>
                    {headers.map((header) => {
                      switch (header.column.id) {
                        case 'customerName':
                          return (
                            <Fragment key={header.id}>
                              <td className="py-3 px-4 text-left">
                                <div className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={selectedCustomersForDownload.has(customer.customerName)}
                                    onChange={() => toggleCustomerSelection(customer.customerName)}
                                    className="w-4 h-4 rounded cursor-pointer shrink-0"
                                  />
                                  <button onClick={() => setSelectedCustomer(customer.customerName)} className="font-semibold text-slate-900 text-left hover:underline">
                                    {customer.customerName}
                                  </button>
                                  <button onClick={() => void copyToClipboard(customer.customerName)} className="ml-auto p-1 rounded text-slate-300 hover:text-slate-700 hover:bg-slate-100 shrink-0" title="Copy customer name" aria-label="Copy customer name">
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                              {showTerm && <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{(customer as any).paymentTerm ?? '—'} days</td>}
                            </Fragment>
                          );
                        case 'city':
                          return <td key={header.id} className="py-3 px-4 text-slate-600">{citiesOf(customer)}</td>;
                        case 'netDebt':
                          return (
                            <td key={header.id} className="py-3 px-4">
                              <button onClick={() => setSelectedCustomerForMonths(customer.customerName)} className={`hover:underline ${debtColor(customer.netDebt)}`} title="Click to view monthly debt breakdown">
                                {customer.netDebt.toLocaleString('en-US')}
                              </button>
                            </td>
                          );
                        case 'payFreq':
                          return <td key={header.id} className="py-3 px-4 text-slate-600 whitespace-nowrap">{customer.avgPaymentInterval ? `${customer.avgPaymentInterval.toFixed(1)} days` : '-'}</td>;
                        default:
                          return (
                            <td key={header.id} className="py-3 px-4">
                              <button
                                onClick={() => {
                                  setSelectedRatingCustomer(customer);
                                  setRatingBreakdown(calculateDebtRating(customer, true));
                                }}
                                className={`px-3 py-1 rounded-full text-xs border cursor-pointer ${rating === 'Good' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : rating === 'Medium' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-red-50 text-red-700 border-red-200'}`}
                                title="اضغط لعرض تفاصيل التقييم"
                              >
                                {rating}
                              </button>
                            </td>
                          );
                      }
                    })}
                  </tr>
                );
              })}
              {group.tag && (
                <tr className="bg-[#F6F0E0] font-black">
                  <td />
                  {headers.map((header) => (
                    <Fragment key={header.id}>
                      <td className={`py-3 px-4 ${header.column.id === 'netDebt' ? debtColor(debtOf(group.rows.map((r) => r.original))) : ''}`}>
                        {header.column.id === 'customerName' && `Total for ${group.tag}`}
                        {header.column.id === 'netDebt' && debtOf(group.rows.map((r) => r.original)).toLocaleString('en-US')}
                        {header.column.id === 'payFreq' && avgPay(group.rows.map((r) => r.original))}
                      </td>
                      {showTerm && header.column.id === 'customerName' && <td />}
                    </Fragment>
                  ))}
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            {headers.map((header) => (
              <Fragment key={header.id}>
                <td className={`py-3 px-4 ${header.column.id === 'netDebt' ? debtColor(total) : 'text-[#182E56]'}`}>
                  {header.column.id === 'customerName' && `${totals.length} Customers`}
                  {header.column.id === 'netDebt' && total.toLocaleString('en-US')}
                  {header.column.id === 'payFreq' && avgPay(totals)}
                </td>
                {showTerm && header.column.id === 'customerName' && <td />}
              </Fragment>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
