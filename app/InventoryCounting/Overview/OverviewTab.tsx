'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Archive, ClipboardList, Download, FileSpreadsheet, Layers, Loader2, PackageSearch, Settings2, Trash2, User, Users, type LucideIcon } from 'lucide-react';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { exportStyledExcelTable } from '@/app/Components/Export/ExcelExport';
import { useModuleRights } from '@/app/Components/Auth/UseModuleRights';
import { useLiveCurrentUser } from '@/app/Components/Auth/AppSessionProvider';
import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import SessionsPanel from '../Sessions/SessionsPanel';
import LotsStockTab from '../LotsStock/LotsStockTab';
import { downloadArchiveExcel } from './ArchiveExcel';
import { useICSession, useICTabRefresh } from '../Sessions/ICSessionContext';
import { deleteICSession, fetchICSessionData, type ICSession } from '../Sessions/ICSessionsService';
import { ModernSelect, btnCls, formatICDate, formatQty } from '../Sessions/SessionBar';
import { isCountingTabAllowed } from '../Utils/Sidebar';

const cardCls = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';
// same three tones as the Lots Stock buttons
const darkBtn = `${btnCls} bg-[#0f0f0f] text-[#D4AF37] hover:bg-black shadow-lg hover:shadow-xl`;
const greyBtn = `${btnCls} bg-slate-100 text-slate-700 hover:bg-slate-200`;
const redBtn = `${btnCls} bg-red-600 text-white hover:bg-red-700`;

function SectionHeader({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center text-center">
      <div className="w-11 h-11 bg-gradient-to-br from-[#D4AF37] to-[#B8860B] rounded-2xl flex items-center justify-center mb-3 shadow-lg shadow-[#D4AF37]/30">
        <Icon className="w-5 h-5 text-white" />
      </div>
      <h2 className="text-lg font-black text-slate-900">{title}</h2>
      <p className="text-xs font-bold text-slate-400 mt-1">{hint}</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-slate-50 rounded-2xl px-4 py-3 text-center">
      <div className="text-xl font-black text-slate-900">{value}</div>
      <div className="text-[11px] font-black text-slate-400 uppercase tracking-widest">{label}</div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm font-bold text-slate-400 text-center m-auto">{children}</p>;
}

/** Total Count, Users, Lots Stock and Archive as tabs in one row. Each one keeps its own permission. */
export default function OverviewTab({ active = true }: { active?: boolean }) {
  useICTabRefresh('overview');
  const rights = useModuleRights('inventory-counting');
  const { sessions, closedSessions, selectedId, setSelectedId, data, loading, error, refresh } = useICSession();
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [toDelete, setToDelete] = useState<ICSession | null>(null);

  const showTotal = isCountingTabAllowed('total_count');
  const showUsers = isCountingTabAllowed('user_comparison');
  const showStock = isCountingTabAllowed('lots_stock');
  const showArchive = isCountingTabAllowed('archive');

  const showSessions = isAdminRole(useLiveCurrentUser(), 'inventory-counting');

  const tabs = [
    { key: 'sessions', label: 'Sessions', icon: Settings2, show: showSessions },
    { key: 'total', label: 'Total Count', icon: Layers, show: showTotal },
    { key: 'users', label: 'Users', icon: Users, show: showUsers },
    { key: 'stock', label: 'Lots Stock', icon: PackageSearch, show: showStock },
    { key: 'archive', label: 'Archive', icon: Archive, show: showArchive },
  ].filter((t) => t.show);
  const [tab, setTab] = useState('total');
  const current = tabs.some((t) => t.key === tab) ? tab : (tabs.find((t) => t.key !== 'sessions') ?? tabs[0])?.key;

  const lots = data?.lots ?? [];
  const totals = useMemo(
    () => ({
      counted: lots.filter((r) => r.counted !== 0).length,
      diffs: lots.filter((r) => r.variance !== 0).length,
      notCounted: lots.filter((r) => r.counted === 0 && r.expected !== 0).length,
      net: lots.reduce((s, r) => s + r.variance, 0),
    }),
    [lots],
  );

  // qty per lot per user
  const { users, byLot } = useMemo(() => {
    const byLot = new Map<number, Map<string, number>>();
    const names = new Set<string>();
    for (const e of data?.entries ?? []) {
      names.add(e.userName);
      const m = byLot.get(e.lotId) ?? new Map<string, number>();
      m.set(e.userName, (m.get(e.userName) ?? 0) + e.qty);
      byLot.set(e.lotId, m);
    }
    return { users: Array.from(names).sort((a, b) => a.localeCompare(b)), byLot };
  }, [data]);

  const run = async (key: string, job: () => Promise<unknown>) => {
    setActionError('');
    setBusy(key);
    try {
      await job();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy('');
    }
  };

  const sessionName = data?.session.name || 'Session';

  const exportTotal = async () =>
    exportStyledExcelTable(
      ['Product ID', 'Barcode', 'Product Name', 'Lot Number', 'Expiry Date', 'Expected', 'Counted', 'Variance'],
      lots.map((r) => [r.productId, r.barcode, r.productName, r.lotNumber, r.expiryDate, r.expected, r.counted, r.variance]),
      `Total_Count_${sessionName}.xlsx`,
      { sheetName: 'Total Count', numericColumns: ['Expected', 'Counted', 'Variance'], numericDecimalPlaces: 0, highlightNegativeInColumns: ['Variance'] },
    );

  /** One user's file (only the lots he counted), or all users side by side when `user` is empty. */
  const exportUsers = async (user: string) => {
    const rows = lots.filter((l) => (user ? byLot.get(l.lotId)?.has(user) : byLot.has(l.lotId)));
    return exportStyledExcelTable(
      ['Product ID', 'Barcode', 'Product Name', 'Lot Number', 'Expiry Date', ...users, 'Expected', 'Counted', 'Variance'],
      rows.map((l) => [
        l.productId, l.barcode, l.productName, l.lotNumber, l.expiryDate,
        ...users.map((u) => byLot.get(l.lotId)?.get(u) ?? 0),
        l.expected, l.counted, l.variance,
      ]),
      `User_Comparison_${user ? `${user}_` : ''}${sessionName}.xlsx`,
      { sheetName: 'User Comparison', numericColumns: [...users, 'Expected', 'Counted', 'Variance'], numericDecimalPlaces: 0, highlightNegativeInColumns: ['Variance'] },
    );
  };

  const confirmDelete = () => {
    const s = toDelete;
    if (!s) return;
    setToDelete(null);
    void run(`del-${s.id}`, async () => {
      await deleteICSession(s.id);
      await refresh();
    });
  };

  const archive = useMemo(
    () => closedSessions.slice().sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))),
    [closedSessions],
  );

  const spinner = <Loader2 className="w-4 h-4 animate-spin" />;

  return (
    <div className="space-y-6">
      {actionError && (
        <div className="bg-red-50 border border-red-100 text-red-700 rounded-2xl px-5 py-4 text-sm font-bold">{actionError}</div>
      )}
      {error && <TabFetchError message={error} onRetry={() => void refresh()} />}

      {tabs.length > 1 && (
        <div role="tablist" className={`${cardCls} grid grid-cols-2 md:grid-flow-col md:auto-cols-fr md:grid-cols-none gap-2 p-2`}>
          {tabs.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={current === key}
              onClick={() => setTab(key)}
              className={`${btnCls} justify-center !py-3 ${current === key ? 'bg-[#0f0f0f] text-[#D4AF37] shadow-lg' : 'text-slate-500 hover:bg-slate-100'}`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      )}

      {(current === 'total' || current === 'users') && sessions.length > 0 && (
        <div className="flex justify-center">
          <ModernSelect
            className="w-full max-w-md"
            icon={ClipboardList}
            value={selectedId != null ? String(selectedId) : ''}
            onChange={(v) => setSelectedId(Number(v))}
            options={sessions.map((s) => ({
              value: String(s.id),
              label: s.name || `Session #${s.id}`,
              hint: [s.warehouse, formatICDate(s.createdAt)].filter(Boolean).join('  ·  '),
              dot: true,
            }))}
          />
        </div>
      )}

      <div>
        {current === 'sessions' && <SessionsPanel />}

        {current === 'total' && (
          <section className={`${cardCls} min-h-80 flex flex-col p-8 gap-6`}>
            <SectionHeader icon={Layers} title="Total Count" hint="Expected vs counted, per lot" />
            {!data ? (
              <Empty>{loading ? 'Loading...' : 'No open count. An admin opens one from the Sessions tab.'}</Empty>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-auto">
                  <Stat label="Counted" value={`${totals.counted.toLocaleString()} / ${lots.length.toLocaleString()}`} />
                  <Stat label="Differences" value={totals.diffs.toLocaleString()} />
                  <Stat label="Not Counted" value={totals.notCounted.toLocaleString()} />
                  <Stat label="Net Variance" value={`${totals.net > 0 ? '+' : ''}${formatQty(totals.net)}`} />
                </div>
                <div className="flex justify-center">
                  <button type="button" className={`${darkBtn} w-44`} disabled={busy !== '' || loading || !lots.length} onClick={() => void run('total', exportTotal)}>
                    {busy === 'total' ? spinner : <FileSpreadsheet className="w-4 h-4" />} Excel
                  </button>
                </div>
              </>
            )}
          </section>
        )}

        {current === 'users' && (
          <section className={`${cardCls} min-h-80 flex flex-col p-8 gap-6`}>
            <SectionHeader icon={Users} title="Users" hint="Click a name to download that user's Excel" />
            {users.length === 0 ? (
              <Empty>{loading ? 'Loading...' : 'Nobody counted yet.'}</Empty>
            ) : (
              <>
                <div className="flex flex-wrap justify-center gap-3 mt-auto">
                  {users.map((u) => (
                    <button key={u} type="button" className={greyBtn} disabled={busy !== '' || loading} onClick={() => void run(`user-${u}`, () => exportUsers(u))}>
                      {busy === `user-${u}` ? spinner : <User className="w-4 h-4" />} {u}
                    </button>
                  ))}
                </div>
                <div className="flex justify-center">
                  <button type="button" className={`${darkBtn} w-44`} disabled={busy !== '' || loading} onClick={() => void run('users', () => exportUsers(''))}>
                    {busy === 'users' ? spinner : <FileSpreadsheet className="w-4 h-4" />} All Users
                  </button>
                </div>
              </>
            )}
          </section>
        )}

        {/* stays mounted so its numbers and any upload errors survive a tab change */}
        {showStock && (
          <div className={current === 'stock' ? 'grid min-h-80' : 'hidden'}>
            <LotsStockTab active={active} />
          </div>
        )}

        {current === 'archive' && (
          <section className={`${cardCls} min-h-80 flex flex-col p-8 gap-6`}>
            <SectionHeader icon={Archive} title="Archive" hint="Closed counts" />
            {archive.length === 0 ? (
              <Empty>A count appears here once it is closed.</Empty>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 max-h-[60vh] overflow-y-auto">
                {archive.map((s) => (
                  <div key={s.id} className="bg-slate-50 rounded-2xl p-4 flex flex-col gap-3">
                    <div className="min-w-0">
                      <div className="font-black text-slate-900 truncate">{s.name || `Session #${s.id}`}</div>
                      <div className="text-xs font-semibold text-slate-500 truncate">{[s.warehouse, s.createdBy].filter(Boolean).join('  ·  ') || '-'}</div>
                      <div className="text-xs font-semibold text-slate-400">{formatICDate(s.closedAt) || formatICDate(s.createdAt)}</div>
                    </div>
                    <div className="flex gap-2 mt-auto">
                      <button
                        type="button"
                        className={`${darkBtn} flex-1 !py-2.5`}
                        disabled={busy !== ''}
                        onClick={() => void run(`xl-${s.id}`, async () => downloadArchiveExcel(await fetchICSessionData(s.id)))}
                      >
                        {busy === `xl-${s.id}` ? spinner : <Download className="w-4 h-4" />} Excel
                      </button>
                      {rights.canDelete && (
                        <button type="button" className={`${redBtn} !py-2.5`} disabled={busy !== ''} onClick={() => setToDelete(s)} title="Delete count" aria-label="Delete count">
                          {busy === `del-${s.id}` ? spinner : <Trash2 className="w-4 h-4" />}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {toDelete && (
        <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-xl space-y-4">
            <h3 className="text-lg font-black text-slate-900">Delete “{toDelete.name || `Session #${toDelete.id}`}”?</h3>
            <p className="text-sm font-semibold text-slate-500">
              The count, its records and its expected stock will be deleted for good. Download the Excel first if you need a copy.
            </p>
            <div className="flex gap-3 pt-2">
              <button type="button" className={`${greyBtn} flex-1`} onClick={() => setToDelete(null)}>Cancel</button>
              <button type="button" className={`${redBtn} flex-1`} onClick={confirmDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
