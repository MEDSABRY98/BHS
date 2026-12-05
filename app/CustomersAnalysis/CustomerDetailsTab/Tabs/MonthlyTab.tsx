import React from 'react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { SharedTabProps } from '../Types';

export default function MonthlyTab(props: SharedTabProps) {
  const { monthlyDebt } = props;

  return (
    <div className="bg-white rounded-lg shadow overflow-hidden">
      <div className="overflow-x-auto">
        {monthlyDebt.length === 0 ? (
          <NoData />
        ) : (
        <table className="w-full" style={{ tableLayout: 'fixed', direction: 'ltr' }}>
          <thead className="bg-slate-100">
            <tr>
              <th className="px-4 py-3 text-center font-semibold bg-slate-200 border-b border-slate-300" style={{ width: '25%' }}>Month</th>
              <th className="px-4 py-3 text-center font-semibold bg-slate-200 border-b border-slate-300" style={{ width: '25%' }}>Net Sales</th>
              <th className="px-4 py-3 text-center font-semibold bg-slate-200 border-b border-slate-300" style={{ width: '25%' }}>Net Payment</th>
              <th className="px-4 py-3 text-center font-semibold bg-slate-200 border-b border-slate-300" style={{ width: '25%' }}>Discounts (BIL & JV)</th>
            </tr>
          </thead>
          <tbody>
            {monthlyDebt.map((row, index) => (
              <tr key={`${row.year}-${row.month}`} className="border-b hover:bg-slate-50">
                <td className="px-4 py-3 text-center text-lg font-medium">
                  {row.month} {row.year}
                </td>
                <td className="px-4 py-3 text-center text-lg text-[#B8860B]">
                  {row.debit.toLocaleString('en-US')}
                </td>
                <td className="px-4 py-3 text-center text-lg text-green-600">
                  {row.credit.toLocaleString('en-US')}
                </td>
                <td className="px-4 py-3 text-center text-lg text-yellow-600 font-bold">
                  {row.discounts.toLocaleString('en-US')}
                </td>
              </tr>
            ))}
            <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
              <td className="px-4 py-3 text-center text-lg">Total</td>
              <td className="px-4 py-3 text-center text-lg">
                {monthlyDebt.reduce((sum, r) => sum + r.debit, 0).toLocaleString('en-US')}
              </td>
              <td className="px-4 py-3 text-center text-lg">
                {monthlyDebt.reduce((sum, r) => sum + r.credit, 0).toLocaleString('en-US')}
              </td>
              <td className="px-4 py-3 text-center text-lg text-yellow-700">
                {monthlyDebt.reduce((sum, r) => sum + r.discounts, 0).toLocaleString('en-US')}
              </td>
            </tr>
          </tbody>
        </table>
        )}
      </div>
    </div>
  );
}
