'use client';

// Purchase Details: pick a raw Odoo export and download it in the Purchase Details layout.
// The file is read in the browser and is not saved anywhere.

import { useState } from 'react';
import { Download } from 'lucide-react';
import UploadZone from '../../Shared/UploadZone';
import { readFirstSheet } from '../../Shared/readSheet';
import { downloadPlainExcel } from '../../Shared/plainExcel';
import { parsePurchase, toPurchaseDetails, type PurchaseRow } from './purchaseSummaryLogic';

export default function PurchaseSummary() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<PurchaseRow[]>([]);

  const load = async (file: File) => {
    setError('');
    setRows([]);
    setFileName(file.name);
    try {
      setRows(parsePurchase(await readFirstSheet(file)));
    } catch (e: any) {
      setError(e?.message || 'Could not read the file');
    }
  };

  const download = async () => {
    const dates = rows.map((r) => r.date).filter(Boolean).sort();
    try {
      await downloadPlainExcel(toPurchaseDetails(rows), 'Data', `Purchase Details ${dates[0] || ''} to ${dates[dates.length - 1] || ''}`);
    } catch {
      setError('Could not create the Excel file');
    }
  };

  return (
    <>
      <UploadZone accept=".xlsx,.xls,.csv" title="Drop the Odoo export here or click to choose" fileName={fileName} onFile={load} />
      {error && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          {error}
        </p>
      )}

      {rows.length > 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={download}
            className="flex items-center gap-2 rounded-xl bg-[#182E56] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#0a0f1d]"
          >
            <Download className="h-4 w-4" />
            Download Purchase Details
          </button>
        </div>
      )}
    </>
  );
}
