'use client';

// Sales Summary: pick the Invoices Statistics report and download a ready-to-import Excel file for each month
// (or all months in one ZIP). The file is read in the browser and is not saved anywhere.

import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { saveTrackedAs } from '@/app/Admin/Audit/TrackedDownload';
import UploadZone from '../../Shared/UploadZone';
import KpiRow from '../../Shared/KpiRow';
import { int } from '../../Shared/format';
import {
  DEFAULT_COST,
  DEFAULT_EXCLUDED,
  MONTH_FILE_TYPE,
  buildMonthFile,
  buildZip,
  groupByMonth,
  isZeroCost,
  parseExcluded,
  readSalesFile,
  type CostOverride,
  type SalesRow,
} from './salesSummaryLogic';

const COST_DECIMALS = 3;
const cardCls = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm';
const inputCls = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#C4A052]';

export default function SalesSummary() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<SalesRow[]>([]);
  const [override, setOverride] = useState<CostOverride>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState('');

  const load = async (file: File) => {
    setError('');
    setSaved('');
    setFileName(file.name);
    try {
      const data = await readSalesFile(file);
      setOverride({ ...DEFAULT_COST });
      setRows(data);
    } catch (e: any) {
      setRows([]);
      setError(e?.message || 'Could not read the file');
    }
  };

  const { byMonth, kept, removed } = useMemo(() => groupByMonth(rows, parseExcluded(DEFAULT_EXCLUDED)), [rows]);
  const months = useMemo(() => Object.keys(byMonth).sort().reverse(), [byMonth]);
  
  // products whose cost is zero in the report (a cost can be typed for each)
  const zeroProducts = useMemo(() => {
    const map = new Map<string, { name: string; lines: number }>();
    kept.filter(isZeroCost).forEach((r) => {
      const z = map.get(r.prod) || { name: r.name, lines: 0 };
      z.lines++;
      map.set(r.prod, z);
    });
    return [...map.entries()];
  }, [kept]);

  const zeroLeft = (list: SalesRow[]) => list.filter((r) => isZeroCost(r) && override[r.prod] == null).length;

  const setCost = (id: string, v: string) =>
    setOverride((o) => {
      const next = { ...o };
      if (v === '') delete next[id];
      else next[id] = Number(v);
      return next;
    });

  const save = async (name: string, blob: Blob, key: string) => {
    setBusy(key);
    try {
      saveTrackedAs(blob, name);
      setSaved('Saved: ' + name);
    } finally {
      setBusy(null);
    }
  };

  const downloadMonth = async (m: string) => {
    setBusy(m);
    try {
      const buf = await buildMonthFile(byMonth[m], COST_DECIMALS, override);
      await save(`Sales_Import_${m}.xlsx`, new Blob([buf], { type: MONTH_FILE_TYPE }), m);
    } catch (e: any) {
      setError(e?.message || 'Could not build the file');
      setBusy(null);
    }
  };

  const downloadAll = async () => {
    setBusy('zip');
    try {
      await save('Sales_Import_Months.zip', await buildZip(byMonth, COST_DECIMALS, override), 'zip');
    } catch (e: any) {
      setError(e?.message || 'Could not build the file');
      setBusy(null);
    }
  };

  return (
    <>
      <UploadZone accept=".xlsx" title="Drop the invoices report here or click to choose" fileName={fileName} onFile={load} />
      {error && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          {error}
        </p>
      )}

      {rows.length > 0 && (
        <>
          {zeroProducts.length > 0 && (
            <section className={cardCls}>
              <h2 className="mb-1 text-base font-black text-slate-900">Products with zero cost</h2>
              <p className="mb-3 text-xs text-slate-400">Enter a unit cost to replace the zero. Leave it empty to keep zero.</p>
              <div className="divide-y divide-slate-100">
                {zeroProducts.map(([id, z]) => (
                  <div key={id} className="flex flex-wrap items-center gap-3 py-2">
                    <div className="min-w-0 flex-1 basis-60 text-sm font-bold text-slate-800">
                      {z.name}{' '}
                      <code dir="ltr" className="text-xs font-normal text-slate-400">
                        {id} · {z.lines} lines
                      </code>
                    </div>
                    <input
                      type="number"
                      step="any"
                      dir="ltr"
                      aria-label={`Unit cost for product ${id}`}
                      value={override[id] ?? ''}
                      onChange={(e) => setCost(id, e.target.value)}
                      className={`${inputCls} !w-32`}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          <KpiRow
            items={[
              { label: 'lines ready', value: int(kept.length) },
              { label: 'invoices', value: int(new Set(kept.map((r) => r.move)).size) },
              { label: 'months', value: int(months.length) },
              { label: 'lines removed', value: int(removed) },
              { label: 'lines with zero cost', value: int(zeroLeft(kept)) },
            ]}
          />

          <section className={cardCls}>
            <div className="overflow-x-auto">
              <table className="w-full text-center">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Invoices</th>
                    <th>Lines</th>
                    <th>Total amount</th>
                    <th>Zero cost</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => {
                    const g = byMonth[m];
                    const z = zeroLeft(g);
                    return (
                      <tr key={m}>
                        <td dir="ltr">{m}</td>
                        <td>{int(new Set(g.map((r) => r.move)).size)}</td>
                        <td>{int(g.length)}</td>
                        <td>{g.reduce((s, r) => s + r.amt, 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}</td>
                        <td>{z ? <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-800">{z} lines</span> : 'None'}</td>
                        <td>
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void downloadMonth(m)}
                            className="inline-flex items-center gap-2 rounded-xl border border-[#182E56] px-3 py-1.5 text-xs font-bold text-[#182E56] transition-colors hover:bg-[#182E56] hover:text-white disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download Excel
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy !== null || months.length === 0}
                onClick={() => void downloadAll()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#182E56] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#0a0f1d] disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                Download all months (ZIP)
              </button>
              <span role="status" className="text-xs text-slate-400">
                {saved}
              </span>
            </div>
          </section>
        </>
      )}
    </>
  );
}
