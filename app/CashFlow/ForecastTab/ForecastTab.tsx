'use client';

// Cash Flow — Forecast In & Out: per month (oldest → newest) how much is expected from customers and how much is due to suppliers.
import { useEffect, useMemo, useState } from 'react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { useCashFlow } from '../Context/CashFlowContext';
import { collectionsByMonth, paymentsByMonth, type OpenCollection } from '../Utils/MonthlyProjection';
import { discountByDueMonth } from '../Utils/CollectionDiscounts';
import { getCashFlowExpenses } from '../Service/CashFlowExpensesService';
import { ExportExcelButton } from '../Export/ExportExcel';
import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';
import { loadMonthDiscounts, type MonthDiscount } from '@/app/CustomersDiscounts/Values/DiscountValuesMonthly';

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;

function monthLabel(key: string) {
  const [y, m] = key.split('-');
  return new Date(Number(y), Number(m) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
}

export default function ForecastTab({ active, reloadKey }: { active: boolean; reloadKey: number }) {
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

  // To Collect as it is, or without the 5% VAT (the amounts include VAT: ÷ 1.05)
  const [exVat, setExVat] = useState(false);
  const collectLabel = 'To Collect (Customers)';
  const payLabel = 'To Pay (Suppliers)';

  // the open amounts behind "To Collect" (the discount follows them)
  const { rows, open } = useMemo(() => {
    const cf = { tags: selectedTags, classes: selectedClasses, cities: selectedCities, from: sourceFrom, to: sourceTo };
    const open: OpenCollection[] = [];
    const inC = collectionsByMonth(collections.data, cf, (o) => open.push(o));
    const outP = paymentsByMonth(payments.suppliers, payments.transactions, sourceFrom, sourceTo);
    const keys = Array.from(new Set([...Object.keys(inC), ...Object.keys(outP), ...Object.keys(other)])).sort();
    const rows = keys
      .map((k) => {
        const collect = round2((inC[k] || 0) / (exVat ? 1.05 : 1));
        const pay = round2(outP[k] || 0);
        const exp = round2(other[k] || 0);
        return { key: k, label: monthLabel(k), collect, pay, exp, net: round2(collect - pay - exp) };
      })
      .filter((r) => r.collect > 0.01 || r.pay > 0.01 || r.exp > 0.01);
    return { rows, open };
  }, [collections.data, payments.suppliers, payments.transactions, selectedTags, selectedClasses, selectedCities, sourceFrom, sourceTo, other, exVat]);

  // Customers discounts (Customers Discounts → Values, "Discount Value") on the open invoices, in the month they are collected.
  // null = not loaded / no access: the columns stay hidden.
  const [monthDiscounts, setMonthDiscounts] = useState<MonthDiscount[] | null>(null);
  const salesMonthsText = Array.from(new Set(open.map((o) => o.invoiceMonth))).sort().join(',');
  useEffect(() => {
    if (!active || !salesMonthsText) return;
    let cancelled = false;
    loadMonthDiscounts(salesMonthsText.split(','))
      .then((d) => !cancelled && setMonthDiscounts(d))
      .catch(() => !cancelled && setMonthDiscounts(null));
    return () => {
      cancelled = true;
    };
  }, [active, reloadKey, salesMonthsText]);
  const disc = useMemo(() => (monthDiscounts ? discountByDueMonth(collections.data, open, monthDiscounts) : null), [collections.data, open, monthDiscounts]);
  const discOf = (k: string) => round2(disc?.[k] || 0);

  const totals = useMemo(
    () => rows.reduce((a, r) => ({ collect: a.collect + r.collect, pay: a.pay + r.pay, exp: a.exp + r.exp, net: a.net + r.net }), { collect: 0, pay: 0, exp: 0, net: 0 }),
    [rows],
  );
  const discTotal = round2(rows.reduce((a, r) => a + discOf(r.key), 0));
  // Net Collection = to collect − discounts;  Net = net collection − to pay − other expenses
  const netOf = (r: { key: string; net: number }) => round2(r.net - discOf(r.key));
  const netTotal = round2(totals.net - discTotal);

  const exportExcel = async () => {
    if (rows.length === 0) return;
    const data: Record<string, string | number>[] = rows.map((r) => ({ Month: r.label, [collectLabel]: r.collect, ...(disc ? { 'Customers Discounts': discOf(r.key), 'Net Collection': round2(r.collect - discOf(r.key)) } : {}), [payLabel]: r.pay, 'Other Expenses': r.exp, Net: netOf(r) }));
    data.push({ Month: 'Total', [collectLabel]: round2(totals.collect), ...(disc ? { 'Customers Discounts': discTotal, 'Net Collection': round2(totals.collect - discTotal) } : {}), [payLabel]: round2(totals.pay), 'Other Expenses': round2(totals.exp), Net: netTotal });
    await exportStyledExcel(data, `Cash_Flow_Forecast_${new Date().toISOString().split('T')[0]}`, {
      sheetName: 'Forecast In & Out',
      columnWidth: 22,
      numericColumns: [collectLabel, ...(disc ? ['Customers Discounts', 'Net Collection'] : []), payLabel, 'Other Expenses', 'Net'],
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center gap-3 flex-wrap">
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Forecast In &amp; Out</h2>
        <ExportExcelButton onExport={exportExcel} disabled={rows.length === 0} title="Export Forecast In & Out to Excel" />
        <div className="inline-flex gap-1 p-1 rounded-xl bg-slate-100">
          {([[false, 'Incl. VAT'], [true, 'Excl. 5% VAT']] as const).map(([v, label]) => (
            <button key={label} type="button" onClick={() => setExVat(v)} className={`h-8 px-2 rounded-lg w-32 text-xs font-black whitespace-nowrap transition-all ${exVat === v ? 'bg-black text-[#C4A052] shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
              {label}
            </button>
          ))}
        </div>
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
                  <th className="px-6 py-4 font-bold text-center">{collectLabel}</th>
                  {disc && <th className="px-6 py-4 font-bold text-center">Customers Discounts</th>}
                  {disc && <th className="px-6 py-4 font-bold text-center">Net Collection</th>}
                  <th className="px-6 py-4 font-bold text-center">{payLabel}</th>
                  <th className="px-6 py-4 font-bold text-center">Other Expenses</th>
                  <th className="px-6 py-4 font-bold text-center">Net</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.key} className={`${i % 2 ? 'bg-slate-50/70' : 'bg-white'} hover:bg-indigo-50/50 transition-colors border-b border-slate-100`}>
                    <td className="px-6 py-4 text-center font-bold text-slate-800 whitespace-nowrap">{r.label}</td>
                    <td className="px-6 py-4 text-center tabular-nums font-semibold text-emerald-700">{money(r.collect)}</td>
                    {disc && <td className="px-6 py-4 text-center tabular-nums font-semibold text-rose-700">{money(discOf(r.key))}</td>}
                    {disc && <td className="px-6 py-4 text-center tabular-nums font-bold text-emerald-700">{money(round2(r.collect - discOf(r.key)))}</td>}
                    <td className="px-6 py-4 text-center tabular-nums font-semibold text-amber-700">{money(r.pay)}</td>
                    <td className="px-6 py-4 text-center tabular-nums font-semibold text-amber-700">{money(r.exp)}</td>
                    <td className="px-6 py-4 text-center">
                      <span className={`inline-block min-w-[130px] px-3 py-1 rounded-full tabular-nums font-bold ${netOf(r) < 0 ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{money(netOf(r))}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-900">
                  <td className="px-6 py-4 text-center">Total</td>
                  <td className="px-6 py-4 text-center tabular-nums">{money(totals.collect)}</td>
                  {disc && <td className="px-6 py-4 text-center tabular-nums">{money(discTotal)}</td>}
                  {disc && <td className="px-6 py-4 text-center tabular-nums">{money(totals.collect - discTotal)}</td>}
                  <td className="px-6 py-4 text-center tabular-nums">{money(totals.pay)}</td>
                  <td className="px-6 py-4 text-center tabular-nums">{money(totals.exp)}</td>
                  <td className="px-6 py-4 text-center">
                    <span className={`inline-block min-w-[130px] px-3 py-1 rounded-full tabular-nums ${netTotal < 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>{money(netTotal)}</span>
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
