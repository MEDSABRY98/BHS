'use client';

// Money Tracking table: one row per petty cash; pick its Transfer Request and its Voucher from the dropdowns (saved on pick).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import NiceSelect, { type NiceOption } from '@/app/Reports/Scheduled/Components/NiceSelect';
import { toast } from '@/app/Components/Notification';
import { listMoneyTracking, saveMoneyLink } from '../Service/MoneyTrackingService';
import type { TrackingData, TrackingRow } from '../Utils/MoneyTrackingTypes';

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
type Filter = 'all' | 'complete' | 'no-transfer' | 'no-voucher' | 'none';

export default function TrackingTab({ canEdit }: { canEdit: boolean }) {
  const [data, setData] = useState<TrackingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await listMoneyTracking());
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the data');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const transferOptions = useMemo<NiceOption[]>(
    () => [
      { value: '', label: '— None —' },
      ...(data?.transfers || []).map((t) => ({ value: t.no, label: t.no, hint: `${t.date} · ${money(t.amount)} ${t.currency}${t.beneficiary ? ` · ${t.beneficiary}` : ''}` })),
    ],
    [data],
  );
  const voucherOptions = useMemo<NiceOption[]>(
    () => [
      { value: '', label: '— None —' },
      ...(data?.vouchers || []).map((v) => ({ value: v.id, label: v.id, hint: `${v.type === 'IN' ? 'Cash In' : 'Cash Out'} · ${v.date} · ${money(v.amount)}${v.party ? ` · ${v.party}` : ''}` })),
    ],
    [data],
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.rows || []).filter((r) => {
      if (filter === 'complete' && !(r.transferNo && r.voucherId)) return false;
      if (filter === 'no-transfer' && r.transferNo) return false;
      if (filter === 'no-voucher' && r.voucherId) return false;
      if (filter === 'none' && (r.transferNo || r.voucherId)) return false;
      if (!q) return true;
      return [r.pettyCashId, r.employee, r.transferNo || '', r.voucherId || ''].some((x) => x.toLowerCase().includes(q));
    });
  }, [data, search, filter]);

  const change = async (row: TrackingRow, patch: Partial<Pick<TrackingRow, 'transferNo' | 'voucherId'>>) => {
    const next = { transferNo: row.transferNo, voucherId: row.voucherId, ...patch };
    const before = data;
    setData((d) => (d ? { ...d, rows: d.rows.map((r) => (r.pettyCashId === row.pettyCashId ? { ...r, ...next } : r)) } : d));
    setSaving(row.pettyCashId);
    try {
      await saveMoneyLink(row.pettyCashId, next.transferNo, next.voucherId);
    } catch (e: any) {
      setData(before);
      toast.error(e?.message || 'Could not save the link');
    } finally {
      setSaving(null);
    }
  };

  if (error && !data) return <TabFetchError message={error} onRetry={() => void load()} className="min-h-[60vh]" />;
  if (!data) return <TabLoader className="!min-h-[70vh] flex-1" />;

  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'complete', label: 'Complete' },
    { id: 'no-transfer', label: 'No transfer' },
    { id: 'no-voucher', label: 'No voucher' },
    { id: 'none', label: 'Nothing linked' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Money Tracking</h1>
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <div className="flex rounded-xl bg-white border border-slate-200 p-1 shadow-sm">
            {filters.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`px-3 h-8 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${filter === f.id ? 'bg-[#0a0f1d] text-[#D4AF37]' : 'text-slate-500 hover:bg-slate-50'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative sm:w-72">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reference or employee…"
              dir="auto"
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30"
            />
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <NoData title="NO PETTY CASH" message={data.rows.length ? undefined : 'No petty cash has been recorded yet.'} />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="bg-[#182E56] text-white text-[11px] uppercase tracking-wider">
                <th className="py-3.5 px-4 text-center w-32">Petty Cash</th>
                <th className="py-3.5 px-4 text-center">Employee</th>
                <th className="py-3.5 px-4 text-center w-28">Date</th>
                <th className="py-3.5 px-4 text-center w-32">Amount (AED)</th>
                <th className="py-3.5 px-4 text-center w-64">Transfer Request</th>
                <th className="py-3.5 px-4 text-center w-64">Voucher</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.pettyCashId} className={`hover:bg-slate-50/60 ${saving === r.pettyCashId ? 'opacity-70' : ''}`}>
                  <td className="py-2.5 px-4 text-center font-bold text-slate-900">{r.pettyCashId}</td>
                  <td className="py-2.5 px-4 text-center font-semibold text-slate-700" dir="auto">{r.employee || '-'}</td>
                  <td className="py-2.5 px-4 text-center text-slate-500">{r.date}</td>
                  <td className="py-2.5 px-4 text-center font-bold text-slate-800">{money(r.total)}</td>
                  <td className="py-2 px-3">
                    <NiceSelect value={r.transferNo || ''} options={transferOptions} disabled={!canEdit} size="sm" searchPlaceholder="Search transfer…" onChange={(v) => void change(r, { transferNo: v || null })} />
                  </td>
                  <td className="py-2 px-3">
                    <NiceSelect value={r.voucherId || ''} options={voucherOptions} disabled={!canEdit} size="sm" searchPlaceholder="Search voucher…" onChange={(v) => void change(r, { voucherId: v || null })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
