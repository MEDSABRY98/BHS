'use client';

// Intercompany Reconcile tab (Credit Notes): one card per month, newest first.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import { toast } from '@/app/Components/Notification';
import { getCreditReconcileNotes } from './CreditReconcileService';
import { exportCreditReconcileMonthExcel, exportCreditReconcileMonthPdf } from './CreditReconcileExport';
import { groupByMonth, money, openingBalanceGroup, splitOpeningBalance, type CreditReconcileMonth, type CreditReconcileNote, type CreditReconcileSystem } from './CreditReconcileTypes';

const BTN = 'h-10 w-10 shrink-0 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group disabled:opacity-40';

export default function CreditReconcileTab({ refreshKey = 0 }: { refreshKey?: number }) {
  const [notes, setNotes] = useState<CreditReconcileNote[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setNotes(await getCreditReconcileNotes());
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // opening balance lines ("OB #...") are a separate account, so they are a card of their own, first, and are not counted in any month
  const months = useMemo(() => {
    const { regular, ob } = splitOpeningBalance(notes || []);
    const obGroup = openingBalanceGroup(ob);
    return obGroup ? [obGroup, ...groupByMonth(regular)] : groupByMonth(regular);
  }, [notes]);

  const run = async (g: CreditReconcileMonth, kind: 'pdf' | 'xlsx') => {
    setBusy(`${g.key}-${kind}`);
    try {
      if (kind === 'pdf') await exportCreditReconcileMonthPdf(g);
      else await exportCreditReconcileMonthExcel(g);
    } catch (e: any) {
      toast.error(e?.message || 'Export failed');
    } finally {
      setBusy(null);
    }
  };

  if (!notes && loading) return <TabLoader className="!min-h-[70vh] flex-1" />;
  if (!notes && error) return <TabFetchError message={error} onRetry={() => void load()} isRetrying={loading} className="min-h-[60vh]" />;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-[#D4AF37]/10 flex items-center justify-center">
          <ArrowLeftRight className="w-5 h-5 text-[#B8860B]" />
        </div>
        <h1 className="text-2xl font-black text-slate-900 leading-tight">Intercompany Reconcile</h1>
      </div>

      {months.length === 0 ? (
        <NoData title="No notes yet" message="Months appear here once credit notes are saved." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {months.map((g) => (
            <div key={g.key} className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-black text-slate-900">{g.label}</h2>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => run(g, 'xlsx')} disabled={busy !== null} className={BTN} title="Download Excel" aria-label="Download Excel">
                    {busy === `${g.key}-xlsx` ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />}
                  </button>
                  <button type="button" onClick={() => run(g, 'pdf')} disabled={busy !== null} className={BTN} title="Download PDF" aria-label="Download PDF">
                    {busy === `${g.key}-pdf` ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileText className="h-5 w-5 transition-transform group-hover:scale-110" />}
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-100 py-3 text-center">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Credit Notes · {g.notes.length}</p>
                <p className="mt-1 text-lg font-black text-slate-900 tabular-nums">{money(g.total)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
