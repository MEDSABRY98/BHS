'use client';

// Supplier Reconciliation: one line per supplier — upload its statement (PDF / Excel / CSV / pasted lines); ours comes by itself
// from the Suppliers DB (open items in the chosen period). Reconcile all, download one PDF per supplier in a zip.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardPaste, Download, FileSpreadsheet, GitCompareArrows, Loader2, Play, Plus, RotateCcw, Upload, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import NiceSelect from '@/app/Reports/Scheduled/Components/NiceSelect';
import FormShell from '@/app/Forms/Shared/FormShell';
import { formatAmount, uaeToday } from '@/app/Forms/Shared/FormsUtils';
import type { FormTabId, FormEditorContext } from '@/app/Forms/Shared/FormsArchiveTypes';
import { saveFormRecord } from '@/app/Forms/Shared/FormsArchiveService';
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

const DB_NAME = 'Suppliers DB · open items';

/** one supplier line: its statement (uploaded) + our open items (from the DB, automatic) */
interface Line {
  key: number;
  supplier: string;
  s: Txn[];
  sName: string;
  o: Txn[];
  oLoading: boolean;
  oErr: string;
  reading: boolean;
  paste: string;
  showPaste: boolean;
  result: ReconcileResult | null;
  err: boolean;
}
let lineSeq = 0;
const newLine = (over: Partial<Line> = {}): Line => ({
  key: ++lineSeq, supplier: '', s: [], sName: '', o: [], oLoading: false, oErr: '', reading: false, paste: '', showPaste: false, result: null, err: false, ...over,
});

const safeName = (v: string) => v.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'Supplier';

function ReconcileTool({ ctx }: { ctx: FormEditorContext<SavedReconcile> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA;
  const [suppliers, setSuppliers] = useState<ReconcileSupplier[] | null>(null);
  const [lines, setLines] = useState<Line[]>(() => [
    init ? newLine({ supplier: init.SUPPLIER || '', sName: init.FILES?.s || '', result: init.RESULT || null }) : newLine(),
  ]);
  const [from, setFrom] = useState(() => lastMonthRange().from);
  const [to, setTo] = useState(() => lastMonthRange().to);
  const [tol, setTol] = useState('0.05');
  const [win, setWin] = useState(DEFAULT_WINDOW);
  const [busy, setBusy] = useState<'xl' | 'zip' | null>(null);
  const fileRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const keepResult = useRef(!!init?.RESULT); // opening a saved one: keep its result on the first load
  const seqOf = useRef<Record<number, number>>({});
  const loadedSig = useRef<Record<number, string>>({}); // key → supplier|from|to already loaded
  const ourNameOf = useRef<string>(init?.FILES?.o || '');

  const patch = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const idOf = (name: string) => suppliers?.find((s) => s.name === name)?.id || '';

  useEffect(() => {
    listReconcileSuppliers()
      .then(setSuppliers)
      .catch(() => setSuppliers([]));
  }, []);

  // our statement: each supplier's open items in the chosen period, from the Suppliers DB (automatic)
  const loadOurs = async (l: { key: number; supplier: string }) => {
    const seq = (seqOf.current[l.key] = (seqOf.current[l.key] || 0) + 1);
    const id = idOf(l.supplier);
    if (!id) {
      patch(l.key, { o: [], oLoading: false, oErr: '' });
      return;
    }
    patch(l.key, { oLoading: true, oErr: '' });
    try {
      const items = await getOurOpenItems(id, from, to);
      if (seq !== seqOf.current[l.key]) return;
      const keep = keepResult.current;
      keepResult.current = false;
      patch(l.key, { o: items.map(txnFromDb), oLoading: false, ...(keep ? {} : { result: null }) });
    } catch (e: any) {
      if (seq !== seqOf.current[l.key]) return;
      patch(l.key, { o: [], oLoading: false, oErr: e?.message || 'Could not load the open items' });
    }
  };
  const supplierSig = lines.map((l) => `${l.key}:${l.supplier}`).join('|');
  useEffect(() => {
    if (!suppliers) return;
    const t = setTimeout(() => {
      const keys = new Set(lines.map((l) => l.key));
      Object.keys(loadedSig.current).forEach((k) => !keys.has(Number(k)) && delete loadedSig.current[Number(k)]);
      lines.forEach((l) => {
        const sig = `${l.supplier}|${from}|${to}`;
        if (loadedSig.current[l.key] === sig) return; // this line is already loaded: leave it
        loadedSig.current[l.key] = sig;
        void loadOurs(l);
      });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suppliers, supplierSig, from, to]);

  const onFile = async (l: Line, file: File | undefined) => {
    if (!file) return;
    patch(l.key, { reading: true });
    try {
      const rows = await readStatementFile(file, false);
      patch(l.key, { s: rows, sName: file.name, result: null });
      if (!rows.length) toast.warning('No transactions found. If the file is an image or a scan, paste the lines instead.');
    } catch (e: any) {
      patch(l.key, { s: [], sName: '', result: null });
      toast.error(e?.message || 'Could not read the file');
    } finally {
      patch(l.key, { reading: false });
      const el = fileRefs.current[l.key];
      if (el) el.value = '';
    }
  };

  const readPaste = (l: Line) => {
    const rows = readPastedLines(l.paste, false);
    patch(l.key, { s: rows, sName: 'Pasted lines', result: null });
    if (!rows.length) toast.warning('No transactions found in the pasted lines');
  };

  const pdfOf = async (l: Line, r: ReconcileResult) => {
    const { generateReconcilePdf } = await import('./SupplierReconcilePdf');
    return generateReconcilePdf(r, l.supplier, { supplier: l.sName, mine: DB_NAME }, { blob: true }) as Promise<{ fileName: string; blob: Blob }>;
  };

  /** every reconciled line → one PDF each, all in one zip */
  const downloadZip = async (ls: Line[]) => {
    const { default: JSZip } = await import('jszip');
    const { triggerTrackedDownload } = await import('@/app/Admin/Audit/TrackedDownload');
    const zip = new JSZip();
    const used = new Set<string>();
    for (const l of ls) {
      if (!l.result) continue;
      const { blob } = await pdfOf(l, l.result);
      let name = `Reconciliation_${safeName(l.supplier)}`;
      for (let n = 2; used.has(name); n++) name = `Reconciliation_${safeName(l.supplier)}_${n}`;
      used.add(name);
      zip.file(`${name}.pdf`, blob);
    }
    const out = await zip.generateAsync({ type: 'blob' });
    triggerTrackedDownload(out, `Supplier_Reconciliation_${uaeToday()}.zip`);
  };

  /** what goes to the archive for one supplier line */
  const payloadOf = (l: Line, result: ReconcileResult) => {
    const clean = (t: Txn): Txn => ({ date: t.date, amount: t.amount, refs: t.refs, ref: t.ref, num: t.num });
    const slim: ReconcileResult = {
      ...result,
      onlyS: result.onlyS.map(clean),
      onlyO: result.onlyO.map(clean),
      diffs: result.diffs.map((p) => ({ ...p, s: clean(p.s), o: clean(p.o) })),
      amountOnly: result.amountOnly.map((p) => ({ ...p, s: clean(p.s), o: clean(p.o) })),
      matched: result.matched.map((p) => ({ ...p, s: clean(p.s), o: clean(p.o) })),
    };
    const files = { s: l.sName, o: ourNameOf.current || DB_NAME };
    return {
      slim,
      files,
      record: {
        TITLE: `${l.supplier || 'Supplier'} · ${result.period}`,
        DOC_DATE: uaeToday(),
        AMOUNT: result.totals.difference,
        DATA: { SUPPLIER: l.supplier, FILES: files, RESULT: slim } as SavedReconcile,
      },
    };
  };

  // several suppliers: every one is saved in the archive as its own record, then the zip of PDFs
  const savingBulk = useRef(false);
  const savedResults = useRef(new WeakSet<object>()); // a result already in the archive is not saved twice
  const saveAll = async (ls: Line[]) => {
    if (savingBulk.current) return;
    savingBulk.current = true;
    try {
      const fresh = ls.filter((l) => !savedResults.current.has(l.result!));
      for (const l of fresh) {
        await saveFormRecord('supplier-reconcile', payloadOf(l, l.result!).record);
        savedResults.current.add(l.result!);
      }
      if (fresh.length) toast.success(`${fresh.length} reconciliations saved to the archive`);
      await downloadZip(ls);
    } catch (e: any) {
      toast.error(e?.message || 'Could not save');
    } finally {
      savingBulk.current = false;
    }
  };

  // Save (shell header button): one supplier → saved in the archive + PDF; several → each saved + one zip of PDFs
  useEffect(() => {
    ctx.registerSave(() => {
      if (lines.length > 1) {
        if (lines.some((l) => !l.result)) {
          toast.error('Reconcile all the suppliers first');
          return null;
        }
        void saveAll(lines);
        return null;
      }
      const l = lines[0];
      if (!l.supplier) {
        patch(l.key, { err: true });
        toast.error('Choose the supplier first');
        return null;
      }
      if (!l.result) {
        toast.error('Reconcile first, then save');
        return null;
      }
      const { slim, files, record } = payloadOf(l, l.result);
      return {
        ...record,
        // one button: saved, now the PDF
        afterSave: async () => {
          const { generateReconcilePdf } = await import('./SupplierReconcilePdf');
          await generateReconcilePdf(slim, l.supplier, { supplier: files.s, mine: files.o });
        },
      };
    });
  });

  const run = () => {
    for (const l of lines) {
      const who = l.supplier || 'a supplier';
      if (!l.supplier) {
        patch(l.key, { err: true });
        return toast.error('Choose the supplier in every line');
      }
      if (!l.s.length) return toast.error(`Upload the statement of ${who}`);
      if (l.oLoading) return toast.error('Our open items are still loading');
      if (!l.o.length) return toast.error(`No open items for ${who} in the chosen period`);
    }
    const opts = { from, to, tol: Number(tol) || 0, window: Number(win) || 0 };
    setLines((ls) => ls.map((l) => ({ ...l, result: reconcile(l.s, l.o, opts) })));
  };

  const reset = () => {
    setLines([newLine()]);
    setFrom(lastMonthRange().from);
    setTo(lastMonthRange().to);
    setTol('0.05');
    setWin(DEFAULT_WINDOW);
  };

  const exportXl = async () => {
    const l = lines[0];
    if (!l?.result) return;
    setBusy('xl');
    try {
      const { exportReconcileExcel } = await import('./SupplierReconcileExcel');
      await exportReconcileExcel(l.result, l.supplier);
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the Excel file');
    } finally {
      setBusy(null);
    }
  };

  const zipNow = async () => {
    setBusy('zip');
    try {
      await saveAll(lines); // saves each supplier in the archive (once), then the zip
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the zip');
    } finally {
      setBusy(null);
    }
  };

  const net = (rows: Txn[]) => rows.reduce((t, x) => t + x.amount, 0);
  const done = lines.length > 0 && lines.every((l) => l.result);

  return (
    <div className="space-y-5">
      {actionsEl &&
        createPortal(
          <>
            <button type="button" onClick={reset} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 flex items-center justify-center" title="Clear" aria-label="Clear">
              <RotateCcw className="w-4 h-4" />
            </button>
            {lines.length === 1 && lines[0].result && (
              <button type="button" onClick={() => void exportXl()} disabled={!!busy} className="h-10 px-4 rounded-xl border border-slate-200 bg-white text-sm font-bold text-emerald-700 hover:bg-emerald-50 flex items-center gap-1.5 disabled:opacity-50">
                {busy === 'xl' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />} Excel
              </button>
            )}
          </>,
          actionsEl,
        )}

      {/* one line per supplier: pick the supplier, upload its statement (ours comes by itself) */}
      <div className={CARD}>
        <div className="h-1.5 bg-[#182E56]" />
        <div className="h-[2px] bg-[#C4A052]" />
        <div className="p-5 sm:p-6 space-y-3">
          {lines.map((l) => (
            <div key={l.key} className="space-y-2">
              <div className="flex items-center gap-2">
                <div className={`flex-1 min-w-0 ${l.err && !l.supplier ? 'rounded-xl ring-2 ring-red-300' : ''}`}>
                  <NiceSelect
                    value={l.supplier}
                    onChange={(v) => patch(l.key, { supplier: v, err: false, result: null })}
                    disabled={!suppliers}
                    searchPlaceholder="Search supplier..."
                    options={[{ value: '', label: suppliers ? 'Choose a supplier' : 'Loading suppliers...' }, ...(suppliers || []).map((s) => ({ value: s.name, label: s.name }))]}
                  />
                </div>
                <input ref={(el) => { fileRefs.current[l.key] = el; }} type="file" accept=".pdf,.xlsx,.csv,.txt" className="hidden" onChange={(e) => void onFile(l, e.target.files?.[0])} />
                <button
                  type="button"
                  onClick={() => fileRefs.current[l.key]?.click()}
                  disabled={l.reading}
                  title={l.sName ? `${l.sName} — upload another` : 'Upload the statement'}
                  aria-label="Upload the statement"
                  className={`h-11 px-4 rounded-xl border text-sm font-bold flex items-center gap-2 shrink-0 disabled:opacity-60 ${l.s.length ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600 hover:border-[#C4A052] hover:bg-amber-50/40'}`}
                >
                  {l.reading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  <span className="hidden sm:inline">{l.reading ? 'Reading…' : l.s.length ? 'Statement ✓' : 'Statement'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => patch(l.key, { showPaste: !l.showPaste })}
                  title="Paste the lines (if the statement is an image)"
                  aria-label="Paste the lines"
                  className="w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 flex items-center justify-center shrink-0"
                >
                  <ClipboardPaste className="w-4 h-4" />
                </button>
                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                    title="Remove"
                    aria-label="Remove"
                    className="w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <p className={`px-1 text-[11px] font-bold ${l.oErr ? 'text-red-600' : 'text-slate-400'}`}>
                {l.oErr ||
                  [
                    l.sName ? `${l.sName} · ${l.s.length} transactions · Net ${formatAmount(net(l.s))}` : 'No statement yet',
                    !l.supplier ? '' : l.oLoading ? 'Loading our open items…' : `Ours: ${l.o.length} open items · Net ${formatAmount(net(l.o))}`,
                  ]
                    .filter(Boolean)
                    .join('   |   ')}
              </p>
              {l.showPaste && (
                <div className="space-y-2 px-1">
                  <p className="text-[11px] font-semibold text-slate-400">One line each: date, invoice number, amount with decimals. Example: 31/10/2026 INV-257853 12159.00 (returns as negative).</p>
                  <textarea value={l.paste} onChange={(e) => patch(l.key, { paste: e.target.value })} rows={4} dir="ltr" className={`${field} px-3 py-2 font-mono text-xs`} />
                  <button type="button" onClick={() => readPaste(l)} className="h-9 px-4 rounded-lg bg-[#182E56] text-[#C4A052] text-xs font-black hover:brightness-110">
                    Read lines
                  </button>
                </div>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() => setLines((ls) => [...ls, newLine()])}
            className="h-10 px-4 rounded-xl border-2 border-dashed border-slate-200 text-slate-500 text-sm font-bold hover:border-[#C4A052] hover:text-slate-800 flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> Add supplier
          </button>
        </div>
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
          <div className="flex items-center gap-2">
          <button type="button" onClick={run} className="h-11 px-6 rounded-xl bg-black text-[#C4A052] text-sm font-black flex items-center gap-2 shadow-sm hover:brightness-125">
            <Play className="w-4 h-4" /> Reconcile
          </button>
          {done && lines.length > 1 && (
            <button type="button" onClick={() => void zipNow()} disabled={!!busy} className="h-11 px-5 rounded-xl border border-slate-200 bg-white text-sm font-black text-[#182E56] hover:bg-slate-50 flex items-center gap-2 disabled:opacity-50">
              {busy === 'zip' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download ZIP
            </button>
          )}
          </div>
        </div>
      </div>

      {lines.length === 1 && lines[0].result && <ResultView r={lines[0].result} />}
    </div>
  );
}

function ResultView({ r }: { r: ReconcileResult }) {
  return (
    <div className="flex items-baseline gap-3">
      <h2 className="text-xl font-black text-slate-900 tracking-tight">Result</h2>
      <span className="text-xs font-bold text-slate-400">{r.period}</span>
    </div>
  );
}
