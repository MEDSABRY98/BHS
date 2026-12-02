'use client';

// Cash Flow — Summary: per month (oldest → newest) how much is expected from customers and how much is due to suppliers.
import React, { useEffect, useMemo, useState } from 'react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { useCashFlow } from '../Context/CashFlowContext';
import { collectionsByMonth, paymentsByMonth } from '../Utils/MonthlyProjection';
import { getCashFlowExpenses } from '../Service/CashFlowExpensesService';
import { ExportExcelButton } from '../Export/ExportExcel';
import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;

function monthLabel(key: string) {
  const [y, m] = key.split('-');
  return new Date(Number(y), Number(m) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
}

export default function SummaryTab({ active, reloadKey }: { active: boolean; reloadKey: number }) {
  const { collections, payments, selectedTags, selectedClasses, selectedCities, sourceFrom, sourceTo } = useCashFlow();

  // Other Expenses per month ('YYYY-MM' → amount); re-read whenever this tab is opened. Without access to that tab it stays empty.
  const [other, setOther] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    getCashFlowExpenses()
      .then((d) => {
        if (cancelled) return;
        const m: Record<string, number> = {};
        d.months.forEach((x) => {
          m[x.month] = x.items.reduce((a, i) => a + i.amount, 0);
        });
        setOther(m);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [active, reloadKey]);

  const rows = useMemo(() => {
    const inC = collectionsByMonth(collections.data, { tags: selectedTags, classes: selectedClasses, cities: selectedCities, from: sourceFrom, to: sourceTo });
    const outP = paymentsByMonth(payments.suppliers, payments.transactions, sourceFrom, sourceTo);
    const keys = Array.from(new Set([...Object.keys(inC), ...Object.keys(outP), ...Object.keys(other)])).sort();
    return keys
      .map((k) => {
        const collect = round2(inC[k] || 0);
        const pay = round2(outP[k] || 0);
        const exp = round2(other[k] || 0);
        return { key: k, label: monthLabel(k), collect, pay, exp, net: round2(collect - pay - exp) };
      })
      .filter((r) => r.collect > 0.01 || r.pay > 0.01 || r.exp > 0.01);
  }, [collections.data, payments.suppliers, payments.transactions, selectedTags, selectedClasses, selectedCities, sourceFrom, sourceTo, other]);

  const totals = useMemo(
    () => rows.reduce((a, r) => ({ collect: a.collect + r.collect, pay: a.pay + r.pay, exp: a.exp + r.exp, net: a.net + r.net }), { collect: 0, pay: 0, exp: 0, net: 0 }),
    [rows],
  );

  const exportExcel = async () => {
    if (rows.length === 0) return;
    const data = rows.map((r) => ({ Month: r.label, 'To Collect (Customers)': r.collect, 'To Pay (Suppliers)': r.pay, 'Other Expenses': r.exp, Net: r.net }));
    data.push({ Month: 'Total', 'To Collect (Customers)': round2(totals.collect), 'To Pay (Suppliers)': round2(totals.pay), 'Other Expenses': round2(totals.exp), Net: round2(totals.net) });
    await exportStyledExcel(data, `Cash_Flow_Summary_${new Date().toISOString().split('T')[0]}`, {
      sheetName: 'Monthly Summary',
      columnWidth: 22,
      numericColumns: ['To Collect (Customers)', 'To Pay (Suppliers)', 'Other Expenses', 'Net'],
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center gap-3 flex-wrap">
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Monthly Summary</h2>
        <ExportExcelButton onExport={exportExcel} disabled={rows.length === 0} title="Export Monthly Summary to Excel" />
      </div>

      {rows.length === 0 ? (
        <NoData title="NO DATA FOUND" message="No expected collections or payments for the current filters." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)]">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-center border-collapse">
              <thead>
                <tr className="bg-slate-900 text-white text-xs uppercase tracking-wider">
                  <th className="px-6 py-4 font-bold text-center">Month</th>
                  <th className="px-6 py-4 font-bold text-center">To Collect (Customers)</th>
                  <th className="px-6 py-4 font-bold text-center">To Pay (Suppliers)</th>
                  <th className="px-6 py-4 font-bold text-center">Other Expenses</th>
                  <th className="px-6 py-4 font-bold text-center">Net</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.key} className={`${i % 2 ? 'bg-slate-50/70' : 'bg-white'} hover:bg-indigo-50/50 transition-colors border-b border-slate-100`}>
                    <td className="px-6 py-4 text-center font-bold text-slate-800 whitespace-nowrap">{r.label}</td>
                    <td className="px-6 py-4 text-center tabular-nums font-semibold text-emerald-700">{money(r.collect)}</td>
                    <td className="px-6 py-4 text-center tabular-nums font-semibold text-amber-700">{money(r.pay)}</td>
                    <td className="px-6 py-4 text-center tabular-nums font-semibold text-amber-700">{money(r.exp)}</td>
                    <td className="px-6 py-4 text-center">
                      <span className={`inline-block min-w-[130px] px-3 py-1 rounded-full tabular-nums font-bold ${r.net < 0 ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{money(r.net)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-900">
                  <td className="px-6 py-4 text-center">Total</td>
                  <td className="px-6 py-4 text-center tabular-nums">{money(totals.collect)}</td>
                  <td className="px-6 py-4 text-center tabular-nums">{money(totals.pay)}</td>
                  <td className="px-6 py-4 text-center tabular-nums">{money(totals.exp)}</td>
                  <td className="px-6 py-4 text-center">
                    <span className={`inline-block min-w-[130px] px-3 py-1 rounded-full tabular-nums ${totals.net < 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>{money(totals.net)}</span>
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
