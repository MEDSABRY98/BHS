'use client';

// Suppliers Analysis → Make Statement: upload an Excel with the lines of one or more suppliers and get a statement of
// account (PDF) for each supplier. Nothing is saved: it works from the file only.

import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, FileText, Loader2, Upload, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import NoData from '@/app/Components/DataState/NoDataTab';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { buildSupplierStatementDoc } from '../SuppliersTab/Statement/StatementPdfCore';
import { safeFileName, type SupplierStatementRow } from '../SuppliersTab/Statement/StatementData';

interface SupplierGroup {
  supplierName: string;
  rows: SupplierStatementRow[];
  totalDebit: number;
  totalCredit: number;
  balance: number; // credit − debit = what is payable to the supplier
}

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => Number(String(v ?? 0).replace(/,/g, '')) || 0;
const pad = (n: number) => String(n).padStart(2, '0');

/** Excel serial number, 31/12/2026, 2026-12-31 or a Date → '2026-12-31' (what the statement expects). */
function toIsoDate(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return Number.isNaN(d.getTime()) ? '' : `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const t = String(v).trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  return '';
}

/** "Bil0/2026/09/0025 PP-SS-26-1489" → number + reference (the rest of the text) when there is no REFERENCE column. */
function splitNumber(v: string): { number: string; reference: string } {
  const text = v.trim();
  const cut = text.search(/\s/);
  return cut < 0 ? { number: text, reference: '' } : { number: text.slice(0, cut), reference: text.slice(cut).trim() };
}

export default function SuppliersMakeStatementTab() {
  const [isUploading, setIsUploading] = useState(false);
  const [groups, setGroups] = useState<SupplierGroup[]>([]);
  const [busy, setBusy] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = () => {
    try {
      const ws = XLSX.utils.json_to_sheet([{ DATE: '01/01/2026', NUMBER: 'OB', REFERENCE: '', 'SUPPLIER NAME': 'Example Supplier', DEBIT: 0, CREDIT: 1000 }]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Template');
      XLSX.writeFile(wb, 'Suppliers_Make_Statement_Template.xlsx');
    } catch (err) {
      console.error(err);
      toast.error('Failed to download the template.');
    }
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target?.result, { type: 'binary', cellDates: true });
        const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]) as any[];
        const map = new Map<string, SupplierGroup>();
        for (const r of raw) {
          const name = String(r['SUPPLIER NAME'] ?? '').trim();
          if (!name) continue; // a row without a supplier is skipped
          const debit = round2(num(r['DEBIT']));
          const credit = round2(num(r['CREDIT']));
          const split = splitNumber(String(r['NUMBER'] ?? ''));
          const reference = String(r['REFERENCE'] ?? '').trim() || split.reference;
          let g = map.get(name);
          if (!g) {
            g = { supplierName: name, rows: [], totalDebit: 0, totalCredit: 0, balance: 0 };
            map.set(name, g);
          }
          g.rows.push({ date: toIsoDate(r['DATE']), number: split.number, reference, debit, credit, net: round2(credit - debit) });
          g.totalDebit += debit;
          g.totalCredit += credit;
          g.balance += credit - debit;
        }
        const list = Array.from(map.values());
        for (const g of list)
          g.rows.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, undefined, { numeric: true }));
        setGroups(list);
        if (list.length) toast.success(`${list.length} supplier${list.length > 1 ? 's' : ''} found.`);
        else toast.error('No rows with a SUPPLIER NAME were found in the file.');
      } catch (err) {
        console.error(err);
        toast.error('Failed to read the Excel file.');
      } finally {
        setIsUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      toast.error('Failed to read the file.');
      setIsUploading(false);
    };
    reader.readAsBinaryString(file);
  };

  const downloadPdf = async (g: SupplierGroup) => {
    setBusy(g.supplierName);
    try {
      const doc = await buildSupplierStatementDoc(g.supplierName, g.rows, addArabicFont);
      saveTrackedPdf(doc, `${safeFileName(g.supplierName)}_Statement.pdf`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate the PDF.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <h2 className="text-xl font-black text-black">Make Statement</h2>
        <div className="flex items-center gap-3">
          <button onClick={downloadTemplate} className="flex items-center justify-center w-10 h-10 bg-gray-50 hover:bg-gray-100 text-gray-700 rounded-xl transition-all border border-gray-200" title="Download Template">
            <Download className="w-5 h-5" />
          </button>
          <input ref={fileInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={onFile} />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="flex items-center justify-center w-10 h-10 bg-[#D4AF37] hover:bg-[#C5A030] text-white rounded-xl transition-all disabled:opacity-50 shadow-md"
            title="Upload Excel"
          >
            {isUploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <NoData title="NO STATEMENTS YET" message="Upload an Excel file to make the statements." />
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="text-sm font-black text-gray-600 uppercase tracking-widest">Found {groups.length} Suppliers</div>
            <button onClick={() => setGroups([])} className="flex items-center gap-2 text-xs font-bold text-red-500 hover:text-red-700 bg-red-50 px-3 py-1.5 rounded-lg transition-colors">
              <X className="w-3 h-3" />
              Clear Data
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {groups.map((g) => (
              <div key={g.supplierName} className="bg-white border border-gray-100 shadow-sm rounded-2xl p-5 hover:border-[#D4AF37] hover:shadow-md transition-all flex flex-col justify-between">
                <div>
                  <h3 className="font-black text-lg text-black truncate" title={g.supplierName}>
                    {g.supplierName}
                  </h3>
                  <div className="text-xs text-gray-500 font-bold mt-1">{g.rows.length} Transactions</div>
                  <div className="mt-4 space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-400 font-bold">Total Debit</span>
                      <span className="font-bold text-emerald-500">{money(g.totalDebit)} AED</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-400 font-bold">Total Credit</span>
                      <span className="font-bold text-red-500">{money(g.totalCredit)} AED</span>
                    </div>
                    <div className="flex justify-between text-sm pt-2 border-t border-gray-50 mt-2">
                      <span className="text-gray-600 font-black">Net Balance</span>
                      <span className={`font-black ${g.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{money(g.balance)} AED</span>
                    </div>
                  </div>
                </div>
                <div className="mt-6 pt-4 border-t border-gray-50">
                  <button
                    onClick={() => void downloadPdf(g)}
                    disabled={busy === g.supplierName}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-black hover:bg-gray-800 text-white rounded-xl font-bold text-xs transition-all disabled:opacity-50"
                  >
                    {busy === g.supplierName ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                    Download PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
