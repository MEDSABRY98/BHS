'use client';

// Invoice Driver Name: pick the invoices file and the drivers' delivery reports; every invoice gets its driver by the
// invoice number. Drivers' names can be corrected before the Orders file is downloaded. Nothing is saved.

import { useMemo, useState } from 'react';
import { Download, Trash2, X } from 'lucide-react';
import { saveTrackedAs } from '@/app/Admin/Audit/TrackedDownload';
import UploadZone from '../../Shared/UploadZone';
import KpiRow from '../../Shared/KpiRow';
import { int } from '../../Shared/format';
import {
  buildDriverMap,
  buildOrderRows,
  buildOrdersFile,
  columnLetter,
  countDrivers,
  formatDay,
  readDriverFile,
  readInvoicesFile,
  type DriverFile,
  type InvoiceLine,
} from './invoiceDriverNameLogic';

const card = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm';

export default function InvoiceDriverName() {
  const [invoiceFile, setInvoiceFile] = useState<{ name: string; size: number } | null>(null);
  const [invoices, setInvoices] = useState<InvoiceLine[]>([]);
  const [driverFiles, setDriverFiles] = useState<DriverFile[]>([]);
  const [error, setError] = useState('');
  const [renames, setRenames] = useState<Map<string, string>>(new Map());
  const [editing, setEditing] = useState<Record<string, string> | null>(null);

  const rows = useMemo(() => buildOrderRows(invoices, buildDriverMap(driverFiles)), [invoices, driverFiles]);
  const matched = rows.filter((r) => r.hasDriver).length;
  const total = rows.reduce((s, r) => s + (r.amount || 0), 0);
  const dates = rows.map((r) => r.orderDate.getTime()).sort((a, b) => a - b);
  const range = rows.length ? (formatDay(new Date(dates[0])) === formatDay(new Date(dates[dates.length - 1])) ? formatDay(new Date(dates[0])) : `${formatDay(new Date(dates[0]))} → ${formatDay(new Date(dates[dates.length - 1]))}`) : '-';

  const loadInvoices = async (file: File) => {
    setError('');
    setInvoiceFile({ name: file.name, size: file.size });
    try {
      setInvoices(await readInvoicesFile(file));
    } catch (e: any) {
      setInvoices([]);
      setError(`${file.name}: ${e?.message || 'Could not read the file'}`);
    }
  };

  const addDriverFiles = async (files: File[]) => {
    for (const file of files) {
      try {
        const f = await readDriverFile(file);
        setDriverFiles((list) => [...list, f]);
      } catch (e: any) {
        setError(`${file.name}: ${e?.message || 'Could not read the file'}`);
      }
    }
  };

  const clearAll = () => {
    setInvoiceFile(null);
    setInvoices([]);
    setDriverFiles([]);
    setRenames(new Map());
    setError('');
  };

  const openEditor = () => {
    const names = [...new Set(rows.filter((r) => r.hasDriver).map((r) => r.driver))].sort((a, b) => a.localeCompare(b));
    setEditing(Object.fromEntries(names.map((n) => [n, renames.get(n) ?? n])));
  };

  const confirmExport = async () => {
    if (!editing) return;
    const next = new Map<string, string>();
    Object.entries(editing).forEach(([orig, val]) => next.set(orig, val.trim() || orig));
    setRenames(next);
    setEditing(null);
    try {
      const blob = await buildOrdersFile(rows, next);
      const now = new Date();
      saveTrackedAs(blob, `Orders_Template_${formatDay(now)}.xlsx`);
    } catch (e: any) {
      setError(e?.message || 'Could not build the file');
    }
  };

  return (
    <>
      <section className={card}>
        <h2 className="mb-1 text-base font-black text-slate-900">1. Invoices file</h2>
        <p className="mb-3 text-xs text-slate-400">One Odoo journal entries export: Invoice/Bill Date, Reference, Number, Invoice Partner Display Name, Total in Currency Signed.</p>
        <UploadZone accept=".xlsx,.xls" title="Drop the invoices file here or click to choose" fileName={invoiceFile ? `${invoiceFile.name} · ${invoices.length} invoices` : null} onFile={loadInvoices} />
      </section>

      <section className={card}>
        <h2 className="mb-1 text-base font-black text-slate-900">2. Drivers files (Daily Delivery Report)</h2>
        <p className="mb-3 text-xs text-slate-400">The driver name is taken by the invoice number. You can add more than one file.</p>
        <MultiUpload onFiles={addDriverFiles} />
        <div className="mt-3 space-y-2">
          {driverFiles.map((f, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3">
              <div className="min-w-0 flex-1 basis-60">
                <div className="truncate text-sm font-bold text-slate-800">{f.name}</div>
                <div className="text-xs text-slate-400">{f.error ? f.error : `${countDrivers(f)} drivers found`}</div>
              </div>
              {!f.error && (
                <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
                  Driver column
                  <select
                    value={f.driverCol}
                    onChange={(e) => setDriverFiles((list) => list.map((x, k) => (k === idx ? { ...x, driverCol: Number(e.target.value) } : x)))}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                  >
                    {f.headers.map((h, i) => (
                      <option key={i} value={i + 1}>
                        {columnLetter(i + 1)} — {h}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button type="button" title="Remove" onClick={() => setDriverFiles((list) => list.filter((_, k) => k !== idx))} className="text-slate-400 hover:text-red-600">
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          {error}
        </p>
      )}

      <section className={card}>
        <h2 className="mb-3 text-base font-black text-slate-900">3. Download</h2>
        <KpiRow
          items={[
            { label: 'Invoices', value: int(rows.length) },
            { label: 'With a driver', value: int(matched) },
            { label: 'Without a driver', value: int(rows.length - matched) },
            { label: 'Dates', value: range },
            { label: 'Total (AED)', value: total.toLocaleString('en-US', { maximumFractionDigits: 2 }) },
          ]}
        />
        <p className="mt-3 text-xs text-slate-400">Invoices without a matching driver are shaded red in the downloaded file.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled={rows.length === 0} onClick={openEditor} className="inline-flex items-center gap-2 rounded-xl bg-[#182E56] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#0a0f1d] disabled:opacity-50">
            <Download className="h-4 w-4" />
            Download Orders file
          </button>
          <button type="button" onClick={clearAll} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-50">
            <Trash2 className="h-4 w-4" />
            Clear all
          </button>
        </div>
      </section>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditing(null)}>
          <div className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-3xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-slate-100 p-5">
              <h3 className="text-lg font-black text-slate-900">Edit drivers names</h3>
              <p className="text-xs text-slate-400">The new name is used for every invoice of that driver in the file.</p>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-5">
              {Object.keys(editing).length === 0 ? (
                <p className="text-sm text-slate-400">No matching drivers in this batch.</p>
              ) : (
                Object.entries(editing).map(([orig, val]) => (
                  <div key={orig} className="grid grid-cols-2 items-center gap-3">
                    <span className="truncate text-sm font-bold text-slate-700">{orig}</span>
                    <input value={val} onChange={(e) => setEditing((m) => (m ? { ...m, [orig]: e.target.value } : m))} className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#C4A052]" />
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-end gap-3 border-t border-slate-100 p-4">
              <button type="button" onClick={() => setEditing(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">
                Cancel
              </button>
              <button type="button" onClick={() => void confirmExport()} className="rounded-xl bg-[#182E56] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a0f1d]">
                Confirm and download
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** a file box that takes several files at once */
function MultiUpload({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFiles(Array.from(e.dataTransfer.files).filter((f) => /\.xlsx?$/i.test(f.name)));
      }}
      className={`block cursor-pointer rounded-3xl border-2 border-dashed px-6 py-8 text-center text-sm font-black text-slate-900 transition-colors ${over ? 'border-[#C4A052] bg-[#C4A052]/10' : 'border-slate-300 bg-white hover:border-[#C4A052]'}`}
    >
      Drop the delivery reports here or click to choose (more than one file is fine)
      <input
        type="file"
        multiple
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          onFiles(Array.from(e.target.files || []));
          e.target.value = '';
        }}
      />
    </label>
  );
}
