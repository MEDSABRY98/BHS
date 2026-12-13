'use client';

// Cheques: pick the Payments file, the cheque details are taken from each memo; fix any cell, then download the cheques file.

import { useState } from 'react';
import { Download } from 'lucide-react';
import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';
import UploadZone from '../../Shared/UploadZone';
import KpiRow from '../../Shared/KpiRow';
import { readFirstSheetText } from '../../Shared/readSheet';
import { int } from '../../Shared/format';
import { CHEQUE_HEADERS, chequeRecords, parseCheques, type ChequeRow } from './chequesLogic';

const FIELDS: (keyof ChequeRow)[] = ['owner', 'dateReceived', 'chqDate', 'chqNo', 'amount', 'receivedBy', 'note'];
const cell = 'w-full min-w-[110px] rounded-lg border border-transparent bg-transparent px-2 py-1 text-center text-sm outline-none focus:border-[#C4A052] focus:bg-white';

export default function Cheques() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<ChequeRow[]>([]);

  const load = async (file: File) => {
    setError('');
    setRows([]);
    setFileName(file.name);
    try {
      setRows(parseCheques(await readFirstSheetText(file)));
    } catch (e: any) {
      setError(e?.message || 'Could not read the file');
    }
  };

  const edit = (i: number, f: keyof ChequeRow, v: string) =>
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, [f]: v, flagged: f === 'chqNo' || f === 'receivedBy' ? r.flagged && !v.trim() : r.flagged } : r)));

  const flagged = rows.filter((r) => r.flagged || !r.chqNo.trim()).length;
  const total = rows.reduce((s, r) => s + (Number(String(r.amount).replace(/,/g, '')) || 0), 0);

  return (
    <>
      <UploadZone accept=".xlsx,.xls" title="Drop the Payments file here or click to choose" fileName={fileName} onFile={load} />
      {error && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <>
          <KpiRow
            items={[
              { label: 'Lines', value: int(rows.length) },
              { label: 'Read correctly', value: int(rows.length - flagged) },
              { label: 'Need a look', value: int(flagged) },
              { label: 'Total amount', value: total.toLocaleString('en-US', { maximumFractionDigits: 2 }) },
            ]}
          />
          <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-center">
                <thead>
                  <tr>
                    <th>#</th>
                    {CHEQUE_HEADERS.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className={r.flagged || !r.chqNo.trim() ? 'bg-amber-50' : ''}>
                      <td>{i + 1}</td>
                      {FIELDS.map((f) => (
                        <td key={f}>
                          <input className={cell} value={String(r[f])} onChange={(e) => edit(i, f, e.target.value)} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-400">Check the highlighted lines before downloading: the memo may be written in a different way.</p>
              <button
                type="button"
                onClick={() => void exportStyledExcel(chequeRecords(rows), 'Checks_Extracted', { sheetName: 'Cheques', numericColumns: ['Amount'] })}
                className="inline-flex items-center gap-2 rounded-xl bg-[#182E56] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#0a0f1d]"
              >
                <Download className="h-4 w-4" />
                Download cheques file
              </button>
            </div>
          </section>
        </>
      )}
    </>
  );
}
