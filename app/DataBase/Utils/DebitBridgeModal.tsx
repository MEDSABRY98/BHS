'use client';

// Bridge to Templates → Debit Converter: pick the same files here, they are converted with the converter's own
// logic and uploaded straight to this table, with no Excel file to download and upload again.

import { useState } from 'react';
import { Check, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import { convertDebit, type DebitResult } from '@/app/Templates/Debit/DebitConverter/DebitConverterLogic';
import { readSheetRecords } from '@/app/Templates/Shared/ReadSheet';
import { downloadPlainExcel } from '@/app/Templates/Shared/PlainExcel';

type Slot = 'journal' | 'payments' | 'contacts' | 'invoiceMap';
type Picked = { name: string; rows: Record<string, any>[] };

/** what has to change so the table matches the file */
export type SyncPlan = {
  toInsert: any[];
  toDelete: string[];
  unchanged: number;
  stored: number;
  maxId: number;
};

const SLOTS: { id: Slot; title: string; optional?: boolean }[] = [
  { id: 'journal', title: 'Journal items statement' },
  { id: 'payments', title: 'Payments file', optional: true },
  { id: 'contacts', title: 'Customers data file', optional: true },
  { id: 'invoiceMap', title: 'Invoice numbers change file', optional: true },
];

export default function DebitBridgeModal({
  label,
  busy,
  progress,
  canDelete,
  onPlan,
  onApply,
  onClose,
}: {
  label: string;
  busy: boolean;
  progress: string;
  /** removing old rows needs the delete permission */
  canDelete: boolean;
  /** compares the rows with the table, writes nothing; null = a problem was already reported */
  onPlan: (rows: Record<string, unknown>[]) => Promise<SyncPlan | null>;
  /** resolves to true when the table matches the file */
  onApply: (plan: SyncPlan) => Promise<boolean>;
  onClose: () => void;
}) {
  const [files, setFiles] = useState<Partial<Record<Slot, Picked>>>({});
  const [result, setResult] = useState<DebitResult | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [plan, setPlan] = useState<SyncPlan | null>(null);

  // every new file converts again, so what is shown is always what will be uploaded
  const pick = async (slot: Slot, file: File) => {
    setError('');
    setResult(null);
    setPlan(null);
    setReading(true);
    const next = { ...files };
    try {
      next[slot] = { name: file.name, rows: await readSheetRecords(file) };
    } catch (e: any) {
      delete next[slot];
      setError(`${file.name}: ${e?.message || 'Could not read the file'}`);
    }
    setFiles(next);
    try {
      if (next.journal) {
        setResult(convertDebit({ journal: next.journal.rows, payments: next.payments?.rows, contacts: next.contacts?.rows, invoiceMap: next.invoiceMap?.rows }));
      }
    } catch (e: any) {
      setError(e?.message || 'Could not process the files');
    } finally {
      setReading(false);
    }
  };

  const upload = async () => {
    if (!result) return;
    if (!plan) {
      setPlan(await onPlan(result.rows));
      return;
    }
    if (await onApply(plan)) onClose();
    else setPlan(null); // the table may have changed: compare again
  };

  const locked = busy || reading;
  const nothingToDo = !!plan && !plan.toInsert.length && !plan.toDelete.length;
  const notAllowed = !!plan && plan.toDelete.length > 0 && !canDelete;
  // many removals usually mean a file of one company only
  const bigRemoval = !!plan && plan.toDelete.length > plan.stored * 0.2;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl animate-in zoom-in-95">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h3 className="text-xl font-black text-gray-900 tracking-tight">Convert &amp; Upload</h3>
            <p className="text-xs font-bold text-gray-400">Debit Converter → {label} DB</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} title="Close" aria-label="Close" className="p-2 rounded-xl text-gray-400 hover:bg-gray-100 disabled:opacity-40">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {SLOTS.map((s) => {
              const got = files[s.id];
              return (
                <label
                  key={s.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files[0];
                    if (f && !locked) void pick(s.id, f);
                  }}
                  className={`h-28 px-4 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center text-center transition-colors ${locked ? 'cursor-wait opacity-60' : 'cursor-pointer hover:border-[#C4A052]'} ${got ? 'border-[#C4A052] bg-[#C4A052]/5' : 'border-gray-200'}`}
                >
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    disabled={locked}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void pick(s.id, f);
                      e.target.value = '';
                    }}
                  />
                  {got ? <Check className="w-5 h-5 mb-2 text-[#C4A052]" /> : <FileSpreadsheet className="w-5 h-5 mb-2 text-gray-400" />}
                  <span className="text-sm font-black text-gray-900">{s.title}</span>
                  <span className="w-full truncate text-xs font-semibold text-gray-400">{got ? got.name : s.optional ? 'Optional' : 'Required'}</span>
                </label>
              );
            })}
          </div>

          {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}

          {result && (
            <>
              <div className="grid grid-cols-3 gap-4 text-center">
                {[
                  ['Lines', result.total],
                  ['Customers without ID', result.unmatchedNames.length],
                  ['Payment dates added', result.payDates],
                ].map(([text, value]) => (
                  <div key={text} className="rounded-2xl bg-gray-50 py-3">
                    <p className="text-lg font-black text-gray-900 tabular-nums">{Number(value).toLocaleString()}</p>
                    <p className="text-[11px] font-bold text-gray-400">{text}</p>
                  </div>
                ))}
              </div>
              {result.unmatchedNames.length > 0 && (
                <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
                  Their lines will be uploaded without a customer.{' '}
                  <button type="button" className="underline" onClick={() => void downloadPlainExcel(result.unmatchedNames.map((n) => ({ 'CUSTOMER NAME': n })), 'No ID', 'customers_without_ID')}>
                    Download the names
                  </button>
                </div>
              )}
              {result.paymentsNotFound > 0 && <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">{result.paymentsNotFound} payments have an entry number that is not in the statement.</p>}
              {result.unmatchedRules.length > 0 && <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">{result.unmatchedRules.length} rows of the invoice changes file matched nothing.</p>}
            </>
          )}

          {plan && (
            <div className="space-y-3 rounded-2xl border border-[#C4A052] p-4">
              <div className="grid grid-cols-3 gap-4 text-center">
                {[
                  ['Will be added', plan.toInsert.length],
                  ['Will be removed', plan.toDelete.length],
                  ['Unchanged', plan.unchanged],
                ].map(([text, value]) => (
                  <div key={text}>
                    <p className="text-lg font-black text-gray-900 tabular-nums">{Number(value).toLocaleString()}</p>
                    <p className="text-[11px] font-bold text-gray-400">{text}</p>
                  </div>
                ))}
              </div>
              {nothingToDo && <p className="text-center text-sm font-bold text-gray-600">The database already matches this file.</p>}
              {bigRemoval && <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">A large part of the database will be removed. Make sure the file includes all companies.</p>}
              {notAllowed && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">This update removes rows and you do not have the delete permission.</p>}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50">
          <button type="button" onClick={onClose} disabled={busy} className="h-11 rounded-xl border border-gray-200 bg-white text-sm font-bold text-gray-600 hover:bg-gray-100 disabled:opacity-50">
            Cancel
          </button>
          <button type="button" onClick={() => void upload()} disabled={!result || locked || nothingToDo || notAllowed} className="h-11 rounded-xl bg-black text-[#D4AF37] text-sm font-black flex items-center justify-center gap-2 disabled:opacity-50">
            {locked ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {progress || (plan ? 'Confirm update' : 'Upload to database')}
          </button>
        </div>
      </div>
    </div>
  );
}
