'use client';

// Customer sales by Class and by Tag: share chart + table; a row opens the customers inside that group.

import { Fragment, useMemo, useState } from 'react';
import { Award, ChevronDown, ChevronRight, FileSpreadsheet, Layers, Search, Tag, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useSalesModuleFilters } from '@/app/SalesAnalysis/Model/SalesFilters';
import { useSalesDataContext } from '@/app/SalesAnalysis/Context/SalesDataContext';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import { exportStyledExcelTable as exportSalesExcelTable } from '@/app/Components/Export/ExcelExport';
import { getCustomerGroupsData, type CustomerGroupBy, type CustomerGroupRow } from '@/app/SalesAnalysis/Service/sales_customer_groups_service';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import SalesTabLoader from '@/app/SalesAnalysis/Shared/TabLoader';

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });
const compact = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${Number((n / 1_000_000).toFixed(1))}M`;
  if (a >= 1_000) return `${Number((n / 1_000).toFixed(0))}K`;
  return String(Math.round(n));
};
const PALETTE = ['#D4AF37', '#0F172A', '#10B981', '#6366F1', '#0EA5E9', '#F59E0B', '#EF4444', '#8B5CF6', '#14B8A6', '#64748B'];
const TH = 'py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider text-center';

export default function CustomerGroupsTab({ userId }: { userId: string }) {
  const { commonFilters: filters } = useSalesModuleFilters();
  const { dataVersion } = useSalesDataContext();
  const [by, setBy] = useState<CustomerGroupBy>('class');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const { data, isInitialLoading, error, reload, loading } = useSalesTabFetch<CustomerGroupRow[]>({
    tabKey: 'customer-groups',
    userId,
    filters,
    dataVersion,
    extraKey: by,
    fetcher: () => getCustomerGroupsData(userId, filters, by),
    initialData: [] as CustomerGroupRow[],
  });

  const rows = data ?? [];
  const label = by === 'class' ? 'Class' : 'Tag';
  const total = useMemo(() => rows.reduce((s, r) => s + r.totalAmount, 0), [rows]);
  const totalCustomers = useMemo(() => rows.reduce((s, r) => s + r.customers, 0), [rows]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? rows.filter((r) => r.name.toLowerCase().includes(q) || r.customerList.some((c) => c.name.toLowerCase().includes(q))) : rows;
  }, [rows, search]);
  const chartData = useMemo(() => rows.slice(0, 12).map((r) => ({ name: r.name, value: Math.round(r.totalAmount), pct: total > 0 ? (r.totalAmount / total) * 100 : 0 })), [rows, total]);

  const exportExcel = async () => {
    const headers = [label, 'Customers', 'Amount', '% of Total', 'Avg per Customer', 'QTY', 'Invoices'];
    const out = rows.map((r) => [r.name, r.customers, r.totalAmount, total > 0 ? `${((r.totalAmount / total) * 100).toFixed(2)}%` : '0%', r.customers ? r.totalAmount / r.customers : 0, r.totalQty, r.transactions]);
    out.push(['TOTALS', totalCustomers, total, '100%', '', rows.reduce((s, r) => s + r.totalQty, 0), rows.reduce((s, r) => s + r.transactions, 0)]);
    const day = new Date().toISOString().split('T')[0];
    await exportSalesExcelTable(headers, out, `customers_by_${by}_${day}.xlsx`, { sheetName: `By ${label}`, numericColumns: ['Amount', 'Avg per Customer', 'QTY'] });
  };

  if (isInitialLoading) return <SalesTabLoader />;
  if (error) return <TabFetchError message={error} onRetry={() => void reload()} isRetrying={loading} className="min-h-[360px]" />;

  const top = rows[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">Customers by {label}</h1>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            {([['class', 'Class', Layers], ['tag', 'Tags', Tag]] as const).map(([id, text, Icon]) => (
              <button key={id} onClick={() => { setBy(id); setOpen(null); setSearch(''); }}
                className={`w-28 py-1.5 rounded-lg text-xs font-bold transition-all ${by === id ? 'bg-white text-green-700 shadow-sm border border-slate-100' : 'text-slate-500 hover:text-slate-700'}`}>
                <div className="flex items-center justify-center gap-1.5"><Icon className="w-3.5 h-3.5" /><span>{text}</span></div>
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 flex-1 max-w-xl">
          <div className="relative flex-1 group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-green-600 transition-colors" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search ${label.toLowerCase()} or customer...`}
              className="w-full pl-10 pr-4 py-2 bg-white focus:border-[#D4AF37] outline-none transition-all text-sm font-medium rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]" />
          </div>
          <button onClick={() => void exportExcel()} className="h-10 w-10 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group" title="Export to Excel">
            <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <NoData />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { l: 'Total Sales', v: money(total), s: `${rows.length} ${label.toLowerCase()}${rows.length === 1 ? '' : (by === 'class' ? 'es' : 's')}`, I: Layers },
              { l: 'Customers', v: whole(totalCustomers), s: 'in these groups', I: Users },
              { l: `Top ${label}`, v: top?.name || '-', s: top && total > 0 ? `${((top.totalAmount / total) * 100).toFixed(1)}% of sales · ${money(top.totalAmount)}` : '', I: Award },
            ].map((k) => (
              <div key={k.l} className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] p-5 flex items-center gap-4">
                <div className="w-11 h-11 rounded-xl bg-amber-50 text-[#B8860B] flex items-center justify-center shrink-0"><k.I className="w-5 h-5" /></div>
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest">{k.l}</p>
                  <p className="text-xl font-black text-slate-900 truncate" title={k.v}>{k.v}</p>
                  <p className="text-xs font-semibold text-slate-500 truncate">{k.s}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] p-5">
            <h2 className="text-base font-black text-slate-900">Sales by {label}</h2>
            <p className="text-xs font-semibold text-slate-400 mb-3">Amount and share of total{rows.length > 12 ? ' (top 12)' : ''}</p>
            <div style={{ height: Math.max(220, chartData.length * 40 + 30) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ left: 8, right: 130, top: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#F1F5F9" />
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 12, fontWeight: 700, fill: '#334155' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v: any, _n: any, p: any) => [`${money(Number(v))}  (${p.payload.pct.toFixed(1)}%)`, 'Sales']} cursor={{ fill: '#F8FAFC' }} />
                  <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={22}>
                    {chartData.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                    <LabelList dataKey="value" position="right" content={(p: any) => {
                      const d = chartData[p.index];
                      return <text x={Number(p.x) + Number(p.width) + 8} y={Number(p.y) + Number(p.height) / 2 + 4} fontSize={12} fontWeight={800} fill="#0F172A">{compact(d.value)}  ·  {d.pct.toFixed(1)}%</text>;
                    }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white overflow-hidden rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-900">
                  <tr className="border-b border-slate-800">
                    <th className={`${TH} w-12`} />
                    <th className={TH}>{label}</th>
                    <th className={TH}>Customers</th>
                    <th className={TH}>Amount</th>
                    <th className={TH}>% of Total</th>
                    <th className={TH}>Avg / Customer</th>
                    <th className={TH}>QTY</th>
                    <th className={TH}>Invoices</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.length === 0 && <tr><td colSpan={8} className="py-10 text-center text-sm font-bold text-slate-400">No match for your search</td></tr>}
                  {shown.map((r) => {
                    const isOpen = open === r.name;
                    const pctOfTotal = total > 0 ? (r.totalAmount / total) * 100 : 0;
                    return (
                      <Fragment key={r.name}>
                        <tr className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer text-center" onClick={() => setOpen(isOpen ? null : r.name)}>
                          <td className="py-3 px-4 text-slate-400">{isOpen ? <ChevronDown className="w-4 h-4 mx-auto" /> : <ChevronRight className="w-4 h-4 mx-auto" />}</td>
                          <td className="py-3 px-4 text-sm font-bold text-slate-800">{r.name}</td>
                          <td className="py-3 px-4 text-sm font-semibold text-slate-800">{whole(r.customers)}</td>
                          <td className="py-3 px-4 text-sm font-bold text-slate-800">{money(r.totalAmount)}</td>
                          <td className="py-3 px-4 text-sm font-bold text-emerald-600 bg-amber-50/30">{pctOfTotal.toFixed(2)}%</td>
                          <td className="py-3 px-4 text-sm font-semibold text-slate-800">{money(r.customers ? r.totalAmount / r.customers : 0)}</td>
                          <td className="py-3 px-4 text-sm font-semibold text-slate-800">{whole(r.totalQty)}</td>
                          <td className="py-3 px-4 text-sm font-semibold text-slate-800">{whole(r.transactions)}</td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={8} className="p-4">
                              <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                                <table className="w-full text-sm">
                                  <thead className="bg-slate-100 sticky top-0">
                                    <tr className="text-[11px] uppercase tracking-wider text-slate-500">
                                      <th className="py-2 px-3 text-center w-12">#</th><th className="py-2 px-3 text-center">Customer</th><th className="py-2 px-3 text-center">Amount</th><th className="py-2 px-3 text-center">% of {label}</th><th className="py-2 px-3 text-center">QTY</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {r.customerList.map((c, i) => (
                                      <tr key={c.name} className="border-t border-slate-100 text-center">
                                        <td className="py-2 px-3 text-slate-400 font-bold">{i + 1}</td>
                                        <td className="py-2 px-3 font-semibold text-slate-800" dir="auto">{c.name}</td>
                                        <td className="py-2 px-3 font-bold text-slate-900">{money(c.amount)}</td>
                                        <td className="py-2 px-3 font-bold text-emerald-600">{r.totalAmount ? ((c.amount / r.totalAmount) * 100).toFixed(1) : '0.0'}%</td>
                                        <td className="py-2 px-3 font-semibold text-slate-700">{whole(c.qty)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  <tr className="bg-slate-900 text-white text-center">
                    <td className="py-3 px-4" /><td className="py-3 px-4 text-sm font-black">TOTAL</td>
                    <td className="py-3 px-4 text-sm font-bold">{whole(totalCustomers)}</td>
                    <td className="py-3 px-4 text-sm font-bold">{money(total)}</td>
                    <td className="py-3 px-4 text-sm font-bold">100%</td><td className="py-3 px-4" />
                    <td className="py-3 px-4 text-sm font-bold">{whole(rows.reduce((s, r) => s + r.totalQty, 0))}</td>
                    <td className="py-3 px-4 text-sm font-bold">{whole(rows.reduce((s, r) => s + r.transactions, 0))}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
