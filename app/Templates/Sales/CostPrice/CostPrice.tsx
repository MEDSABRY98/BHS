'use client';

// Cost & Price: pick the Odoo analytic lines export, process it and download the merged file
// (one line per journal entry and product: unit cost, unit price, margin) or only the lines with a missing cost or revenue.

import { useState } from 'react';
import { Download } from 'lucide-react';
import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';
import UploadZone from '../../Shared/UploadZone';
import KpiRow from '../../Shared/KpiRow';
import { readSheetObjects } from '../../Shared/readSheet';
import { int } from '../../Shared/format';
import { fullRecords, missingRecords, processCostPrice, type CostPriceResult } from './costPriceLogic';

const card = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm';
const btn = 'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-colors disabled:opacity-50';

export default function CostPrice() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [data, setData] = useState<{ raw: Record<string, any>[]; display: Record<string, any>[] } | null>(null);
  const [exclude, setExclude] = useState('');
  const [nearest, setNearest] = useState(false);
  const [result, setResult] = useState<CostPriceResult | null>(null);

  const load = async (file: File) => {
    setError('');
    setResult(null);
    setFileName(file.name);
    try {
      setData(await readSheetObjects(file));
    } catch (e: any) {
      setData(null);
      setError(e?.message || 'Could not read the file');
    }
  };

  const run = () => {
    if (!data) return;
    setError('');
    try {
      setResult(
        processCostPrice(data.raw, data.display, {
          excludePrefixes: exclude.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
          useNearestCost: nearest,
        }),
      );
    } catch (e: any) {
      setResult(null);
      setError(e?.message || 'Could not process the file');
    }
  };

  const numeric = ['Quantity', 'Unit Cost', 'Unit Price', 'Margin/Unit', 'Margin %'];

  return (
    <>
      <section className={card}>
        <UploadZone accept=".xlsx,.xls" title="Drop the Excel file here or click to choose" fileName={fileName} onFile={load} />
        <p className="mt-3 text-xs text-slate-400">Columns needed: Journal Entry, Financial Account, Product/ID, Quantity, Amount.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-bold text-slate-700">Leave out lines whose Journal Entry starts with (separate with commas)</label>
            <input
              dir="ltr"
              value={exclude}
              onChange={(e) => setExclude(e.target.value)}
              placeholder="e.g. STJ, MISC"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#C4A052]"
            />
          </div>
          <label className="flex items-start gap-2 text-sm font-bold text-slate-700">
            <input type="checkbox" checked={nearest} onChange={(e) => setNearest(e.target.checked)} className="mt-1 h-4 w-4" />
            If a product has no cost, use the cost of the nearest date of the same Product/ID (the revenue is not affected)
          </label>
        </div>
        <button type="button" disabled={!data} onClick={run} className={`${btn} mt-4 bg-[#C4A052] text-[#0a0f1d] hover:brightness-95`}>
          Process file
        </button>
      </section>

      {error && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          {error}
        </p>
      )}

      {result && (
        <>
          <KpiRow
            items={[
              { label: 'Lines before merge', value: int(result.rowsIn) },
              { label: 'Lines after merge', value: int(result.rows.length) },
              { label: 'With cost and price', value: int(result.both) },
              { label: 'Missing cost or price', value: int(result.missing) },
              { label: 'Skipped (unknown account)', value: int(result.unmatchedTotal) },
              { label: 'Left out (Journal Entry)', value: int(result.excluded) },
            ]}
          />
          <div className="flex flex-wrap gap-3">
            <button type="button" className={`${btn} bg-[#182E56] text-white hover:bg-[#0a0f1d]`} onClick={() => void exportStyledExcel(fullRecords(result.rows), 'Unit_Cost_Price_Merged', { sheetName: 'Unit Cost Price', numericColumns: numeric })}>
              <Download className="h-4 w-4" />
              Download full file
            </button>
            <button
              type="button"
              disabled={result.missing === 0 && !result.rows.some((r) => r.unitCost == null || r.unitPrice == null)}
              className={`${btn} border border-[#182E56] text-[#182E56] hover:bg-[#182E56] hover:text-white`}
              onClick={() => void exportStyledExcel(missingRecords(result.rows), 'Rows_Missing_Cost_Or_Price', { sheetName: 'Missing Rows', numericColumns: ['Quantity', 'Unit Cost', 'Unit Price'] })}
            >
              <Download className="h-4 w-4" />
              Download only lines missing cost or revenue
            </button>
          </div>
          {result.unmatched.length > 0 && (
            <section className={card}>
              <h2 className="mb-1 text-base font-black text-slate-900">Financial accounts not recognised</h2>
              <p className="mb-3 text-xs text-slate-400">These accounts have neither &quot;cogs&quot; nor &quot;revenue&quot; in their name, so their lines were skipped.</p>
              <div className="max-h-[260px] overflow-auto">
                <table className="w-full text-center">
                  <thead>
                    <tr>
                      <th>Financial Account</th>
                      <th>Lines</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.unmatched.map(([acc, n]) => (
                      <tr key={acc}>
                        <td>{acc || '(empty)'}</td>
                        <td>{int(n)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
