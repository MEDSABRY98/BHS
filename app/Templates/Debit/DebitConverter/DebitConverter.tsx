'use client';

// Debit Converter: pick the journal items statement (and, if needed, the payments, customers and invoice changes files),
// then download the Debit file. Everything is done in the browser; nothing is saved.

import { useState } from 'react';
import { Download } from 'lucide-react';
import UploadZone from '../../Shared/UploadZone';
import KpiRow from '../../Shared/KpiRow';
import { readSheetRecords } from '../../Shared/readSheet';
import { downloadPlainExcel } from '../../Shared/plainExcel';
import { int } from '../../Shared/format';
import { convertDebit, type DebitResult } from './debitConverterLogic';

type Rows = Record<string, any>[];
const card = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm';
const Step = ({ n, title, optional }: { n: number; title: string; optional?: boolean }) => (
  <div className="mb-3">
    <h2 className="text-base font-black text-slate-900">
      {n}. {title} {optional && <span className="text-xs font-bold text-slate-400">— optional</span>}
    </h2>
  </div>
);

export default function DebitConverter() {
  const [journal, setJournal] = useState<{ name: string; rows: Rows } | null>(null);
  const [payments, setPayments] = useState<{ name: string; rows: Rows } | null>(null);
  const [contacts, setContacts] = useState<{ name: string; rows: Rows } | null>(null);
  const [invoiceMap, setInvoiceMap] = useState<{ name: string; rows: Rows } | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<DebitResult | null>(null);

  const pick = (set: (v: { name: string; rows: Rows }) => void) => async (file: File) => {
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
      setResult(convertDebit({ journal: journal.rows, payments: payments?.rows, contacts: contacts?.rows, invoiceMap: invoiceMap?.rows }));
    } catch (e: any) {
      setResult(null);
      setError(e?.message || 'Could not process the files');
    }
  };

  const warn = 'rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800';

  return (
    <>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section className={card}>
        <Step n={1} title="Journal items statement" />
        <UploadZone accept=".xlsx,.xls" title="Drop the statement here or click to choose" fileName={journal?.name ?? null} onFile={pick(setJournal)} />
      </section>
      <section className={card}>
        <Step n={2} title="Payments file" optional />
        <UploadZone accept=".xlsx,.xls" title="Drop the payments file here or click to choose" fileName={payments?.name ?? null} onFile={pick(setPayments)} />
      </section>
      <section className={card}>
        <Step n={3} title="Customers data file" optional />
        <UploadZone accept=".xlsx,.xls" title="Drop the customers file here or click to choose" fileName={contacts?.name ?? null} onFile={pick(setContacts)} />
      </section>
      <section className={card}>
        <Step n={4} title="Invoice numbers change file" optional />
        <UploadZone accept=".xlsx,.xls" title="Drop the changes file here or click to choose" fileName={invoiceMap?.name ?? null} onFile={pick(setInvoiceMap)} />
      </section>
      </div>

      <section className={card}>
        <Step n={5} title="Process and download" />
        <button
          type="button"
          disabled={!journal}
          onClick={run}
          className="rounded-xl bg-[#C4A052] px-4 py-2 text-sm font-bold text-[#0a0f1d] transition-colors hover:brightness-95 disabled:opacity-50"
        >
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
              { label: result.hasContacts ? 'Changed to ID' : 'With customer name', value: int(result.matched) },
              { label: 'Used the Date column', value: int(result.fallbackDate) },
              { label: 'Customers without ID', value: int(result.unmatchedNames.length) },
              { label: 'Invoice numbers changed', value: int(result.invoicesChanged) },
              { label: 'Payment dates added', value: int(result.payDates) },
            ]}
          />
          {result.hasContacts && result.unmatchedNames.length > 0 && <p className={warn}>Some customers of the statement are not in the customers file: their CUSTOMER NAME stays empty, the rest of the data is not affected.</p>}
          {result.paymentsNotFound > 0 && <p className={warn}>{result.paymentsNotFound} payments of the payments file have an entry number that is not in the statement (fine if the statement covers a shorter period).</p>}
          {result.unmatchedRules.length > 0 && <p className={warn}>{result.unmatchedRules.length} rows of the invoice changes file matched nothing in the statement.</p>}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void downloadPlainExcel(result.rows, 'Data', 'mix_DEBIT_converted')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#182E56] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#0a0f1d]"
            >
              <Download className="h-4 w-4" />
              Download the Debit file
            </button>
            {result.hasContacts && result.unmatchedNames.length > 0 && (
              <button
                type="button"
                onClick={() => void downloadPlainExcel(result.unmatchedNames.map((n) => ({ 'CUSTOMER NAME': n })), 'No ID', 'customers_without_ID')}
                className="inline-flex items-center gap-2 rounded-xl border border-[#182E56] px-4 py-2 text-sm font-bold text-[#182E56] transition-colors hover:bg-[#182E56] hover:text-white"
              >
                <Download className="h-4 w-4" />
                Download customers without ID ({result.unmatchedNames.length})
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}
