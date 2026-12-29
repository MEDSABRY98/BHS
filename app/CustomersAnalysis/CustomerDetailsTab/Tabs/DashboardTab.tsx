import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, PieChart, Pie, Cell, LabelList, Legend } from 'recharts';
import NoData from '@/app/Components/DataState/NoDataTab';
import { SharedTabProps } from '../Types';
import { isPaymentTxn, getPaymentAmount } from '../Utils';

const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

type YearPoint = { monthLabel: string; current: number; previous: number };

const emptyYear = (): YearPoint[] => MONTH_NAMES.map((monthLabel) => ({ monthLabel, current: 0, previous: 0 }));

// Short label above each bar; the tooltip shows the full figure
const shortAmount = (value: any) => {
  const n = Number(value);
  if (!n) return '';
  return Math.abs(n) >= 1000 ? `${(n / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}k` : n.toLocaleString('en-US', { maximumFractionDigits: 0 });
};

function YearCompareChart({ title, data, currentYear, color }: { title: string; data: YearPoint[]; currentYear: number; color: string }) {
  return (
    <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 mt-6">
      <h3 className="text-lg font-bold text-gray-800 mb-4">{title}</h3>
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 24, right: 10, left: 10, bottom: 5 }} barCategoryGap="16%" barGap={3}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" opacity={0.5} />
            <XAxis dataKey="monthLabel" tick={{ fontSize: 14, fill: '#374151', fontWeight: 700 }} axisLine={false} tickLine={false} interval={0} />
            <YAxis tick={{ fontSize: 12, fill: '#6B7280' }} tickFormatter={(value) => `${value / 1000}k`} axisLine={false} tickLine={false} />
            <RechartsTooltip
              formatter={(value: number) => value.toLocaleString('en-US')}
              contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)', padding: '12px', backgroundColor: 'white' }}
              cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }}
            />
            <Legend />
            <Bar dataKey="previous" name={String(currentYear - 1)} fill="#CBD5E1" radius={[6, 6, 0, 0]} maxBarSize={34}>
              <LabelList dataKey="previous" position="top" formatter={shortAmount} style={{ fontSize: '11px', fill: '#64748B', fontWeight: 700 }} />
            </Bar>
            <Bar dataKey="current" name={String(currentYear)} fill={color} radius={[6, 6, 0, 0]} maxBarSize={34}>
              <LabelList dataKey="current" position="top" formatter={shortAmount} style={{ fontSize: '11px', fill: '#1F2937', fontWeight: 700 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default function DashboardTab(props: SharedTabProps) {
  const {
    filteredInvoices,
    totalNetDebt,
    dashboardMetrics,
    agingData,
    monthlyDebt
  } = props;

  const currentYear = new Date().getFullYear();

  // January to December, current year beside the previous one
  const paymentsByYear = emptyYear();
  filteredInvoices.forEach((inv) => {
    if (!isPaymentTxn(inv)) return;
    const date = inv.parsedDate || (inv.date ? new Date(inv.date) : null);
    if (!date || isNaN(date.getTime())) return;
    const year = date.getFullYear();
    if (year !== currentYear && year !== currentYear - 1) return;
    paymentsByYear[date.getMonth()][year === currentYear ? 'current' : 'previous'] += getPaymentAmount(inv);
  });

  const salesByYear = emptyYear();
  monthlyDebt.forEach((row) => {
    const year = Number(row.year);
    const month = new Date(`${row.month} 1, ${row.year}`).getMonth();
    if (isNaN(month) || (year !== currentYear && year !== currentYear - 1)) return;
    salesByYear[month][year === currentYear ? 'current' : 'previous'] += row.debit;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {filteredInvoices.length === 0 ? (
        <NoData />
      ) : (
        <>
          {/* Section 0: Last Invoices */}
          <div>
            <h3 className="text-lg font-bold text-gray-700 mb-3 border-b pb-2">Last Invoices</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Last Sale Invoice */}
              {(() => {
                const sales = filteredInvoices.filter(inv => {
                  const upper = (inv.number || '').toString().toUpperCase();
                  return upper.startsWith('SAL') || upper.startsWith('INV');
                });
                const latestSale = sales.length > 0 ? [...sales].sort((a, b) => {
                  const dateA = a.parsedDate || (a.date ? new Date(a.date) : new Date(0));
                  const dateB = b.parsedDate || (b.date ? new Date(b.date) : new Date(0));
                  return dateB.getTime() - dateA.getTime();
                })[0] : null;

                const latestDate = latestSale?.parsedDate;
                const sameDaySales = latestDate ? sales.filter(inv => {
                  const d = inv.parsedDate || (inv.date ? new Date(inv.date) : null);
                  return d?.getTime() === latestDate.getTime();
                }) : [];
                const totalAmount = sameDaySales.reduce((sum, inv) => sum + inv.debit, 0);

                return (
                  <div className="bg-gradient-to-br from-blue-50 to-blue-100 p-5 rounded-xl shadow-sm border border-blue-200 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-3 opacity-20">
                      <span className="text-5xl">🛒</span>
                    </div>
                    <h4 className="text-blue-700 text-xs font-bold uppercase tracking-wider mb-2">Last Sale</h4>
                    {latestSale ? (
                      <>
                        <p className="text-sm font-semibold text-blue-900 mb-1">
                          {sameDaySales.length > 1 ? `${sameDaySales.length} Invoices` : latestSale.number}
                        </p>
                        <p className="text-2xl font-bold text-blue-700 mb-1">{totalAmount.toLocaleString('en-US')}</p>
                        <p className="text-xs text-blue-600">
                          {latestDate?.toLocaleDateString('en-GB') || latestSale.date}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-blue-600 italic">No invoices</p>
                    )}
                  </div>
                );
              })()}

              {/* Last Return Invoice */}
              {(() => {
                const returns = filteredInvoices.filter(inv => {
                  const upper = (inv.number || '').toString().toUpperCase();
                  return upper.startsWith('RSAL') || upper.startsWith('RINV');
                });
                const latestReturn = returns.length > 0 ? [...returns].sort((a, b) => {
                  const dateA = a.parsedDate || (a.date ? new Date(a.date) : new Date(0));
                  const dateB = b.parsedDate || (b.date ? new Date(b.date) : new Date(0));
                  return dateB.getTime() - dateA.getTime();
                })[0] : null;

                const latestDate = latestReturn?.parsedDate;
                const sameDayReturns = latestDate ? returns.filter(inv => {
                  const d = inv.parsedDate || (inv.date ? new Date(inv.date) : null);
                  return d?.getTime() === latestDate.getTime();
                }) : [];
                const totalAmount = sameDayReturns.reduce((sum, inv) => sum + inv.credit, 0);

                return (
                  <div className="bg-gradient-to-br from-orange-50 to-orange-100 p-5 rounded-xl shadow-sm border border-orange-200 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-3 opacity-20">
                      <span className="text-5xl">↩️</span>
                    </div>
                    <h4 className="text-orange-700 text-xs font-bold uppercase tracking-wider mb-2">Last Return</h4>
                    {latestReturn ? (
                      <>
                        <p className="text-sm font-semibold text-orange-900 mb-1">
                          {sameDayReturns.length > 1 ? `${sameDayReturns.length} Returns` : latestReturn.number}
                        </p>
                        <p className="text-2xl font-bold text-orange-700 mb-1">{totalAmount.toLocaleString('en-US')}</p>
                        <p className="text-xs text-orange-600">
                          {latestDate?.toLocaleDateString('en-GB') || latestReturn.date}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-orange-600 italic">No returns</p>
                    )}
                  </div>
                );
              })()}

              {/* Last Payment */}
              {(() => {
                const payments = filteredInvoices.filter(inv => isPaymentTxn(inv));
                const latestPayment = payments.length > 0 ? [...payments].sort((a, b) => {
                  const dateA = a.parsedDate || (a.date ? new Date(a.date) : new Date(0));
                  const dateB = b.parsedDate || (b.date ? new Date(b.date) : new Date(0));
                  return dateB.getTime() - dateA.getTime();
                })[0] : null;

                const latestDate = latestPayment?.parsedDate;
                const sameDayPayments = latestDate ? payments.filter(inv => {
                  const d = inv.parsedDate || (inv.date ? new Date(inv.date) : null);
                  return d?.getTime() === latestDate.getTime();
                }) : [];
                const totalAmount = sameDayPayments.reduce((sum, inv) => sum + getPaymentAmount(inv), 0);

                return (
                  <div className="bg-gradient-to-br from-green-50 to-green-100 p-5 rounded-xl shadow-sm border border-green-200 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-3 opacity-20">
                      <span className="text-5xl">💸</span>
                    </div>
                    <h4 className="text-green-700 text-xs font-bold uppercase tracking-wider mb-2">Last Payment</h4>
                    {latestPayment ? (
                      <>
                        <p className="text-sm font-semibold text-green-900 mb-1">
                          {sameDayPayments.length > 1 ? `${sameDayPayments.length} Payments` : latestPayment.number}
                        </p>
                        <p className="text-2xl font-bold text-green-700 mb-1">{totalAmount.toLocaleString('en-US')}</p>
                        <p className="text-xs text-green-600">
                          {latestDate?.toLocaleDateString('en-GB') || latestPayment.date}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-green-600 italic">No payments</p>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Section 1: Debit Overview */}
          <div>
            <h3 className="text-lg font-bold text-gray-700 mb-3 border-b pb-2">Debit Overview</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Net Outstanding Card */}
              <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <span className="text-6xl">💰</span>
                </div>
                <h3 className="text-gray-500 text-sm font-medium uppercase tracking-wider">Net Outstanding</h3>
                <p className={`text-3xl font-bold mt-2 ${totalNetDebt > 0 ? 'text-red-600' : 'text-green-600'}`}>
                  {totalNetDebt.toLocaleString('en-US')}
                </p>
                <p className="text-sm text-gray-400 mt-1">Current Balance</p>
              </div>

              {/* Total Payments Card */}
              {(() => {
                const payments = filteredInvoices.filter(inv => isPaymentTxn(inv));
                const totalPayments = payments.reduce((sum, inv) => sum + getPaymentAmount(inv), 0);

                return (
                  <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-4 opacity-10">
                      <span className="text-6xl">💸</span>
                    </div>
                    <h3 className="text-gray-500 text-sm font-medium uppercase tracking-wider">Total Payments</h3>
                    <p className="text-3xl font-bold mt-2 text-green-600">
                      {totalPayments.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </p>
                    <p className="text-sm text-gray-400 mt-1">All Time</p>
                  </div>
                );
              })()}

              {/* Average Monthly Payment Card */}
              {(() => {
                const payments = filteredInvoices.filter(inv => isPaymentTxn(inv));
                const totalPayments = payments.reduce((sum, inv) => sum + getPaymentAmount(inv), 0);

                const paymentsByMonth = new Map<string, number>();
                payments.forEach(inv => {
                  if (!inv.date) return;
                  const d = inv.parsedDate || new Date(inv.date);
                  if (isNaN(d.getTime())) return;
                  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                  paymentsByMonth.set(key, (paymentsByMonth.get(key) || 0) + getPaymentAmount(inv));
                });
                const avgMonthlyPayment = paymentsByMonth.size > 0
                  ? totalPayments / paymentsByMonth.size
                  : 0;

                return (
                  <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-4 opacity-10">
                      <span className="text-6xl">📅</span>
                    </div>
                    <h3 className="text-gray-500 text-sm font-medium uppercase tracking-wider">Avg Monthly Payment</h3>
                    <p className="text-3xl font-bold mt-2 text-blue-600">
                      {avgMonthlyPayment.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </p>
                    <p className="text-sm text-gray-400 mt-1">{paymentsByMonth.size} Active Months</p>
                  </div>
                );
              })()}

              {/* Payment Frequency Card */}
              <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <span className="text-6xl">⏱️</span>
                </div>
                <h3 className="text-gray-500 text-sm font-medium uppercase tracking-wider">Payment Frequency</h3>
                <p className="text-3xl font-bold mt-2 text-purple-600">
                  {dashboardMetrics.avgPaymentInterval > 0
                    ? dashboardMetrics.avgPaymentInterval.toFixed(1)
                    : '-'
                  }
                </p>
                <p className="text-sm text-gray-400 mt-1">
                  {dashboardMetrics.avgPaymentInterval > 0 ? 'Days Between Payments' : 'N/A'}
                </p>
              </div>
            </div>

            {/* Aging Analysis Section - New Requested UI */}
            <div className="bg-white p-8 rounded-xl shadow-md border border-gray-100 mt-6 relative overflow-hidden group">
              <div className="flex flex-col md:flex-row items-center gap-12">
                {/* Header Title */}
                <div className="absolute top-6 left-8 flex items-center gap-3">
                  <div className="w-1.5 h-5 bg-blue-500 rounded-full"></div>
                  <h3 className="text-sm font-black text-slate-400 uppercase tracking-[0.2em]">Aging Analysis</h3>
                </div>

                {/* Left Column: Donut Chart */}
                <div className="w-full md:w-[320px] h-[320px] flex items-center justify-center mt-12 md:mt-6">
                  <div className="relative w-full h-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={[
                            { name: '0-30', value: agingData.oneToThirty || 0, color: '#9162E4' },
                            { name: '31-60', value: agingData.thirtyOneToSixty || 0, color: '#F4A100' },
                            { name: '61-90', value: agingData.sixtyOneToNinety || 0, color: '#F06536' },
                            { name: '91-120', value: agingData.ninetyOneToOneTwenty || 0, color: '#D9434E' },
                            { name: '120+', value: agingData.older || 0, color: '#991B1B' }
                          ].filter(d => d.value > 0.01)}
                          cx="50%"
                          cy="50%"
                          innerRadius={85}
                          outerRadius={125}
                          paddingAngle={4}
                          dataKey="value"
                          stroke="none"
                        >
                          {[
                            { name: '0-30', value: agingData.oneToThirty || 0, color: '#9162E4' },
                            { name: '31-60', value: agingData.thirtyOneToSixty || 0, color: '#F4A100' },
                            { name: '61-90', value: agingData.sixtyOneToNinety || 0, color: '#F06536' },
                            { name: '91-120', value: agingData.ninetyOneToOneTwenty || 0, color: '#D9434E' },
                            { name: '120+', value: agingData.older || 0, color: '#991B1B' }
                          ]
                            .filter(d => d.value > 0.01)
                            .map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-xs font-black text-slate-400 uppercase tracking-widest mb-1">Total</span>
                      <span className="text-3xl font-black text-slate-800 tabular-nums">
                        {Math.round(agingData.total).toLocaleString('en-US')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Column: Bucket Details & Bars */}
                <div className="flex-1 w-full space-y-7 mt-6">
                  {[
                    { label: '0 - 30 Days', value: agingData.oneToThirty || 0, color: '#9162E4' },
                    { label: '31 - 60 Days', value: agingData.thirtyOneToSixty, color: '#F4A100' },
                    { label: '61 - 90 Days', value: agingData.sixtyOneToNinety, color: '#F06536' },
                    { label: '91 - 120 Days', value: agingData.ninetyOneToOneTwenty, color: '#D9434E' },
                    { label: 'Older (120+ Days)', value: agingData.older, color: '#991B1B' }
                  ].map((bucket, idx) => {
                    const percentage = agingData.total > 0 ? (bucket.value / agingData.total) * 100 : 0;
                    return (
                      <div key={idx} className="group/bar relative">
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-3">
                            <div className="w-4 h-4 rounded-full" style={{ backgroundColor: bucket.color }}></div>
                            <span className="text-lg font-bold text-slate-600">{bucket.label}</span>
                          </div>
                          <div className="flex items-center gap-6">
                            <span className="text-lg font-bold text-sky-500">{percentage.toFixed(1)}%</span>
                            <span className="text-xl font-black tabular-nums text-slate-800 w-[140px] text-right">
                              {bucket.value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </div>
                        </div>
                        <div className="relative h-2.5 w-full bg-slate-50 rounded-full overflow-hidden border border-slate-100 flex items-center">
                          <div
                            className="h-full rounded-full transition-all duration-1000 ease-out shadow-[0_0_10px_rgba(0,0,0,0.05)]"
                            style={{
                              width: `${percentage}%`,
                              backgroundColor: bucket.color,
                              boxShadow: `0 0 10px ${bucket.color}20`
                            }}
                          ></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Payments: this year against last year */}
            <YearCompareChart title="Payments" data={paymentsByYear} currentYear={currentYear} color="#10B981" />
          </div>

          {/* Section 2: Sales & Performance */}
          <div>
            <h3 className="text-lg font-bold text-gray-700 mb-3 border-b pb-2">Sales Overview</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Total Sales Card */}
              <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <span className="text-6xl">🛒</span>
                </div>
                <h3 className="text-gray-500 text-sm font-medium uppercase tracking-wider">Total Sales</h3>
                <p className="text-2xl font-bold mt-2 text-blue-600">
                  {dashboardMetrics.totalSalesSum.toLocaleString('en-US')}
                </p>
                <p className="text-xs text-gray-400 mt-1">Gross (SAL)</p>
              </div>

              {/* Total Returns Card */}
              <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <span className="text-6xl">↩️</span>
                </div>
                <h3 className="text-gray-500 text-sm font-medium uppercase tracking-wider">Total Returns</h3>
                <p className="text-2xl font-bold mt-2 text-red-500">
                  {dashboardMetrics.totalReturnsSum.toLocaleString('en-US')}
                </p>
                <p className="text-xs text-gray-400 mt-1">Returns (RSAL)</p>
              </div>

              {/* Net Sales Card */}
              <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <span className="text-6xl">💵</span>
                </div>
                <h3 className="text-gray-500 text-sm font-medium uppercase tracking-wider">Net Sales</h3>
                <p className="text-2xl font-bold mt-2 text-indigo-600">
                  {dashboardMetrics.netSalesSum.toLocaleString('en-US')}
                </p>
                <p className="text-xs text-gray-400 mt-1">Sales - Returns</p>
              </div>

              {/* Avg Monthly Sales Card */}
              <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <span className="text-6xl">📅</span>
                </div>
                <h3 className="text-gray-500 text-sm font-medium uppercase tracking-wider">Avg. Monthly</h3>
                <p className="text-2xl font-bold mt-2 text-purple-600">
                  {dashboardMetrics.averageMonthlySales.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                </p>
                <p className="text-xs text-gray-400 mt-1">Net / Active Months</p>
              </div>
            </div>

            {/* Net sales: this year against last year */}
            <YearCompareChart title="Net Sales" data={salesByYear} currentYear={currentYear} color="#4F46E5" />
          </div>

        </>
      )}
    </div>
  );
}
