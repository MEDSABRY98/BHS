'use client';

import React, { useEffect, useMemo, useState } from 'react';
import NoData from '@/app/Components/DataState/NoDataTab';
import {
  Calculator,
  Calendar,
  FileSpreadsheet,
  FileText,
  ListFilter,
  Loader2,
  Search,
  Users,
  X,
} from 'lucide-react';
import { getSalesByCustomerDay, type DailyCustomerSales } from '../Service/DiscountsSalesService';
import { bhs_supabase, fetchAllData } from '@/app/api/Supabase/secureDb';
import type { CustomerView } from '../page';
import { buildNetSalesByCustomerId } from './DiscountValuesNetSales';
import {
  classifyCustomerMonth,
  getCustomerMonthStats,
} from '../Utils/settlementUtils';
import { exportDiscountValuesExcel } from './ExportExcel';
import { exportDiscountValuesZip } from './ExportPdf';
import { toast } from '@/app/Components/Notification';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';

interface DiscountValuesProps {
  customers: CustomerView[];
  /** changes when the sidebar Refresh is pressed */
  refreshKey?: number;
}

type CustomerScope = 'all' | 'unsettled';

type SettlementLite = {
  customerId: string;
  month: number;
  year: number;
  status: string;
};

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function defaultDateRange(): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return {
    from: `${y}-${pad2(m)}-01`,
    to: `${y}-${pad2(m)}-${pad2(d)}`,
  };
}

function formatAed(value: number) {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function parseYearMonth(dateStr: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})/.exec(dateStr);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!year || month < 1 || month > 12) return null;
  return { year, month };
}

/** Calendar months covered by the range (partial months count as 1). Rent is monthly. */
function monthsInRange(dateFrom: string, dateTo: string): number {
  const a = parseYearMonth(dateFrom);
  const b = parseYearMonth(dateTo);
  if (!a || !b) return 1;
  const n = (b.year - a.year) * 12 + (b.month - a.month) + 1;
  return n > 0 ? n : 1;
}

/**
 * Loaded once per visit of the module: switching tabs and coming back shows the data
 * straight away (only the settlements are refreshed quietly, they change when months are settled).
 */
let valuesCache: {
  key: number;
  salesRows: DailyCustomerSales[];
  settlements: SettlementLite[];
  /** customer / outlet ID -> main customer name */
  mainNameById: Map<string, string>;
} | null = null;

/** Every ID (main customer and its outlets) with its main customer name. */
const fetchMainNames = async (): Promise<Map<string, string>> => {
  const data = await fetchAllData(() => bhs_supabase.from('bhs_CUSTOMERS').select('"CUSTOMER ID", "CUSTOMER MAIN NAME"'));
  const map = new Map<string, string>();
  (data || []).forEach((d: any) => {
    const id = String(d['CUSTOMER ID'] ?? '').trim();
    const name = String(d['CUSTOMER MAIN NAME'] ?? '').trim();
    if (id && name) map.set(id, name);
  });
  return map;
};

const mapSettlements = (data: any[]): SettlementLite[] =>
  (data || []).map((d: any) => ({
    customerId: String(d.CUSTOMER_ID || '').trim(),
    month: Number(d.MONTH),
    year: Number(d.YEAR),
    status: d.STATUS || 'Pending',
  }));

const fetchSettlements = () =>
  fetchAllData(() =>
    bhs_supabase.from('web_CUSTOMERS_DISCOUNTS_SETTLEMENTS').select('CUSTOMER_ID, MONTH, YEAR, STATUS'),
  );

type ValueRow = {
  customerId: string;
  customerName: string;
  city: string;
  /** false = the discount is settled with the payment (not every month) */
  monthly: boolean;
  discountPercent: number;
  netSales: number;
  discountValue: number;
  rent: number;
};

export default function DiscountValues({ customers, refreshKey = 0 }: DiscountValuesProps) {
  // the period is ONE month, typed freely as month + year (the range is that whole month)
  const [monthText, setMonthText] = useState(() => String(new Date().getMonth() + 1));
  const [yearText, setYearText] = useState(() => String(new Date().getFullYear()));
  const lastValidPeriod = React.useRef<{ dateFrom: string; dateTo: string } | null>(null);
  const { dateFrom, dateTo } = useMemo(() => {
    const m = Number(monthText);
    const y = Number(yearText);
    if (!Number.isInteger(m) || m < 1 || m > 12 || !/^\d{4}$/.test(yearText.trim()) || y < 2000) {
      // incomplete typing: keep the last valid period (no reload while typing)
      if (lastValidPeriod.current) return lastValidPeriod.current;
      const d = defaultDateRange();
      return { dateFrom: d.from, dateTo: d.to };
    }
    const last = new Date(y, m, 0).getDate();
    const period = { dateFrom: `${y}-${pad2(m)}-01`, dateTo: `${y}-${pad2(m)}-${pad2(last)}` };
    lastValidPeriod.current = period;
    return period;
  }, [monthText, yearText]);
  const cacheHit = !!valuesCache && valuesCache.key === refreshKey;
  const [salesRows, setSalesRows] = useState<DailyCustomerSales[]>(() => (cacheHit ? valuesCache!.salesRows : []));
  const [settlements, setSettlements] = useState<SettlementLite[]>(() => (cacheHit ? valuesCache!.settlements : []));
  const [mainNameById, setMainNameById] = useState<Map<string, string>>(() => (cacheHit ? valuesCache!.mainNameById : new Map()));
  const [loading, setLoading] = useState(() => !cacheHit);
  const shownRef = React.useRef(cacheHit);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [customerScope, setCustomerScope] = useState<CustomerScope>('all');
  const [scopeMenuOpen, setScopeMenuOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    // already loaded in this visit: show it now, refresh the settlements quietly
    if (reloadKey === 0 && valuesCache && valuesCache.key === refreshKey) {
      fetchSettlements()
        .then((data) => {
          if (cancelled || !valuesCache) return;
          const fresh = mapSettlements(data);
          valuesCache = { ...valuesCache, settlements: fresh };
          setSettlements(fresh);
        })
        .catch(() => {
          // keep the cached settlements
        });
      return () => {
        cancelled = true;
      };
    }

    const load = async () => {
      try {
        // first load only shows the loader; Refresh keeps the table on screen while it reloads
        if (!shownRef.current) setLoading(true);
        setError('');
        const [salesResult, settlementsData, mainNames] = await Promise.all([
          getSalesByCustomerDay(),
          fetchSettlements(),
          fetchMainNames().catch(() => new Map<string, string>()),
        ]);
        if (cancelled) return;
        const next = {
          key: refreshKey,
          salesRows: salesResult || [],
          settlements: mapSettlements(settlementsData),
          mainNameById: mainNames,
        };
        valuesCache = next;
        shownRef.current = true;
        setSalesRows(next.salesRows);
        setSettlements(next.settlements);
        setMainNameById(next.mainNameById);
      } catch (err) {
        console.error('Failed to load Values tab data:', err);
        if (!cancelled) {
          setSalesRows([]);
          setSettlements([]);
          setError('Failed to load sales or settlements.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey, refreshKey]);

  const filterMonth = useMemo(() => parseYearMonth(dateFrom), [dateFrom]);
  const filterMonthTo = useMemo(() => parseYearMonth(dateTo), [dateTo]);

  /** Every month of the selected period, as "year-month". */
  const periodMonths = useMemo(() => {
    const keys = new Set<string>();
    if (!filterMonth) return keys;
    const end = filterMonthTo && (filterMonthTo.year * 12 + filterMonthTo.month >= filterMonth.year * 12 + filterMonth.month) ? filterMonthTo : filterMonth;
    let y = filterMonth.year;
    let m = filterMonth.month;
    for (let i = 0; i < 120 && (y < end.year || (y === end.year && m <= end.month)); i++) {
      keys.add(`${y}-${m}`);
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    return keys;
  }, [filterMonth, filterMonthTo]);

  /** Customers with a pending / semi-settled month inside the selected period. */
  const unsettledCustomerIds = useMemo(() => {
    const ids = new Set<string>();
    const byCustomerMonth = new Map<string, SettlementLite[]>();
    settlements.forEach((s) => {
      if (!s.customerId || !periodMonths.has(`${s.year}-${s.month}`)) return;
      const key = `${s.customerId}|${s.year}-${s.month}`;
      const list = byCustomerMonth.get(key) || [];
      list.push(s);
      byCustomerMonth.set(key, list);
    });

    byCustomerMonth.forEach((rows, key) => {
      const bucket = classifyCustomerMonth(getCustomerMonthStats(rows));
      if (bucket === 'pending' || bucket === 'semi') {
        ids.add(key.split('|')[0]);
      }
    });

    return ids;
  }, [settlements, periodMonths]);

  const netSalesByCustomer = useMemo(
    () => buildNetSalesByCustomerId(salesRows, dateFrom, dateTo),
    [salesRows, dateFrom, dateTo],
  );

  // A main customer's sales are booked on its outlets' IDs: add them up by main customer name
  const netSalesByMainName = useMemo(() => {
    const map = new Map<string, number>();
    netSalesByCustomer.forEach((net, id) => {
      const main = mainNameById.get(id);
      if (main) map.set(main, (map.get(main) || 0) + net);
    });
    return map;
  }, [netSalesByCustomer, mainNameById]);

  const rentMonths = useMemo(() => monthsInRange(dateFrom, dateTo), [dateFrom, dateTo]);

  const rows = useMemo<ValueRow[]>(() => {
    // two configs on the same main customer: keep each on its own ID (no double counting)
    const configsPerMain = new Map<string, number>();
    customers.forEach((c) => {
      const main = mainNameById.get(String(c.customerId).trim());
      if (main) configsPerMain.set(main, (configsPerMain.get(main) || 0) + 1);
    });
    return customers
      .map((c) => {
        let discountPercent = 0;
        let rent = 0;
        c.discounts.forEach((d) => {
          const val = Number(d.value) || 0;
          if (d.type === 'percentage') discountPercent += val;
          else rent += val * rentMonths;
        });

        const id = String(c.customerId).trim();
        const mainName = mainNameById.get(id);
        const useGroup = !!mainName && configsPerMain.get(mainName) === 1;
        let netSales = (useGroup ? netSalesByMainName.get(mainName!) : netSalesByCustomer.get(id)) || 0;
        if (netSales <= 0) {
          netSales = 0;
        }

        const discountValue = netSales * (discountPercent / 100);

        return {
          customerId: c.customerId,
          customerName: c.customerName,
          city: c.city || 'Unknown',
          monthly: !c.discounts.some((d) => d.settlementType === 'with_payment'),
          discountPercent,
          netSales,
          discountValue,
          rent,
        };
      })
      .filter((row) => row.netSales > 0 || row.rent > 0)
      .sort((a, b) => a.customerName.localeCompare(b.customerName));
  }, [customers, netSalesByCustomer, netSalesByMainName, mainNameById, rentMonths]);

  const scopedRows = useMemo(() => {
    if (customerScope === 'all') return rows;
    return rows.filter((row) => unsettledCustomerIds.has(String(row.customerId).trim()));
  }, [rows, customerScope, unsettledCustomerIds]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return scopedRows;
    return scopedRows.filter(
      (row) =>
        row.customerName.toLowerCase().includes(q) ||
        row.customerId.toLowerCase().includes(q) ||
        row.city.toLowerCase().includes(q),
    );
  }, [scopedRows, searchQuery]);

  const totals = useMemo(
    () =>
      filteredRows.reduce(
        (acc, row) => {
          acc.netSales += row.netSales;
          acc.discountValue += row.discountValue;
          acc.rent += row.rent;
          return acc;
        },
        { netSales: 0, discountValue: 0, rent: 0 },
      ),
    [filteredRows],
  );

  const monthLabel = (ym: { year: number; month: number }) => `${MONTH_NAMES[ym.month - 1]} ${ym.year}`;
  const filterMonthLabel = !filterMonth
    ? ''
    : periodMonths.size > 1 && filterMonthTo
      ? `${monthLabel(filterMonth)} – ${monthLabel(filterMonthTo)}`
      : monthLabel(filterMonth);

  const handleExportExcel = async () => {
    if (filteredRows.length === 0 || exporting) return;
    try {
      setExporting(true);
      await exportDiscountValuesExcel(filteredRows, dateFrom, dateTo);
      toast.success('Excel downloaded successfully');
    } catch (err) {
      console.error('Failed to export Values Excel:', err);
      toast.error('Failed to export Excel');
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    try {
      setExportingPdf(true);
      const unsettledRows = rows.filter((row) => unsettledCustomerIds.has(String(row.customerId).trim()));
      if (unsettledRows.length === 0) {
        toast.error(`No unsettled customers for ${filterMonthLabel || 'this period'}`);
        return;
      }
      await exportDiscountValuesZip(unsettledRows, dateFrom, dateTo, rentMonths, filterMonthLabel);
      toast.success('ZIP downloaded: full PDF + one file per city');
    } catch (err) {
      console.error('Failed to export Values PDF:', err);
      toast.error('Failed to export PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  // Loader only (no header / filters) until the first load finishes
  const [firstLoad, setFirstLoad] = useState(() => !cacheHit);
  useEffect(() => {
    if (!loading) setFirstLoad(false);
  }, [loading]);
  if (firstLoad) return <TabLoader className="flex-1 !min-h-0" />;

  return (
    <div className="flex-1 overflow-y-auto p-8 animate-in fade-in duration-300">
      <div className="max-w-[1450px] mx-auto space-y-6">
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-[#D4AF37]/10 p-3 rounded-2xl">
              <Calculator className="w-6 h-6 text-[#D4AF37]" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900">Values</h2>
            <button
              type="button"
              onClick={() => void handleExportExcel()}
              disabled={exporting || loading || filteredRows.length === 0}
              className="inline-flex items-center justify-center w-10 h-10 bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 rounded-xl transition-all disabled:opacity-50 shadow-sm shrink-0"
              title="Export table to Excel"
              aria-label="Export table to Excel"
            >
              {exporting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-5 h-5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleExportPdf()}
              disabled={exportingPdf || loading || rows.length === 0}
              className="inline-flex items-center justify-center w-10 h-10 bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 rounded-xl transition-all disabled:opacity-50 shadow-sm shrink-0"
              title="ZIP: full PDF of the unsettled customers + a reminder PDF per city for the salesmen"
              aria-label="Export to PDF"
            >
              {exportingPdf ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-bold text-gray-500 uppercase tracking-wider">
              <Calendar className="w-4 h-4 text-gray-400" />
              Month
              <input
                type="text"
                inputMode="numeric"
                maxLength={2}
                placeholder="MM"
                value={monthText}
                onChange={(e) => setMonthText(e.target.value.replace(/\D/g, ''))}
                className="w-20 px-3 py-2 text-center bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-bold text-gray-500 uppercase tracking-wider">
              Year
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="YYYY"
                value={yearText}
                onChange={(e) => setYearText(e.target.value.replace(/\D/g, ''))}
                className="w-20 px-3 py-2 text-center bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
              />
            </label>
          </div>
        </div>

        {loading ? (
          <TabLoader className="!min-h-[60vh]" />
        ) : error ? (
          <TabFetchError message={error} onRetry={() => setReloadKey((k) => k + 1)} className="min-h-[50vh]" />
        ) : rows.length === 0 ? (
          <NoData message="Add discount or rent configs to see calculated values." />
        ) : (
          <div className="space-y-4">
            <div className="flex justify-center">
              <div className="flex items-center gap-2 w-full max-w-md">
                <div className="relative flex-1">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Search className="h-5 w-5 text-gray-400" />
                  </div>
                  <input
                    type="text"
                    placeholder="Search by name, ID, or city..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="block w-full pl-11 pr-4 py-3 bg-white border border-gray-200 rounded-2xl shadow-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37] focus:border-[#D4AF37] transition-all font-medium text-gray-900 placeholder-gray-400 text-sm"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setScopeMenuOpen(true)}
                  className={`inline-flex items-center justify-center w-11 h-11 rounded-2xl border shadow-sm transition-all shrink-0 ${
                    customerScope === 'unsettled'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
                  title="Customer filter"
                  aria-label="Customer filter"
                >
                  <ListFilter className="w-5 h-5" />
                </button>
              </div>
            </div>

            {scopeMenuOpen && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-sm animate-in fade-in duration-200"
                onClick={() => setScopeMenuOpen(false)}
              >
                <div
                  className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl animate-in zoom-in-95 duration-200"
                  onClick={(e) => e.stopPropagation()}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="values-scope-title"
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div>
                      <h3
                        id="values-scope-title"
                        className="text-2xl font-bold text-gray-900"
                      >
                        Show customers
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setScopeMenuOpen(false)}
                      className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors shrink-0"
                      aria-label="Close"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="mt-6 space-y-3">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerScope('all');
                        setScopeMenuOpen(false);
                      }}
                      className={`w-full text-left px-5 py-4 rounded-2xl border transition-all ${
                        customerScope === 'all'
                          ? 'border-gray-900 bg-gray-900 text-white shadow-lg'
                          : 'border-gray-200 bg-gray-50 text-gray-800 hover:border-gray-300'
                      }`}
                    >
                      <span className="block font-bold text-base">All customers</span>
                      <span
                        className={`block text-sm mt-1 ${
                          customerScope === 'all' ? 'text-gray-300' : 'text-gray-500'
                        }`}
                      >
                        Show every customer with discount or rent config
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCustomerScope('unsettled');
                        setScopeMenuOpen(false);
                      }}
                      className={`w-full text-left px-5 py-4 rounded-2xl border transition-all ${
                        customerScope === 'unsettled'
                          ? 'border-amber-300 bg-amber-50 text-amber-900 shadow-lg shadow-amber-100'
                          : 'border-gray-200 bg-gray-50 text-gray-800 hover:border-gray-300'
                      }`}
                    >
                      <span className="block font-bold text-base">Unsettled only</span>
                      <span
                        className={`block text-sm mt-1 ${
                          customerScope === 'unsettled'
                            ? 'text-amber-700/80'
                            : 'text-gray-500'
                        }`}
                      >
                        Pending discount collection
                        {filterMonthLabel ? ` · ${filterMonthLabel}` : ''}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {filteredRows.length === 0 ? (
              <NoData message={customerScope === 'unsettled'
                    ? `No unsettled customers for ${filterMonthLabel || 'this month'}.`
                    : 'Try a different search query.'} />
            ) : (
              <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-center table-fixed min-w-[1000px]">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100 text-[11px] font-black uppercase tracking-wider text-gray-400 whitespace-nowrap">
                        <th className="px-5 py-4 w-[25%]">Customer</th>
                        <th className="px-5 py-4 w-[12%]">City</th>
                        <th className="px-5 py-4 w-[10%]">Discount %</th>
                        <th className="px-5 py-4 w-[13%]">Net Sales</th>
                        <th className="px-5 py-4 w-[14%]">Discount Value</th>
                        <th className="px-5 py-4 w-[8%] text-[#D4AF37]">D %</th>
                        <th className="px-5 py-4 w-[10%]">Rent{rentMonths > 1 ? ` (${rentMonths} months)` : ''}</th>
                        <th className="px-5 py-4 w-[8%] text-purple-400">R %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((row) => (
                        <tr
                          key={row.customerId}
                          className="border-b border-gray-50 hover:bg-amber-50/30 transition-colors"
                        >
                          <td className="px-5 py-4">
                            <p className="font-bold text-gray-900">{row.customerName}</p>
                          </td>
                          <td className="px-5 py-4">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-700 whitespace-nowrap">
                              {row.city}
                            </span>
                          </td>
                          <td className="px-5 py-4 font-bold text-emerald-700">
                            {row.discountPercent.toLocaleString('en-US', {
                              maximumFractionDigits: 2,
                            })}
                            %
                          </td>
                          <td className="px-5 py-4 font-semibold text-gray-700">
                            {formatAed(row.netSales)}
                          </td>
                          <td className="px-5 py-4 font-black text-[#D4AF37]">
                            {formatAed(row.discountValue)}
                          </td>
                          <td className="px-5 py-4 font-bold text-gray-500">
                            {totals.discountValue > 0 ? ((row.discountValue / totals.discountValue) * 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '0'}%
                          </td>
                          <td className="px-5 py-4 font-bold text-purple-700">
                            {formatAed(row.rent)}
                          </td>
                          <td className="px-5 py-4 font-bold text-gray-500">
                            {totals.rent > 0 ? ((row.rent / totals.rent) * 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '0'}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-900 text-white">
                        <td className="px-5 py-4 font-black uppercase tracking-wider text-sm" colSpan={3}>
                          Totals ({filteredRows.length} customers)
                        </td>
                        <td className="px-5 py-4 font-bold">{formatAed(totals.netSales)}</td>
                        <td className="px-5 py-4 font-black text-[#D4AF37]">
                          {formatAed(totals.discountValue)}
                        </td>
                        <td className="px-5 py-4 font-bold text-gray-300">
                          {totals.discountValue > 0 ? '100%' : '0%'}
                        </td>
                        <td className="px-5 py-4 font-bold text-purple-300">
                          {formatAed(totals.rent)}
                        </td>
                        <td className="px-5 py-4 font-bold text-gray-300">
                          {totals.rent > 0 ? '100%' : '0%'}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
