'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Trash2, Loader2, Search, FileText, FileSpreadsheet } from 'lucide-react';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import { toast } from '@/app/Components/Notification';
import { deleteTransfer, listTransfers } from '../Service/InventoryTransferService';
import { downloadInventoryTransferPDF } from '../Pdf/InventoryTransferPdf';
import { exportStyledExcel as exportInventoryTransferExcel } from '@/app/Components/Export/ExcelExport';
import type { TransferRecord } from '../Utils/InventoryTransferTypes';

export default function TransferArchiveTab({ refreshTrigger, canDelete }: { refreshTrigger: number; canDelete: boolean }) {
  const [rows, setRows] = useState<TransferRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [toDelete, setToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [excelId, setExcelId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await listTransfers());
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load transfers');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, refreshTrigger]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.transferId.toLowerCase().includes(q) || r.items.some((i) => i.name.toLowerCase().includes(q) || i.barcode.toLowerCase().includes(q)));
  }, [rows, search]);

  const download = async (r: TransferRecord) => {
    setDownloadingId(r.transferId);
    try {
      await downloadInventoryTransferPDF(r);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to create the PDF');
    } finally {
      setDownloadingId(null);
    }
  };

  const downloadExcel = async (r: TransferRecord) => {
    setExcelId(r.transferId);
    try {
      const data = r.items.map((it, i) => ({
        '#': i + 1,
        'Barcode': it.barcode,
        'Product Name': it.name,
        'Qty': it.qty,
      }));
      await exportInventoryTransferExcel(data, `${r.transferId}.xlsx`);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to create the Excel file');
    } finally {
      setExcelId(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setIsDeleting(true);
    try {
      await deleteTransfer(toDelete);
      setRows((prev) => prev.filter((r) => r.transferId !== toDelete));
      toast.success('Transfer deleted successfully');
      setToDelete(null);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to delete transfer');
    } finally {
      setIsDeleting(false);
    }
  };

  // first load: the loader alone, centered in the page (like the other modules)
  if (loading && rows.length === 0) return <TabLoader />;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Transfer Archive</h1>
          <p className="text-sm text-slate-500 font-medium">{rows.length} saved transfers</p>
        </div>
        <div className="relative w-72 max-w-full">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Transfer no., barcode or product"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <NoData title="No Transfers Found" message={search.trim() ? 'No transfer matches your search.' : 'Saved transfers will appear here.'} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {shown.map((r) => (
            <div
              key={r.transferId}
              className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm hover:shadow-md hover:border-slate-300/80 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 bg-black rounded-xl flex items-center justify-center text-[#D4AF37] shadow-sm">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 tracking-tight">{r.transferId}</h3>
                                      </div>
                </div>

              </div>

              <div className="pt-4 border-t border-slate-100 mt-5 flex gap-3">
                <button
                  onClick={() => downloadExcel(r)}
                  disabled={excelId === r.transferId}
                  title={`Download ${r.transferId}.xlsx`}
                  className="flex-1 py-3 px-2 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl transition-all active:scale-[0.98] cursor-pointer text-xs shadow-sm disabled:opacity-60 disabled:pointer-events-none"
                >
                  {excelId === r.transferId ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
                  Excel
                </button>
                <button
                  onClick={() => download(r)}
                  disabled={downloadingId === r.transferId}
                  title={`Download ${r.transferId}.pdf`}
                  className="flex-1 py-3 px-2 flex items-center justify-center gap-2 bg-black hover:bg-zinc-800 text-[#D4AF37] font-bold rounded-2xl transition-all active:scale-[0.98] cursor-pointer text-xs shadow-sm disabled:opacity-60 disabled:pointer-events-none"
                >
                  {downloadingId === r.transferId ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  PDF
                </button>
                {canDelete && (
                  <button
                    onClick={() => setToDelete(r.transferId)}
                    title="Delete"
                    className="flex-1 py-3 px-2 flex items-center justify-center gap-2 bg-red-50 hover:bg-red-100 text-red-600 font-bold rounded-2xl transition-all active:scale-[0.98] cursor-pointer text-xs"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {toDelete && (
        <div className="fixed inset-0 z-[600] flex items-center justify-center p-6 animate-in fade-in duration-200">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !isDeleting && setToDelete(null)} />
          <div className="bg-white rounded-[2.5rem] p-8 border border-slate-100/60 shadow-2xl relative w-full max-w-sm z-10 animate-in zoom-in-95 duration-200">
            <h4 className="text-xl font-black text-black">Confirm Deletion</h4>
            <p className="text-sm text-gray-500 font-bold mt-2 leading-relaxed">
              Are you sure you want to delete <strong className="text-black">{toDelete}</strong>? This action cannot be undone.
            </p>
            <div className="flex gap-4 mt-6">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setToDelete(null)}
                className="flex-1 py-3 bg-gray-50 text-gray-400 hover:bg-gray-100 rounded-2xl font-black text-xs uppercase tracking-widest transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDelete}
                className="flex-1 py-3 bg-red-500 text-white hover:bg-red-600 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-red-500/10 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
