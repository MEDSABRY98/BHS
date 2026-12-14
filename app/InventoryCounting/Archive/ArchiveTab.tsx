'use client';

import { useMemo, useState } from 'react';
import { Download, Loader2, Search } from 'lucide-react';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import { useICSession, useICTabRefresh } from '../Sessions/ICSessionContext';
import { fetchICSessionData } from '../Sessions/ICSessionsService';
import { formatICDate, inputCls } from '../Sessions/SessionBar';
import { PagerBar, usePaged } from '../Sessions/ICTableParts';
import { downloadArchiveExcel } from './ArchiveExcel';

/** Closed counts, newest first: name, warehouse, dates + Excel download (Total, Users and Records sheets). */
export default function ArchiveTab() {
  useICTabRefresh('archive');
  const { closedSessions, loading } = useICSession();
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return closedSessions
      .filter((s) => !q || `${s.name} ${s.warehouse} ${s.createdBy}`.toLowerCase().includes(q))
      .slice()
      .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
  }, [closedSessions, search]);
  const paged = usePaged(rows, search);

  const download = async (id: number) => {
    setError('');
    setDownloadingId(id);
    try {
      await downloadArchiveExcel(await fetchICSessionData(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not build the Excel file.');
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading && closedSessions.length === 0) return <TabLoader />;
  if (closedSessions.length === 0) {
    return <NoData title="No archived counts" message="A count appears here once it is closed." />;
  }

  return (
    <div className="space-y-5">
      {error && <div className="bg-red-50 border border-red-100 text-red-700 rounded-2xl px-5 py-4 text-sm font-bold">{error}</div>}

      <div className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] p-4">
        <div className="relative max-w-xl">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search count, warehouse or creator..." className={`${inputCls} pl-11`} />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-center">
            <thead>
              <tr className="text-xs font-bold text-white uppercase tracking-[0.1em] bg-slate-900">
                <th className="px-5 py-4">Count</th>
                <th className="px-4 py-4">Warehouse</th>
                <th className="px-4 py-4">Started</th>
                <th className="px-4 py-4">Closed</th>
                <th className="px-4 py-4">Created By</th>
                <th className="px-5 py-4 w-20">Excel</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <NoData isTable colSpan={6} title="No counts found" message="No archived count matches your search." />
              ) : (
                paged.pageRows.map((s) => (
                  <tr key={s.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-black text-slate-900">{s.name || `Session #${s.id}`}</td>
                    <td className="px-4 py-3 font-semibold text-slate-600">{s.warehouse || '-'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-500 whitespace-nowrap">{formatICDate(s.createdAt) || '-'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-500 whitespace-nowrap">{formatICDate(s.closedAt) || '-'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-600">{s.createdBy || '-'}</td>
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => void download(s.id)}
                        disabled={downloadingId !== null}
                        title="Download Excel"
                        aria-label="Download Excel"
                        className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-all active:scale-95 disabled:opacity-50"
                      >
                        {downloadingId === s.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PagerBar {...paged} noun="counts" />
      </div>
    </div>
  );
}
