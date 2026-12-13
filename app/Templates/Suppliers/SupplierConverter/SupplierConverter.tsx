'use client';

// Supplier Converter: pick the journal items statement (and, if needed, the suppliers and invoice changes files),
// then download the Suppliers file. Everything is done in the browser; nothing is saved.

import { useState } from 'react';
import { Download } from 'lucide-react';
import UploadZone from '../../Shared/UploadZone';
import KpiRow from '../../Shared/KpiRow';
import { readSheetRecords } from '../../Shared/readSheet';
import { downloadPlainExcel } from '../../Shared/plainExcel';
import { int } from '../../Shared/format';
import { prepareSuppliers, type SupplierPrepResult } from './supplierConverterLogic';

type Rows = Record<string, any>[];
type Picked = { name: string; rows: Rows } | null;
const card = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm';
const warn = 'rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800';

function Step({ n, title, optional, note }: { n: number; title: string; optional?: boolean; note?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-base font-black text-slate-900">
        {n}. {title} {optional && <span className="text-xs font-bold text-slate-400">— optional</span>}
      </h2>
      {note && <p className="mt-1 text-xs text-slate-400">{note}</p>}
    </div>
  );
}

export default function SupplierConverter() {
  const [journal, setJournal] = useState<Picked>(null);
  const [contacts, setContacts] = useState<Picked>(null);
  const [invoiceMap, setInvoiceMap] = useState<Picked>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SupplierPrepResult | null>(null);

  const pick = (set: (v: Picked) => void) => async (file: File) => {
    setError('');
    setResult(null);
    try {
      set({ name: file.name, rows: await readSheetRecords(file) });
    } catch (e: any) {
      setError(`${file.name}: ${e?.message || 'Could not read the file'}`);
    }
  };

  const run = () => {
    if (!journal) return;
    setError('');
    try {
      setResult(prepareSuppliers({ journal: journal.rows, contacts: contacts?.rows, invoiceMap: invoiceMap?.rows }));
    } catch (e: any) {
      setResult(null);
      setError(e?.message || 'Could not process the files');
    }
  };

  return (
    <>
      <section className={card}>
        <Step n={1} title="Journal items statement" note="Columns: Invoice/Bill Date, Date, Number, Label, Partner, Debit, Credit, Residual Amount, Matching #." />
        <UploadZone accept=".xlsx,.xls" title="Drop the statement here or click to choose" fileName={journal?.name ?? null} onFile={pick(setJournal)} />
      </section>
      <section className={card}>
        <Step n={2} title="Suppliers data file" optional note="Supplier ID with Supplier Sub Name or Supplier Name. Without it the supplier name stays as text." />
        <UploadZone accept=".xlsx,.xls" title="Drop the suppliers file here or click to choose" fileName={contacts?.name ?? null} onFile={pick(setContacts)} />
      </section>
      <section className={card}>
        <Step n={3} title="Invoice numbers change file" optional note="Columns: Supplier Name, OLD INV, NEW INV. A line with the same supplier and invoice gets the NEW INV number." />
        <UploadZone accept=".xlsx,.xls" title="Drop the changes file here or click to choose" fileName={invoiceMap?.name ?? null} onFile={pick(setInvoiceMap)} />
      </section>
      <section className={card}>
        <Step n={4} title="Process and download" note="Order: invoice changes, then sort by supplier, date, invoice number, then the name becomes the ID." />
        <button type="button" disabled={!journal} onClick={run} className="rounded-xl bg-[#C4A052] px-4 py-2 text-sm font-bold text-[#0a0f1d] transition-colors hover:brightness-95 disabled:opacity-50">
          Prepare the file
        </button>
      </section>

      {error && (
        <p role="alert" className={warn}>
          {error}
        </p>
      )}

      {result && (
        <>
          <KpiRow
            items={[
              { label: 'Lines', value: int(result.total) },
              { label: result.hasContacts ? 'Changed to ID' : 'With supplier name', value: int(result.matched) },
              { label: 'Used the Date column', value: int(result.fallbackDate) },
              { label: 'Suppliers without ID', value: int(result.unmatchedNames.length) },
              { label: 'Invoice numbers changed', value: int(result.invoicesChanged) },
            ]}
          />
          {result.hasContacts && result.unmatchedNames.length > 0 && <p className={warn}>Some suppliers of the statement are not in the suppliers file: their SUPPLIER NAME stays empty, the rest of the data is not affected.</p>}
          {result.unmatchedRules.length > 0 && <p className={warn}>{result.unmatchedRules.length} rows of the invoice changes file matched nothing in the statement.</p>}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void downloadPlainExcel(result.rows, 'Data', 'mix_SUPPLIER_converted')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#182E56] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#0a0f1d]"
            >
              <Download className="h-4 w-4" />
              Download the Suppliers file
            </button>
            {result.hasContacts && result.unmatchedNames.length > 0 && (
              <button
                type="button"
                onClick={() => void downloadPlainExcel(result.unmatchedNames.map((n) => ({ 'SUPPLIER NAME': n })), 'Unmatched', 'suppliers_without_ID')}
                className="inline-flex items-center gap-2 rounded-xl border border-[#182E56] px-4 py-2 text-sm font-bold text-[#182E56] transition-colors hover:bg-[#182E56] hover:text-white"
              >
                <Download className="h-4 w-4" />
                Download suppliers without ID ({result.unmatchedNames.length})
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}
