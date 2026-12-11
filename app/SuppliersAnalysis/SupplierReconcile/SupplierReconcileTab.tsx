'use client';

// Supplier Reconciliation: read the supplier's statement (PDF / Excel / CSV / pasted lines); ours comes from the
// Suppliers DB (the supplier's open items in the chosen period). Match them and download the result as Excel or PDF.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Database, FileSpreadsheet, GitCompareArrows, Loader2, Play, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import NiceSelect from '@/app/Reports/Scheduled/Components/NiceSelect';
import FormShell from '@/app/Forms/Shared/FormShell';
import { formatAmount, uaeToday } from '@/app/Forms/Shared/FormsUtils';
import type { FormTabId, FormEditorContext } from '@/app/Forms/Shared/FormsArchiveTypes';
import { getOurOpenItems, listReconcileSuppliers, type ReconcileSupplier } from './SupplierReconcileService';
import { readPastedLines, readStatementFile, reconcile, txnFromDb, type ReconcileResult, type Txn } from './SupplierReconcileEngine';

/** what is saved in the archive for each reconciliation */
interface SavedReconcile {
  SUPPLIER: string;
  FILES: { s: string; o: string };
  RESULT: ReconcileResult;
}

export default function SupplierReconcileTab({ tab, onTab }: { tab?: FormTabId; onTab?: (tab: FormTabId) => void }) {
  return (
    <FormShell<SavedReconcile>
      embedded
      embeddedTab={tab}
      onEmbeddedTabChange={onTab}
      formId="supplier-reconcile"
      title="Supplier Reconciliation"
      icon={GitCompareArrows}
      maxWidth="max-w-[1280px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <ReconcileTool ctx={ctx} />}
      onDownload={async (r) => {
        const { generateReconcilePdf } = await import('./SupplierReconcilePdf');
        await generateReconcilePdf(r.DATA.RESULT, r.DATA.SUPPLIER, { supplier: r.DATA.FILES?.s || '', mine: r.DATA.FILES?.o || '' });
      }}
      onDownloadExcel={async (r) => {
        const { exportReconcileExcel } = await import('./SupplierReconcileExcel');
        await exportReconcileExcel(r.DATA.RESULT, r.DATA.SUPPLIER);
      }}
    />
  );
}

/** the previous month: first and last day (yyyy-mm-dd), by the UAE date */
function lastMonthRange(): { from: string; to: string } {
  const [y, m] = uaeToday().split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 2, 1));
  const last = new Date(Date.UTC(y, m - 1, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}
const DEFAULT_WINDOW = '5';

const CARD = 'bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden';
const field =
  'w-full rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 placeholder:text-slate-300 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052] transition-all';
const labelCls = 'block text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-2';

type Side = 's' | 'o';
const SIDE_TITLE: Record<Side, string> = { s: "1 · Supplier's Statement", o: '2 · Our Statement' };
const DB_NAME = 'Suppliers DB · open items';

function ReconcileTool({ ctx }: { ctx: FormEditorContext<SavedReconcile> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA;
  const [suppliers, setSuppliers] = useState<ReconcileSupplier[] | null>(null);
  const [supplier, setSupplier] = useState(init?.SUPPLIER || '');
  const [data, setData] = useState<{ s: Txn[]; o: Txn[] }>({ s: [], o: [] });
  const [names, setNames] = useState<{ s: string; o: string }>({ s: init?.FILES?.s || '', o: init?.FILES?.o || '' });
  const [reading, setReading] = useState<Side | null>(null);
  const [pasteText, setPasteText] = useState<{ s: string; o: string }>({ s: '', o: '' });
  const [from, setFrom] = useState(() => lastMonthRange().from);
  const [to, setTo] = useState(() => lastMonthRange().to);
  const [tol, setTol] = useState('0.05');
  const [win, setWin] = useState(DEFAULT_WINDOW);
  const [supplierErr, setSupplierErr] = useState(false);
  const [result, setResult] = useState<ReconcileResult | null>(init?.RESULT || null);
  const [busy, setBusy] = useState<'xl' | null>(null);
  const refs = { s: useRef<HTMLInputElement>(null), o: useRef<HTMLInputElement>(null) };

  useEffect(() => {
    listReconcileSuppliers()
      .then(setSuppliers)
      .catch(() => setSuppliers([]));
  }, []);

  // our statement: the supplier's open items in the chosen period, from the Suppliers DB
  const [ourLoading, setOurLoading] = useState(false);
  const [ourErr, setOurErr] = useState('');
  const keepResult = useRef(!!init?.RESULT); // opening a saved one: keep its result on the first load
  const loadSeq = useRef(0);
  const supplierId = suppliers?.find((s) => s.name === supplier)?.id || '';
  const loadOurs = async () => {
    const seq = ++loadSeq.current;
    if (!supplierId) {
      setData((p) => ({ ...p, o: [] }));
      setOurLoading(false);
      setOurErr('');
      return;
    }
    setOurLoading(true);
    setOurErr('');
    try {
      const items = await getOurOpenItems(supplierId, from, to);
      if (seq !== loadSeq.current) return;
      setData((p) => ({ ...p, o: items.map(txnFromDb) }));
      setNames((p) => ({ ...p, o: DB_NAME }));
      if (keepResult.current) keepResult.current = false;
      else setResult(null);
    } catch (e: any) {
      if (seq !== loadSeq.current) return;
      setData((p) => ({ ...p, o: [] }));
      setOurErr(e?.message || 'Could not load the open items');
    } finally {
      if (seq === loadSeq.current) setOurLoading(false);
    }
  };
  useEffect(() => {
    if (!suppliers) return;
    const t = setTimeout(() => void loadOurs(), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suppliers, supplierId, from, to]);

  // Save (shell header button): the result of this reconciliation goes to the archive
  useEffect(() => {
    ctx.registerSave(() => {
      if (!supplier) {
        setSupplierErr(true);
        toast.error('Choose the supplier first');
        return null;
      }
      if (!result) {
        toast.error('Reconcile first, then save');
        return null;
      }
      const clean = (t: Txn): Txn => ({ date: t.date, amount: t.amount, refs: t.refs, ref: t.ref, num: t.num });
      const slim: ReconcileResult = {
        ...result,
        onlyS: result.onlyS.map(clean),
        onlyO: result.onlyO.map(clean),
        diffs: result.diffs.map((p) => ({ ...p, s: clean(p.s), o: clean(p.o) })),
        amountOnly: result.amountOnly.map((p) => ({ ...p, s: clean(p.s), o: clean(p.o) })),
        matched: result.matched.map((p) => ({ ...p, s: clean(p.s), o: clean(p.o) })),
      };
      return {
        TITLE: `${supplier || 'Supplier'} · ${result.period}`,
        DOC_DATE: uaeToday(),
        AMOUNT: result.totals.difference,
        DATA: { SUPPLIER: supplier, FILES: names, RESULT: slim },
        // one button: saved, now the PDF
        afterSave: async () => {
          const { generateReconcilePdf } = await import('./SupplierReconcilePdf');
          await generateReconcilePdf(slim, supplier, { supplier: names.s, mine: names.o });
        },
      };
    });
  });

  const setRows = (side: Side, rows: Txn[]) => {
    setData((p) => ({ ...p, [side]: rows }));
    setResult(null);
  };

  const onFile = async (side: Side, file: File | undefined) => {
    if (!file) return;
    setReading(side);
    try {
      const rows = await readStatementFile(file, side === 'o');
      setRows(side, rows);
      setNames((p) => ({ ...p, [side]: file.name }));
      if (!rows.length) toast.warning('No transactions found. If the file is an image or a scan, paste the lines instead.');
    } catch (e: any) {
      setRows(side, []);
      setNames((p) => ({ ...p, [side]: '' }));
      toast.error(e?.message || 'Could not read the file');
    } finally {
      setReading(null);
      if (refs[side].current) refs[side].current!.value = '';
    }
  };

  const readPaste = (side: Side) => {
    const rows = readPastedLines(pasteText[side], side === 'o');
    setRows(side, rows);
    setNames((p) => ({ ...p, [side]: 'Pasted lines' }));
    if (!rows.length) toast.warning('No transactions found in the pasted lines');
  };

  const run = () => {
    if (!supplier) {
      setSupplierErr(true);
      return toast.error('Choose the supplier first');
    }
    if (!data.s.length) return toast.error("Load the supplier's statement first");
    if (ourLoading) return toast.error('Our open items are still loading');
    if (!data.o.length) return toast.error('No open items for this supplier in the chosen period');
    setResult(reconcile(data.s, data.o, { from, to, tol: Number(tol) || 0, window: Number(win) || 0 }));
  };

  const reset = () => {
    setData((p) => ({ ...p, s: [] }));
    setNames((p) => ({ ...p, s: '' }));
    setPasteText({ s: '', o: '' });
    setFrom(lastMonthRange().from);
    setTo(lastMonthRange().to);
    setTol('0.05');
    setWin(DEFAULT_WINDOW);
    setResult(null);
    setSupplier('');
  };

  const exportXl = async () => {
    if (!result) return;
    setBusy('xl');
    try {
      const { exportReconcileExcel } = await import('./SupplierReconcileExcel');
      await exportReconcileExcel(result, supplier);
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the Excel file');
    } finally {
      setBusy(null);
    }
  };

  const net = (rows: Txn[]) => rows.reduce((t, x) => t + x.amount, 0);

  return (
    <div className="space-y-5">
      {actionsEl &&
        createPortal(
          <>
            <button type="button" onClick={reset} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 flex items-center justify-center" title="Clear" aria-label="Clear">
              <RotateCcw className="w-4 h-4" />
            </button>
            {result && (
              <>
                <button type="button" onClick={() => void exportXl()} disabled={!!busy} className="h-10 px-4 rounded-xl border border-slate-200 bg-white text-sm font-bold text-emerald-700 hover:bg-emerald-50 flex items-center gap-1.5 disabled:opacity-50">
                  {busy === 'xl' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />} Excel
                </button>
              </>
            )}
          </>,
          actionsEl,
        )}

      {/* supplier (our statement = its open items in the Suppliers DB) */}
      <div className={CARD}>
        <div className="h-1.5 bg-[#182E56]" />
        <div className="h-[2px] bg-[#C4A052]" />
        <div className="p-5 sm:p-7">
          <label className={labelCls}>Supplier *</label>
          <div className={supplierErr && !supplier ? 'rounded-xl ring-2 ring-red-300' : ''}>
          <NiceSelect
            value={supplier}
            onChange={(v) => {
              setSupplier(v);
              setSupplierErr(false);
            }}
            disabled={!suppliers}
            searchPlaceholder="Search supplier..."
            options={[{ value: '', label: suppliers ? 'Choose a supplier' : 'Loading suppliers...' }, ...(suppliers || []).map((s) => ({ value: s.name, label: s.name }))]}
          />
          </div>
        </div>
      </div>

      {/* the two statements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {(['s', 'o'] as Side[]).map((side) =>
          side === 'o' ? (
            <div key={side} className={CARD}>
              <div className="h-1.5 bg-[#182E56]" />
              <div className="h-[2px] bg-[#C4A052]" />
              <div className="p-5 sm:p-6 space-y-4">
                <div className="h-9 flex items-center justify-between gap-3">
                  <h3 className="text-sm font-black uppercase tracking-[0.15em] text-[#182E56]">{SIDE_TITLE.o}</h3>
                  <button type="button" onClick={() => void loadOurs()} disabled={!supplierId || ourLoading} className="w-9 h-9 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800 flex items-center justify-center disabled:opacity-40" title="Reload" aria-label="Reload">
                    <RefreshCw className={`w-4 h-4 ${ourLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <div className="w-full h-[124px] rounded-2xl border-2 border-dashed border-slate-200 bg-[#F5F7FB] px-4 flex flex-col items-center justify-center gap-1.5 text-center">
                  {ourLoading ? <Loader2 className="w-6 h-6 text-[#C4A052] animate-spin" /> : <Database className="w-6 h-6 text-[#C4A052]" />}
                  <span className="text-sm font-black text-slate-700">{ourLoading ? 'Loading open items…' : 'From the Suppliers DB'}</span>
                  <span className="text-[11px] font-semibold text-slate-400">The supplier's open items dated {from || '…'} to {to || '…'} (change the dates below)</span>
                </div>
                <p className={`min-h-[1rem] text-xs font-bold text-center ${ourErr ? 'text-red-600' : 'text-slate-500'}`}>
                  {ourErr
                    ? ourErr
                    : !supplier
                      ? 'Choose the supplier first'
                      : ourLoading
                        ? ' '
                        : data.o.length
                          ? `${data.o.length} open items · Net ${formatAmount(net(data.o))}`
                          : 'No open items in this period'}
                </p>
              </div>
            </div>
          ) : (
          <div key={side} className={CARD}>
            <div className="h-1.5 bg-[#182E56]" />
            <div className="h-[2px] bg-[#C4A052]" />
            <div className="p-5 sm:p-6 space-y-4">
              <div className="h-9 flex items-center">
                <h3 className="text-sm font-black uppercase tracking-[0.15em] text-[#182E56]">{SIDE_TITLE[side]}</h3>
              </div>
              <input ref={refs[side]} type="file" accept=".pdf,.xlsx,.csv,.txt" className="hidden" onChange={(e) => void onFile(side, e.target.files?.[0])} />
              <button
                type="button"
                onClick={() => refs[side].current?.click()}
                disabled={reading === side}
                className="w-full h-[124px] rounded-2xl border-2 border-dashed border-slate-200 bg-[#F5F7FB] hover:border-[#C4A052] hover:bg-amber-50/40 transition-colors px-4 flex flex-col items-center justify-center gap-1.5 text-center disabled:opacity-60"
              >
                {reading === side ? <Loader2 className="w-6 h-6 text-[#C4A052] animate-spin" /> : <Upload className="w-6 h-6 text-[#C4A052]" />}
                <span className="text-sm font-black text-slate-700">{reading === side ? 'Reading…' : names[side] || 'Upload the statement'}</span>
                <span className="text-[11px] font-semibold text-slate-400">PDF, Excel or CSV</span>
              </button>
              <p className="min-h-[1rem] text-xs font-bold text-slate-500 text-center">
                {data[side].length ? `${data[side].length} transactions · Net ${formatAmount(net(data[side]))}` : 'No transactions loaded yet'}
              </p>

              <details className="group rounded-2xl border border-slate-100 bg-white">
                <summary className="cursor-pointer list-none px-4 py-3 text-xs font-black text-slate-600 flex items-center justify-between">
                  Or paste the lines (if the statement is an image)
                  <ChevronDown className="w-4 h-4 text-slate-400 group-open:rotate-180 transition-transform" />
                </summary>
                <div className="px-4 pb-4 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-400">One line each: date, invoice number, amount with decimals. Example: 31/10/2026 INV-257853 12159.00 (returns as negative).</p>
                  <textarea value={pasteText[side]} onChange={(e) => setPasteText((p) => ({ ...p, [side]: e.target.value }))} rows={5} dir="ltr" className={`${field} px-3 py-2 font-mono text-xs`} />
                  <button type="button" onClick={() => readPaste(side)} className="h-9 px-4 rounded-lg bg-[#182E56] text-[#C4A052] text-xs font-black hover:brightness-110">
                    Read lines
                  </button>
                </div>
              </details>
            </div>
          </div>
          ),
        )}
      </div>

      {/* options */}
      <div className={CARD}>
        <div className="p-5 sm:p-6 flex flex-wrap items-end gap-4">
          <div>
            <label className={labelCls}>From date</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${field} h-11 px-3`} />
          </div>
          <div>
            <label className={labelCls}>To date</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${field} h-11 px-3`} />
          </div>
          <div>
            <label className={labelCls}>Amount tolerance</label>
            <input type="number" step="0.05" min="0" value={tol} onChange={(e) => setTol(e.target.value)} className={`${field} h-11 px-3 w-32 text-center`} />
          </div>
          <div>
            <label className={labelCls}>Max days apart</label>
            <input type="number" min="0" value={win} onChange={(e) => setWin(e.target.value)} className={`${field} h-11 px-3 w-32 text-center`} />
          </div>
          <button type="button" onClick={run} className="h-11 px-6 rounded-xl bg-black text-[#C4A052] text-sm font-black flex items-center gap-2 shadow-sm hover:brightness-125">
            <Play className="w-4 h-4" /> Reconcile
          </button>
        </div>
      </div>

      {result && <ResultView r={result} />}
    </div>
  );
}

function ResultView({ r }: { r: ReconcileResult }) {
  const zero = Math.abs(r.totals.difference) < 0.01;
  const kpis: [string, number, string][] = [
    ['Supplier net', r.totals.supplier, 'text-[#182E56]'],
    ['Our net', r.totals.mine, 'text-[#182E56]'],
    ['Difference (supplier − ours)', r.totals.difference, zero ? 'text-emerald-600' : 'text-red-600'],
  ];
  return (
    <div className="space-y-5">
      <div className="flex items-baseline gap-3">
        <h2 className="text-xl font-black text-slate-900 tracking-tight">Result</h2>
        <span className="text-xs font-bold text-slate-400">{r.period}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {kpis.map(([label, v, cls]) => (
          <div key={label} className="relative bg-white rounded-2xl border border-slate-100 shadow-sm px-5 py-4 overflow-hidden">
            <span className="absolute left-0 top-4 bottom-4 w-1 rounded-r-full bg-gradient-to-b from-[#182E56] to-[#C4A052]" />
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{label}</p>
            <p className={`mt-1 text-2xl font-black tabular-nums ${cls}`}>{formatAmount(v)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
