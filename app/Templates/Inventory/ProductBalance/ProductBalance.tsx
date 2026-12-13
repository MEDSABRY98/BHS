'use client';

// Product Balance: pick a stock moves export, classify its locations, choose the dates and the warehouse,
// and download the opening / movements / closing balance of every product. Nothing is saved.

import { Fragment, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';
import UploadZone from '../../Shared/UploadZone';
import { readSheetObjects } from '../../Shared/readSheet';
import { int } from '../../Shared/format';
import {
  CATEGORY_GROUP_LABEL,
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  REPORT_NUMERIC,
  buildStockReport,
  inputToUtc,
  parseStockMoves,
  reportRecords,
  utcToInput,
  type Category,
  type ParsedStock,
  type StockReportRow,
} from './productBalanceLogic';

const card = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm';
const input = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#C4A052]';
type Step = 1 | 2 | 3;

export default function ProductBalance() {
  const [step, setStep] = useState<Step>(1);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [stock, setStock] = useState<ParsedStock | null>(null);
  const [category, setCategory] = useState<Record<string, Category>>({});
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [report, setReport] = useState<{ rows: StockReportRow[]; label: string } | null>(null);

  const load = async (file: File) => {
    setError('');
    setReport(null);
    setFileName(file.name);
    try {
      const parsed = await parseStockMoves((await readSheetObjects(file)).raw);
      setStock(parsed);
      setCategory(parsed.locationCategory);
      setEnd(utcToInput(parsed.maxDate));
      setStart('');
      setWarehouse('');
    } catch (e: any) {
      setStock(null);
      setError(e?.message || 'Could not read the file');
    }
  };

  const warehouses = useMemo(() => (stock ? Object.keys(stock.locationCount).filter((l) => category[l] === 'warehouse').sort((a, b) => a.localeCompare(b)) : []), [stock, category]);
  const locations = useMemo(() => {
    if (!stock) return [];
    return Object.keys(stock.locationCount).sort((a, b) => CATEGORY_ORDER.indexOf(category[a]) - CATEGORY_ORDER.indexOf(category[b]) || a.localeCompare(b));
  }, [stock, category]);

  const generate = async () => {
    if (!stock) return;
    const endDate = inputToUtc(end);
    if (!endDate) {
      setError('Please select an end date and time');
      return;
    }
    setError('');
    const wh = warehouse && warehouses.includes(warehouse) ? warehouse : '';
    const rows = buildStockReport(stock.moves, category, { start: inputToUtc(start), end: endDate, warehouse: wh });
    setReport({ rows, label: `${start ? start.replace('T', ' ') : 'start of data'} → ${end.replace('T', ' ')}, ${wh || 'all warehouses'}` });
    const safe = (s: string) => (s || 'start').replace(/[^a-z0-9]+/gi, '-');
    await exportStyledExcel(reportRecords(rows), `stock_report_${safe(start)}_to_${safe(end)}${wh ? '_' + wh.replace(/[^a-z0-9]+/gi, '-') : ''}`, {
      sheetName: 'Stock Report',
      numericColumns: REPORT_NUMERIC,
    });
  };

  const tabBtn = (n: Step, label: string) => (
    <button
      key={n}
      type="button"
      disabled={n > 1 && !stock}
      onClick={() => setStep(n)}
      className={`rounded-xl px-4 py-2 text-sm font-bold transition-colors disabled:opacity-40 ${step === n ? 'bg-[#182E56] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
    >
      {n}. {label}
    </button>
  );

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {tabBtn(1, 'Upload')}
        {tabBtn(2, 'Identify Locations')}
        {tabBtn(3, 'Date & Report')}
      </div>

      {error && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          {error}
        </p>
      )}

      {step === 1 && (
        <section className={card}>
          <h2 className="mb-1 text-base font-black text-slate-900">Upload stock moves export</h2>
          <p className="mb-3 text-xs text-slate-400">Columns: Last Updated on, Reference, Move Line/From, Move Line/To, Product/ID, Product, Quantity.</p>
          <UploadZone accept=".xlsx,.xls" title="Drop the Excel file here or click to choose" fileName={fileName} onFile={load} />
          {stock && (
            <p className="mt-3 text-sm font-bold text-slate-500">
              Loaded {int(stock.moves.length)} moves across {int(stock.productCount)} products, from {stock.minDate.toLocaleString('en-GB', { timeZone: 'UTC' })} to {stock.maxDate.toLocaleString('en-GB', { timeZone: 'UTC' })}.
            </p>
          )}
          <div className="mt-4 flex justify-end">
            <button type="button" disabled={!stock} onClick={() => setStep(2)} className="rounded-xl bg-[#C4A052] px-4 py-2 text-sm font-bold text-[#0a0f1d] hover:brightness-95 disabled:opacity-50">
              Next: Identify Locations →
            </button>
          </div>
        </section>
      )}

      {step === 2 && stock && (
        <section className={card}>
          <h2 className="mb-3 text-base font-black text-slate-900">Classify locations</h2>
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full text-center">
              <thead>
                <tr>
                  <th>Location</th>
                  <th>Occurrences</th>
                  <th>Category</th>
                </tr>
              </thead>
              <tbody>
                {locations.map((loc, i) => (
                  <Fragment key={loc}>
                    {(i === 0 || category[locations[i - 1]] !== category[loc]) && (
                      <tr key={`g-${loc}`}>
                        <td colSpan={3} className="!bg-slate-50 text-left text-xs font-black uppercase tracking-wider text-slate-500">
                          {CATEGORY_GROUP_LABEL[category[loc]]}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td className="text-left">{loc || '(empty)'}</td>
                      <td>{int(stock.locationCount[loc])}</td>
                      <td>
                        <select value={category[loc]} onChange={(e) => setCategory((c) => ({ ...c, [loc]: e.target.value as Category }))} className={input}>
                          {CATEGORY_ORDER.map((c) => (
                            <option key={c} value={c}>
                              {CATEGORY_LABEL[c]}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-400">&quot;Warehouse&quot; is the reference point used to know if stock goes in or out.</p>
            <button type="button" onClick={() => setStep(3)} className="rounded-xl bg-[#C4A052] px-4 py-2 text-sm font-bold text-[#0a0f1d] hover:brightness-95">
              Next: Select date range →
            </button>
          </div>
        </section>
      )}

      {step === 3 && stock && (
        <section className={card}>
          <h2 className="mb-3 text-base font-black text-slate-900">Select date range</h2>
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-sm font-bold text-slate-700">
              From (leave empty for opening balance 0)
              <input type="datetime-local" step={1} value={start} onChange={(e) => setStart(e.target.value)} className={`${input} mt-1 block`} />
            </label>
            <label className="text-sm font-bold text-slate-700">
              To
              <input type="datetime-local" step={1} value={end} onChange={(e) => setEnd(e.target.value)} className={`${input} mt-1 block`} />
            </label>
            <label className="text-sm font-bold text-slate-700">
              Warehouse location
              <select value={warehouse} onChange={(e) => setWarehouse(e.target.value)} className={`${input} mt-1 block min-w-[200px]`}>
                <option value="">All warehouses (combined)</option>
                {warehouses.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={() => void generate()} className="inline-flex items-center gap-2 rounded-xl bg-[#182E56] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a0f1d]">
              <Download className="h-4 w-4" />
              Generate &amp; download report
            </button>
          </div>
          {report && (
            <p className="mt-4 text-sm font-bold text-slate-600">
              {int(report.rows.length)} products included in this report ({report.label}).
            </p>
          )}
        </section>
      )}
    </>
  );
}
