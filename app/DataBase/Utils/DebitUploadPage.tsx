'use client';

import React, { useState, useEffect } from 'react';
import { Download, Upload, Trash2, AlertTriangle, Wand2 } from 'lucide-react';
import DebitBridgeModal, { type SyncPlan } from './DebitBridgeModal';
import * as XLSX from 'xlsx';
import { toast } from '@/app/Components/Notification';
import { deleteDebitData, deleteDebitRows, getDebitRowHashes, getDebitUploadContext, insertDebitChunk, rollbackDebitUpload } from '../Service/database_service';
import { chunkRows, diffByHash, resolveReferences, rowHash } from '../Utils/UploadBatch';
import { bhs_supabas } from '@/app/api/Supabase/secureDb';
import { exportStyledExcelTable as exportDatabaseExcelTable } from '@/app/Components/Export/ExcelExport';
import { downloadUploadIssuesReport } from '../Utils/ExcelUploadUtils';
import { useDatabaseRights } from '@/app/DataBase/Utils/useDatabaseRights';
import { DEBIT_SOURCE_LABELS, DEBIT_TABLES, type DebitSource } from '@/app/api/Supabase/debitSource';

/** Upload / wipe screen of one debit table: source ALL (All Data) or DXB (DXB Data). */
export default function DebitUploadPage({ source }: { source: DebitSource }) {
  const rights = useDatabaseRights();
  const label = DEBIT_SOURCE_LABELS[source];
  const [loading, setLoading] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [progress, setProgress] = useState('');
  const [isBridgeOpen, setIsBridgeOpen] = useState(false);

  useEffect(() => {
    fetchCount();
  }, []);

  const fetchCount = async () => {
    try {
      const { count, error } = await bhs_supabas
        .from(DEBIT_TABLES[source])
        .select('*', { count: 'exact', head: true });
      if (!error && count !== null) {
        setTotalCount(count);
      }
    } catch (e) {
      console.error(e);
    }
  };

  // PAYMENT DATE: when the cheque is actually collected (its due date); empty = same as DATE
  const COLUMNS = ['DATE', 'DUE DATE', 'PAYMENT DATE', 'NUMBER', 'CUSTOMER NAME', 'DEBIT', 'CREDIT', 'RESIDUAL AMOUNT', 'MATCHING'];

  const handleDownloadTemplate = async () => {
    const sampleRow = ['2026-06-12', '2026-07-12', '', 'INV-001', 'Sample Customer', 1000, 0, 1000, 'Matched'];
    await exportDatabaseExcelTable(COLUMNS, [sampleRow], source === 'ALL' ? 'All Data Database Template.xlsx' : 'DXB Data Database Template.xlsx', { columnWidth: 14 });
  };

  const handleDeleteAll = async () => {
    setLoading(true);
    try {
      const result = await deleteDebitData(source);
      if (result.success) {
        toast.success(result.message || 'Data deleted successfully');
        setIsDeleteModalOpen(false);
      } else {
        toast.error(result.error || 'Failed to delete data');
      }
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  const reportFailure = (message: string, details?: string) => {
    toast.error('Upload failed. Downloading error report...');
    const lines = [message];
    if (details) lines.push(...details.split('\n'));
    downloadUploadIssuesReport('Debit_Upload_Issues.txt', 'Debit Upload Error', [
      { heading: 'Error Details:', lines },
    ]);
  };

  /** cleans and checks the rows and gives each one its fingerprint; null = a problem was already reported */
  const prepareRows = async (input: any[]) => {
    // copies: the steps below change the rows, and the caller may send them again
    let data: any[] = input.map((row) => ({ ...row }));
      // Filter out completely empty rows
      data = data.filter((row: any) => {
        return row['CUSTOMER ID'] || row['CUSTOMER NAME'] || row['NUMBER'] || row['DEBIT'] || row['CREDIT'] || row['RESIDUAL AMOUNT'];
      });

      // Format dates correctly (DD/MM/YYYY -> YYYY-MM-DD)
      data = data.map((row: any) => {
        if (row['PAYMENT DATE'] === '') row['PAYMENT DATE'] = null;
        ['DATE', 'DUE DATE', 'PAYMENT DATE'].forEach(dateCol => {
           if (row[dateCol]) {
             if (typeof row[dateCol] === 'string') {
               // Match DD/MM/YYYY or DD-MM-YYYY
               const match = row[dateCol].match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
               if (match) {
                 const day = match[1].padStart(2, '0');
                 const month = match[2].padStart(2, '0');
                 const year = match[3];
                 row[dateCol] = `${year}-${month}-${day}`;
               }
             } else if (row[dateCol] instanceof Date) {
               // Convert JS Date object to YYYY-MM-DD string to avoid timezone offset issues
               const d = row[dateCol];
               const year = d.getFullYear();
               const month = String(d.getMonth() + 1).padStart(2, '0');
               const day = String(d.getDate()).padStart(2, '0');
               row[dateCol] = `${year}-${month}-${day}`;
             }
           }
        });
        return row;
      });
      
      // Ensure data is not empty
      if (data.length === 0) {
        toast.error('The uploaded file is empty.');
        return null;
      }

      setProgress('Checking...');
      const ctx = await getDebitUploadContext(source);
      if (!ctx.success) {
        reportFailure(ctx.error || 'Failed to prepare the upload');
        return null;
      }

      const invalid = resolveReferences(data, 'CUSTOMER ID', 'CUSTOMER NAME', ctx.customers);
      if (invalid.length > 0) {
        reportFailure(
          'Upload stopped! Some Customer Names/IDs do not exist in the Customers database.',
          `Invalid Entries:\n${invalid.join('\n')}`,
        );
        return null;
      }

      for (const row of data) row.ROW_HASH = await rowHash(row);
      return { data, maxId: ctx.maxId };
  };

  /** adds the rows in batches; on a failure the rows already added are removed again */
  const insertRows = async (data: any[], maxId: number): Promise<boolean> => {
      // timings are printed in the browser console (F12) so a slow step can be told apart
      const t0 = performance.now();
      const secs = (from: number) => ((performance.now() - from) / 1000).toFixed(1);
      const stamp = new Date().toISOString();
      const batches = chunkRows(data);
      let nextNumber = maxId + 1;
      let done = 0;
      try {
        // every batch has its own fixed R-numbers
        const starts: number[] = [];
        batches.forEach((b) => {
          starts.push(nextNumber);
          nextNumber += b.length;
        });
        // one 1500-row batch at a time (parallel batches fight over the same table), progress moves after every batch
        const WORKERS = 1;
        let cursor = 0;
        let failure = '';
        setProgress(`Uploading ${done.toLocaleString()} / ${data.length.toLocaleString()}`);
        const worker = async () => {
          while (!failure && cursor < batches.length) {
            const idx = cursor++;
            const tb = performance.now();
            try {
              const r = await insertDebitChunk(JSON.stringify(batches[idx]), starts[idx], stamp, source);
              if (!r.success) {
                if (!failure) failure = (r as any).error || 'Insert failed';
                return;
              }
              done += batches[idx].length;
              setProgress(`Uploading ${done.toLocaleString()} / ${data.length.toLocaleString()}`);
              console.info(`[Debit upload] batch ${idx + 1}/${batches.length}: ${secs(tb)}s, ${secs(t0)}s in total`);
            } catch (e: any) {
              if (!failure) failure = e?.message || 'Insert failed';
              return;
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(WORKERS, batches.length) }, worker));
        if (failure) throw new Error(failure);
        return true;
      } catch (err: any) {
        setProgress('Rolling back...');
        let rolledBack = false;
        try {
          rolledBack = (await rollbackDebitUpload(stamp, source)).success;
        } catch {
          rolledBack = false;
        }
        reportFailure(
          `${err?.message || 'Upload failed'} (stopped after ${done.toLocaleString()} of ${data.length.toLocaleString()} rows)`,
          rolledBack
            ? 'The rows already uploaded were removed, so the database is unchanged.'
            : 'WARNING: could not remove the rows already uploaded. Check the database before uploading again.',
        );
        return false;
      }
  };

  /** appends the file's rows to the table: used by the Excel upload */
  const uploadRows = async (input: any[]): Promise<boolean> => {
    setLoading(true);
    try {
      const prepared = await prepareRows(input);
      if (!prepared) return false;
      const ok = await insertRows(prepared.data, prepared.maxId);
      if (ok) {
        toast.success(`${prepared.data.length} rows inserted successfully.`);
        fetchCount();
      }
      return ok;
    } catch (error: any) {
      toast.error(error?.message || 'Upload failed');
      return false;
    } finally {
      setLoading(false);
      setProgress('');
    }
  };

  /** converter, step 1: what has to change so the table matches the file (nothing is written) */
  const planSync = async (input: any[]): Promise<SyncPlan | null> => {
    setLoading(true);
    try {
      const prepared = await prepareRows(input);
      if (!prepared) return null;
      setProgress('Comparing...');
      const stored = await getDebitRowHashes(source);
      if (!stored.success) {
        reportFailure(stored.error);
        return null;
      }
      return { ...diffByHash(prepared.data, stored.rows), stored: stored.rows.length, maxId: prepared.maxId };
    } catch (error: any) {
      toast.error(error?.message || 'Upload failed');
      return null;
    } finally {
      setLoading(false);
      setProgress('');
    }
  };

  /** converter, step 2: add the new rows first, then remove the old ones, so the table is never empty */
  const applySync = async (plan: SyncPlan): Promise<boolean> => {
    setLoading(true);
    try {
      if (plan.toInsert.length > 0 && !(await insertRows(plan.toInsert, plan.maxId))) return false;
      let removed = 0;
      for (const ids of chunkRows(plan.toDelete, 500)) {
        const r = await deleteDebitRows(ids, source);
        if (!r.success) {
          reportFailure(
            `${r.error} (removed ${removed.toLocaleString()} of ${plan.toDelete.length.toLocaleString()} old rows)`,
            'The new rows were added but some old rows are still there. Upload the same file again to finish.',
          );
          return false;
        }
        removed += ids.length;
        setProgress(`Removing old rows ${removed.toLocaleString()} / ${plan.toDelete.length.toLocaleString()}`);
      }
      toast.success(`Done: ${plan.toInsert.length.toLocaleString()} added, ${plan.toDelete.length.toLocaleString()} removed.`);
      return true;
    } catch (error: any) {
      toast.error(error?.message || 'Upload failed');
      return false;
    } finally {
      fetchCount();
      setLoading(false);
      setProgress('');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary', cellDates: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        
        // Parse excel to JSON
        const data = XLSX.utils.sheet_to_json(ws, { defval: null });
        
        await uploadRows(data);
      } catch (error: any) {
        toast.error('Error parsing file: ' + error.message);
      } finally {
        setLoading(false);
        e.target.value = ''; // Reset file input
      }
    };
    reader.readAsBinaryString(file);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-normal text-black tracking-tighter flex items-center gap-3">{label} DB <span className="text-lg font-black text-gray-600 bg-gray-100 px-4 py-1.5 rounded-full border border-gray-200">{totalCount.toLocaleString()}</span></h1>
        </div>
        {rights.canEdit && (
          <button
            type="button"
            onClick={() => setIsBridgeOpen(true)}
            disabled={loading}
            title="Convert & Upload (Debit Converter)"
            aria-label="Convert and upload"
            className="w-11 h-11 shrink-0 rounded-xl bg-black text-[#D4AF37] flex items-center justify-center shadow-lg hover:bg-gray-900 disabled:opacity-50 cursor-pointer"
          >
            <Wand2 className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-8">
        
        {/* Download Template Card */}
        <div className="group bg-white border border-gray-100 rounded-[2.5rem] p-8 transition-all duration-300 hover:shadow-2xl hover:shadow-black/5 hover:border-black/5 flex flex-col items-center text-center relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-gray-100 to-transparent rounded-bl-full -z-0 transition-transform group-hover:scale-110 opacity-50" />
          <div className="w-20 h-20 bg-gray-50 text-gray-800 rounded-3xl flex items-center justify-center mb-6 shadow-inner relative z-10 transition-transform group-hover:-translate-y-1">
            <Download className="w-10 h-10" />
          </div>
          <div className="flex-1 relative z-10">
            <h3 className="text-xl font-black text-gray-900 tracking-tight">Download Template</h3>
            <p className="text-sm font-medium text-gray-400 mt-3 leading-relaxed">
              Get an empty Excel file with the exact headers structured for the {label} table.
            </p>
          </div>
          <button
            onClick={handleDownloadTemplate}
            disabled={loading}
            className="mt-8 w-full py-4 bg-gray-100 text-gray-900 hover:bg-gray-200 rounded-2xl font-black text-xs uppercase tracking-widest transition-all disabled:opacity-50 flex items-center justify-center gap-2 relative z-10"
          >
            <Download className="w-4 h-4" />
            Download
          </button>
        </div>

        {/* Upload Excel Card */}
        {rights.canEdit && (
          <div className="group bg-white border border-gray-100 rounded-[2.5rem] p-8 transition-all duration-300 hover:shadow-2xl hover:shadow-[#D4AF37]/10 hover:border-[#D4AF37]/30 flex flex-col items-center text-center relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-[#D4AF37]/10 to-transparent rounded-bl-full -z-0 transition-transform group-hover:scale-110" />
            <div className="w-20 h-20 bg-[#D4AF37]/10 text-[#D4AF37] rounded-3xl flex items-center justify-center mb-6 shadow-inner relative z-10 transition-transform group-hover:-translate-y-1">
              <Upload className="w-10 h-10" />
            </div>
            <div className="flex-1 relative z-10">
              <h3 className="text-xl font-black text-gray-900 tracking-tight">Upload Data</h3>
              <p className="text-sm font-medium text-gray-400 mt-3 leading-relaxed">
                Upload the populated template. Your data will be validated and appended to the database.
              </p>
            </div>
            <div className="relative w-full mt-8 z-10">
              <input
                type="file"
                accept=".xlsx, .xls"
                onChange={handleFileUpload}
                disabled={loading}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-20"
              />
              <div className="w-full py-4 bg-black text-[#D4AF37] hover:bg-gray-900 rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl shadow-black/20 hover:shadow-2xl hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-2 pointer-events-none">
                <Upload className="w-4 h-4" />
                {progress || 'Select File'}
              </div>
            </div>
          </div>
        )}

        {/* Delete Data Card */}
        {rights.canDelete && (
          <div className="group bg-white border border-gray-100 rounded-[2.5rem] p-8 transition-all duration-300 hover:shadow-2xl hover:shadow-red-500/10 hover:border-red-100 flex flex-col items-center text-center relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-red-50 to-transparent rounded-bl-full -z-0 transition-transform group-hover:scale-110" />
            <div className="w-20 h-20 bg-red-50 text-red-500 rounded-3xl flex items-center justify-center mb-6 shadow-inner relative z-10 transition-transform group-hover:-translate-y-1">
              <Trash2 className="w-10 h-10" />
            </div>
            <div className="flex-1 relative z-10">
              <h3 className="text-xl font-black text-gray-900 tracking-tight">Wipe Database</h3>
              <p className="text-sm font-medium text-gray-400 mt-3 leading-relaxed">
                Permanently delete all records in the {label} table. This action cannot be undone.
              </p>
            </div>
            <button
              onClick={() => setIsDeleteModalOpen(true)}
              disabled={loading}
              className="mt-8 w-full py-4 bg-white text-red-500 border-2 border-red-50 hover:bg-red-50 rounded-2xl font-black text-xs uppercase tracking-widest transition-all disabled:opacity-50 flex items-center justify-center gap-2 relative z-10"
            >
              <AlertTriangle className="w-4 h-4" />
              Wipe Data
            </button>
          </div>
        )}

      </div>

      {isBridgeOpen && <DebitBridgeModal label={label} busy={loading} progress={progress} canDelete={rights.canDelete} onPlan={planSync} onApply={applySync} onClose={() => setIsBridgeOpen(false)} />}

      {/* Delete Confirmation Modal */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden shadow-xl animate-in zoom-in-95">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">Wipe Database</h3>
              <p className="text-gray-500 text-sm">
                Are you sure you want to delete ALL the {label} records? This action is permanent and cannot be undone.
              </p>
            </div>
            <div className="p-4 bg-gray-50 border-t border-gray-100 flex gap-3 justify-center w-full">
              <button
                type="button"
                onClick={() => setIsDeleteModalOpen(false)}
                className="flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-xl hover:bg-gray-50 transition-colors"
                disabled={loading}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteAll}
                className="flex-1 px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors flex items-center justify-center gap-2"
                disabled={loading}
              >
                {loading ? 'Deleting...' : 'Wipe Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
