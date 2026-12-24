'use client';

// Cash Flow — Actual In & Out: per month (oldest → newest) how much was actually collected and paid.
import { useEffect, useMemo, useState } from 'react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';
import { useCashFlow } from '../Context/CashFlowContext';
import { actualCash } from '../Utils/ActualCash';
import { getCashFlowExpenses } from '../Service/CashFlowExpensesService';
import { getSupplierPaymentsCash, type SupplierPaymentCash } from '../Service/CashFlowSupplierPaymentsService';
import { ExportExcelButton } from '../Export/ExportExcel';

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;

function monthLabel(key: string) {
  const [y, m] = key.split('-');
  return new Date(Number(y), Number(m) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
}

export default function ActualTab({ active, reloadKey }: { active: boolean; reloadKey: number }) {
  const { collections, selectedTags, selectedClasses, selectedCities, sourceFrom, sourceTo } = useCashFlow();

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

  // Paid to suppliers = the saved Supplier Payment forms; re-read whenever this tab is opened.
  const [supplierPayments, setSupplierPayments] = useState<SupplierPaymentCash[]>([]);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    getSupplierPaymentsCash()
      .then((d) => {
        if (!cancelled) setSupplierPayments(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [active, reloadKey]);

  const actual = useMemo(
    () => actualCash(collections.data, supplierPayments, { tags: selectedTags, classes: selectedClasses, cities: selectedCities, from: sourceFrom, to: sourceTo }),
    [collections.data, supplierPayments, selectedTags, selectedClasses, selectedCities, sourceFrom, sourceTo],
  );

  const rows = useMemo(() => {
    // expenses of the months that have not started yet are not paid: they stay out
    const now = new Date();
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const expenseMonths = Object.keys(other).filter((k) => k <= thisMonth && (!sourceFrom || k >= sourceFrom.slice(0, 7)) && (!sourceTo || k <= sourceTo.slice(0, 7)));
    return Array.from(new Set([...Object.keys(actual.collected), ...Object.keys(actual.paid), ...expenseMonths]))
      .sort()
      .map((k) => {
        const collected = round2(actual.collected[k] || 0);
        const paid = round2(actual.paid[k] || 0);
        const exp = expenseMonths.includes(k) ? round2(other[k] || 0) : 0;
        return { key: k, label: monthLabel(k), collected, paid, exp, net: round2(collected - paid - exp) };
      })
      .filter((r) => Math.abs(r.collected) > 0.01 || Math.abs(r.paid) > 0.01 || r.exp > 0.01);
  }, [actual, other, sourceFrom, sourceTo]);

  const totals = rows.reduce((a, r) => ({ collected: a.collected + r.collected, paid: a.paid + r.paid, exp: a.exp + r.exp, net: a.net + r.net }), { collected: 0, paid: 0, exp: 0, net: 0 });

  const exportExcel = async () => {
    if (rows.length === 0) return;
    const data: Record<string, string | number>[] = rows.map((r) => ({ Month: r.label, Collected: r.collected, Paid: r.paid, 'Other Expenses': r.exp, Net: r.net }));
    data.push({ Month: 'Total', Collected: round2(totals.collected), Paid: round2(totals.paid), 'Other Expenses': round2(totals.exp), Net: round2(totals.net) });
    await exportStyledExcel(data, `Cash_Flow_Actual_${new Date().toISOString().split('T')[0]}`, {
      sheetName: 'Actual In & Out',
      columnWidth: 22,
      numericColumns: ['Collected', 'Paid', 'Other Expenses', 'Net'],
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center gap-3 flex-wrap">
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Actual In &amp; Out</h2>
        <ExportExcelButton onExport={exportExcel} disabled={rows.length === 0} title="Export Actual In & Out to Excel" />
      </div>

      {rows.length === 0 ? (
        <NoData title="NO DATA FOUND" message="No collections or payments for the current filters." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)]">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-center border-collapse">
              <thead>
                <tr className="bg-slate-900 text-white text-xs uppercase tracking-wider">
                  <th className="px-6 py-4 font-bold text-center">Month</th>
                  <th className="px-6 py-4 font-bold text-center">Collected (Customers)</th>
                  <th className="px-6 py-4 font-bold text-center">Paid (Suppliers)</th>
                  <th className="px-6 py-4 font-bold text-center">Other Expenses</th>
                  <th className="px-6 py-4 font-bold text-center">Net</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.key} className={`${i % 2 ? 'bg-slate-50/70' : 'bg-white'} hover:bg-indigo-50/50 transition-colors border-b border-slate-100`}>
                    <td className="px-6 py-4 text-center font-bold text-slate-800 whitespace-nowrap">{r.label}</td>
                    <td className="px-6 py-4 text-center tabular-nums font-semibold text-emerald-700">{money(r.collected)}</td>
                    <td className="px-6 py-4 text-center tabular-nums font-semibold text-amber-700">{money(r.paid)}</td>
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
                  <td className="px-6 py-4 text-center tabular-nums">{money(totals.collected)}</td>
                  <td className="px-6 py-4 text-center tabular-nums">{money(totals.paid)}</td>
                  <td className="px-6 py-4 text-center tabular-nums">{money(totals.exp)}</td>
                  <td className="px-6 py-4 text-center">
                    <span className={`inline-block min-w-[130px] px-3 py-1 rounded-full tabular-nums ${totals.net < 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>{money(round2(totals.net))}</span>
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
