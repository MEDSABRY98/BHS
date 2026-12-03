'use client';

import NoData from '@/app/Components/DataState/NoDataTab';

interface MonthlySalesTabProps {
  monthlySales: any[];
}

export default function MonthlySalesTab({ monthlySales }: MonthlySalesTabProps) {
  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
      <h2 className="text-xl font-black text-slate-900 tracking-tight mb-4">Sales by Month</h2>
      {monthlySales.length === 0 ? (
        <NoData />
      ) : (
      <div className="overflow-x-auto">
        <table className="w-full table-fixed">
          <thead className="bg-slate-900">
            <tr className="border-b border-slate-800">
              <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-40 uppercase tracking-wider">Month</th>
              <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-32 uppercase tracking-wider">Amount</th>
              <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-40 uppercase tracking-wider">Change</th>
              <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-28 uppercase tracking-wider">Quantity</th>
              <th className="text-center py-3 px-4 text-xs font-bold text-slate-100 w-32 uppercase tracking-wider">Transactions</th>
            </tr>
          </thead>
          <tbody>
            {monthlySales.map((item, index) => (
              <tr
                key={index}
                className={`border-b border-slate-100 hover:bg-slate-50 ${item.isZeroMonth ? 'bg-slate-50 opacity-60' : ''
                  }`}
              >
                <td className={`py-3 px-4 text-base font-medium text-center ${item.isZeroMonth ? 'text-slate-500 line-through' : 'text-slate-800'
                  }`}>
                  {item.month}
                </td>
                <td className={`py-3 px-4 text-base font-semibold text-center ${item.isZeroMonth ? 'text-slate-400 line-through' : 'text-slate-800'
                  }`}>
                  {item.amount.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                  })}
                </td>
                <td className="py-3 px-4 text-base font-semibold text-center">
                  {item.amountChange !== null ? (
                    <span className={item.amountChange >= 0 ? 'text-green-600' : 'text-red-600'}>
                      {item.amountChange >= 0 ? '+' : ''}
                      {item.amountChange.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      })}
                    </span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  )}
                </td>
                <td className={`py-3 px-4 text-base font-semibold text-center ${item.isZeroMonth ? 'text-slate-400 line-through' : 'text-slate-800'
                  }`}>
                  {item.qty.toLocaleString('en-US', {
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 0
                  })}
                </td>
                <td className={`py-3 px-4 text-base font-semibold text-center ${item.isZeroMonth ? 'text-slate-400 line-through' : 'text-slate-800'
                  }`}>
                  {item.count}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
