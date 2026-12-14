'use client';

import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Search, TrendingDown, TrendingUp, Package } from 'lucide-react';
import type { PurchaseRecord, Product, Supplier } from '../page';
import { buildPriceChangePeriodRows } from '../Reports/PriceChangePeriodReport';
import { exportStyledExcel as exportPurchasePriceTrackingExcel } from '@/app/Components/Export/ExcelExport';
import { FormatPurchasePrice, RoundPurchasePrice, PurchasePriceDecimals } from '../Utils/PriceFormat';
import NoData from '@/app/Components/DataState/NoDataTab';

interface Props {
  purchases: PurchaseRecord[];
  products: Product[];
  suppliers: Supplier[];
}

type Dir = 'all' | 'increased' | 'decreased';
const PAGE_SIZE = 50;
const UNCAT = 'Uncategorized';
const catOf = (c?: string) => (c && c !== '-' ? c : UNCAT);

const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function PriceChanges({ purchases, products, suppliers }: Props) {
  const supplierName = useMemo(() => {
    const m = new Map(suppliers.map((s) => [s.id, s.name]));
    return (id: string) => m.get(id) || '-';
  }, [suppliers]);
  // default period: 1 Sep 2026 -> today (you can change both dates)
  const [fromDate, setFromDate] = useState('2026-09-01');
  const [toDate, setToDate] = useState(() => toIso(new Date()));
  const [direction, setDirection] = useState<Dir>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const invalidRange = !fromDate || !toDate || fromDate > toDate;

  const rows = useMemo(() => {
    if (invalidRange) return [];
    const up = buildPriceChangePeriodRows(purchases, products, { fromDate, toDate, direction: 'increased' });
    const down = buildPriceChangePeriodRows(purchases, products, { fromDate, toDate, direction: 'decreased' });
    return [...up, ...down]
      .map((r) => ({ ...r, pct: r.previousPrice ? (r.variance / r.previousPrice) * 100 : 0 }))
      .sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance));
  }, [purchases, products, fromDate, toDate, invalidRange]);

  const counts = useMemo(() => ({
    up: rows.filter((r) => r.direction === 'increased').length,
    down: rows.filter((r) => r.direction === 'decreased').length,
  }), [rows]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (direction !== 'all' && r.direction !== direction) return false;
      if (!q) return true;
      return r.productName.toLowerCase().includes(q) || r.barcode.toLowerCase().includes(q) || r.productId.toLowerCase().includes(q);
    }).sort((a, b) => {
      const ca = catOf(a.category), cb = catOf(b.category);
      if (ca === UNCAT && cb !== UNCAT) return 1;
      if (cb === UNCAT && ca !== UNCAT) return -1;
      return ca.localeCompare(cb) || Math.abs(b.variance) - Math.abs(a.variance);
    });
  }, [rows, direction, search]);

  const totalPages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = shown.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const exportExcel = async () => {
    if (shown.length === 0) return;
    const data = shown.map((r, i) => ({
      '#': i + 1,
      Category: catOf(r.category),
      Barcode: r.barcode,
      'Product Name': r.productName,
      'Old Price (AED)': RoundPurchasePrice(r.previousPrice),
      'Old Supplier': supplierName(r.previousSupplierId),
      'New Price (AED)': RoundPurchasePrice(r.latestPrice),
      'New Supplier': supplierName(r.latestSupplierId),
      'Increase (AED)': r.variance > 0 ? RoundPurchasePrice(r.variance) : '',
      'Increase %': r.variance > 0 ? Number(r.pct.toFixed(2)) : '',
      'Decrease (AED)': r.variance < 0 ? RoundPurchasePrice(Math.abs(r.variance)) : '',
      'Decrease %': r.variance < 0 ? Number(Math.abs(r.pct).toFixed(2)) : '',
    }));
    await exportPurchasePriceTrackingExcel(data, `Price_Changes_${fromDate}_to_${toDate}`, {
      numericDecimalPlaces: PurchasePriceDecimals,
      sheetName: 'Price Changes',
      columnWidth: 20,
      numericColumns: ['Old Price (AED)', 'New Price (AED)', 'Increase (AED)', 'Increase %', 'Decrease (AED)', 'Decrease %'],
    });
  };

  const exportPdf = async () => {
    if (shown.length === 0) return;
    const { generatePriceChangesPdf } = await import('./PriceChangesPdf');
    await generatePriceChangesPdf(
      shown.map((r) => ({ category: catOf(r.category), barcode: r.barcode, productName: r.productName, previousPrice: r.previousPrice, previousDate: r.previousDate, previousSupplier: supplierName(r.previousSupplierId), latestPrice: r.latestPrice, latestDate: r.latestDate, latestSupplier: supplierName(r.latestSupplierId), variance: r.variance, pct: r.pct })),
      { fromDate, toDate, mode: direction },
    );
  };

  const pill = (id: Dir, label: string) => (
    <button
      key={id}
      onClick={() => { setDirection(id); setPage(1); }}
      className={`w-28 py-1.5 text-center rounded-lg text-xs font-bold transition-all ${direction === id ? 'bg-white text-[#B8860B] shadow-sm border border-slate-100' : 'text-slate-500 hover:text-slate-700'}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="text-3xl font-black text-slate-900 tracking-tight">Price Changes</h2>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-sm">
            {pill('all', 'All')}
            {pill('increased', 'Increased')}
            {pill('decreased', 'Decreased')}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-black text-slate-400 uppercase tracking-widest">
            From
            <input type="date" value={fromDate} max={toDate || undefined} onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:border-[#D4AF37] shadow-sm" />
          </label>
          <label className="flex items-center gap-2 text-xs font-black text-slate-400 uppercase tracking-widest">
            To
            <input type="date" value={toDate} min={fromDate || undefined} onChange={(e) => { setToDate(e.target.value); setPage(1); }}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:border-[#D4AF37] shadow-sm" />
          </label>
          <button
            onClick={exportExcel}
            disabled={shown.length === 0}
            title="Export to Excel"
            className="h-10 w-10 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm disabled:opacity-40"
          >
            <FileSpreadsheet className="h-5 w-5" />
          </button>
          <button
            onClick={() => void exportPdf()}
            disabled={shown.length === 0}
            title="Export to PDF"
            className="h-10 w-10 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm disabled:opacity-40"
          >
            <FileText className="h-5 w-5" />
          </button>
        </div>
      </div>

      {invalidRange ? (
        <NoData title="INVALID PERIOD" message="Pick a From date that is before or equal to the To date." />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] border-t-4 border-t-[#D4AF37]">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Products Changed</p>
              <p className="text-3xl font-black text-slate-900">{rows.length}</p>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] border-t-4 border-t-red-500">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Price Increases</p>
              <p className="text-3xl font-black text-red-500 flex items-center gap-2"><TrendingUp className="w-6 h-6" />{counts.up}</p>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] border-t-4 border-t-emerald-500">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Price Decreases</p>
              <p className="text-3xl font-black text-emerald-600 flex items-center gap-2"><TrendingDown className="w-6 h-6" />{counts.down}</p>
            </div>
          </div>

          <div className="flex">
            <div className="relative w-full md:w-96">
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search barcode or product..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="w-full pl-10 pr-4 py-2.5 bg-white focus:border-[#D4AF37] outline-none transition-all text-sm font-medium rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]"
              />
            </div>
          </div>

          {shown.length === 0 ? (
            <NoData message="No price changes in this period." />
          ) : (
            <div className="bg-white overflow-hidden rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-900">
                    <tr className="border-b border-slate-800">
                      {['#', 'Barcode', 'Product Name', 'Old Price', 'Old Supplier', 'New Price', 'New Supplier', 'Increase', 'Decrease'].map((h) => (
                        <th key={h} className="py-4 px-4 text-xs font-bold text-slate-100 uppercase tracking-wider text-center">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pageRows.map((r, i) => (
                      <React.Fragment key={r.productId}>
                      {(i === 0 || catOf(pageRows[i - 1].category) !== catOf(r.category)) && (
                        <tr className="bg-slate-100/80">
                          <td colSpan={9} className="py-2.5 px-4 text-xs font-black text-slate-700 uppercase tracking-widest text-left">
                            {catOf(r.category)}
                            <span className="ml-2 text-[11px] font-bold text-slate-400 normal-case tracking-normal">
                              ({shown.filter((x) => catOf(x.category) === catOf(r.category)).length} products)
                            </span>
                          </td>
                        </tr>
                      )}
                      <tr className="hover:bg-slate-50 transition-colors">
                        <td className="py-3.5 px-4 text-center text-xs font-black text-slate-400">{(safePage - 1) * PAGE_SIZE + i + 1}</td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span className="font-mono text-xs font-bold text-[#B8860B] px-2.5 py-0.5 bg-amber-50 border border-amber-100 rounded-md">{r.barcode}</span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-700 max-w-[380px]">{r.productName}</td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap text-slate-500 font-semibold" title={r.previousDate}>
                          {FormatPurchasePrice(r.previousPrice)}
                          <span className="block text-[11px] font-semibold text-slate-400">{r.previousDate}</span>
                        </td>
                        <td className="py-3.5 px-4 text-center text-xs font-bold text-slate-600 max-w-[200px]">{supplierName(r.previousSupplierId)}</td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap text-slate-800 font-black" title={r.latestDate}>
                          {FormatPurchasePrice(r.latestPrice)}
                          <span className="block text-[11px] font-semibold text-slate-400">{r.latestDate}</span>
                        </td>
                        <td className="py-3.5 px-4 text-center text-xs font-bold text-slate-600 max-w-[200px]">{supplierName(r.latestSupplierId)}</td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {r.variance > 0 ? (
                            <span className="inline-flex items-center gap-1 font-black text-red-500"><ArrowUpRight className="w-4 h-4" />{FormatPurchasePrice(r.variance)} <span className="text-xs font-bold">({r.pct.toFixed(1)}%)</span></span>
                          ) : <span className="text-slate-300">-</span>}
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {r.variance < 0 ? (
                            <span className="inline-flex items-center gap-1 font-black text-emerald-600"><ArrowDownRight className="w-4 h-4" />{FormatPurchasePrice(Math.abs(r.variance))} <span className="text-xs font-bold">({Math.abs(r.pct).toFixed(1)}%)</span></span>
                          ) : <span className="text-slate-300">-</span>}
                        </td>
                      </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              {shown.length > PAGE_SIZE && (
                <div className="px-6 py-4 bg-slate-50/30 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-sm text-slate-500 font-medium">Found {shown.length} products</span>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setPage(Math.max(1, safePage - 1))} disabled={safePage === 1} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-all"><ChevronLeft className="w-5 h-5" /></button>
                    <div className="px-4 py-1.5 bg-white text-sm font-bold text-slate-700 rounded-2xl border border-slate-200/60">Page {safePage} / {totalPages}</div>
                    <button onClick={() => setPage(Math.min(totalPages, safePage + 1))} disabled={safePage === totalPages} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-all"><ChevronRight className="w-5 h-5" /></button>
                  </div>
                </div>
              )}
            </div>
          )}
          <p className="text-xs text-slate-400 font-medium flex items-center gap-1.5"><Package className="w-3.5 h-3.5" />Old price = the last purchase before the From date (or the first one inside the period); New price = the last purchase inside the period. Hover a price to see its date.</p>
        </>
      )}
    </div>
  );
}
