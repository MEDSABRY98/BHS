'use client';

// Inventory Adjustment: per line the barcode, product name, the quantity in the system, the quantity really there
// and the reason — all required. The difference is worked out. Download the PDF (signatures chosen in the signature
// window) and save it to the archive.
// Barcode and product name are linked to the product catalog (bhs_PRODUCTS): pick one and the other fills in;
// a product that is not in the catalog can still be typed by hand.

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, Plus, RotateCcw, Trash2, Boxes } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import { fetchFormProducts, type FormProduct } from '../Shared/FormsProductsService';
import { formatDate, uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext } from '../Shared/FormsArchiveTypes';
import { INVENTORY_ADJUSTMENT_FORM_ID, diffTotals, formatDiff, formatQty, lineDiff, type InventoryAdjustment } from './InventoryAdjustmentTypes';
import FieldCell from '@/app/Responsive/FieldCell';

export default function InventoryAdjustmentPage() {
  return (
    <FormShell<InventoryAdjustment>
      formId={INVENTORY_ADJUSTMENT_FORM_ID}
      title="Inventory Adjustment"
      icon={Boxes}
      maxWidth="max-w-[1280px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <AdjustmentForm ctx={ctx} />}
      onDownload={async (r) => {
        const { generateInventoryAdjustmentPdf } = await import('./InventoryAdjustmentPdf');
        await generateInventoryAdjustmentPdf(r.DATA, r.REF_NO);
      }}
    />
  );
}

/** "1,250.5" / "1250.5" → 1250.5 (null when empty) */
const parseQty = (v: string): number | null => {
  const t = String(v).replace(/,/g, '').trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null;
};

/** digits and one dot while typing, max 3 decimals */
function cleanQty(raw: string): string {
  let v = raw.replace(/[^\d.]/g, '');
  const dot = v.indexOf('.');
  if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '').slice(0, 3);
  return v;
}

const field =
  'w-full rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 placeholder:text-slate-300 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052] transition-all';
const GRID = 'grid grid-cols-[4.5rem_2rem_11rem_1fr_7rem_7rem_6.5rem_2.5rem] gap-2';

/** Text box with product suggestions (by barcode or by name). Picking a suggestion fills both fields of the row. */
function ProductInput({ value, onChange, onPick, products, mode, placeholder, className, dir }: { value: string; onChange: (v: string) => void; onPick: (p: FormProduct) => void; products: FormProduct[]; mode: 'barcode' | 'name'; placeholder: string; className: string; dir?: 'auto' }) {
  const ref = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<{ left: number; top: number; width: number } | null>(null);
  const [hi, setHi] = useState(0);

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!open || q.length < 2) return [];
    const starts: FormProduct[] = [];
    const rest: FormProduct[] = [];
    for (const p of products) {
      const main = (mode === 'barcode' ? p.barcode : p.name).toLowerCase();
      const other = (mode === 'barcode' ? p.name : p.barcode).toLowerCase();
      if (main.startsWith(q)) starts.push(p);
      else if (main.includes(q) || other.includes(q)) rest.push(p);
      if (starts.length >= 8) break;
    }
    return [...starts, ...rest].slice(0, 8);
  }, [open, value, products, mode]);

  const place = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setRect({ left: r.left, top: r.bottom + 4, width: r.width });
  };
  useEffect(() => {
    if (!open) return;
    place();
    const close = () => setOpen(false);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const pick = (p: FormProduct) => {
    onPick(p);
    setOpen(false);
  };

  return (
    <>
      <input
        ref={ref}
        value={value}
        dir={dir}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
        onChange={(e) => { onChange(e.target.value); setHi(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!matches.length) {
            // a scanned barcode that is in the catalog: Enter fills the name
            if (e.key === 'Enter' && mode === 'barcode') {
              const exact = products.find((p) => p.barcode && p.barcode.toLowerCase() === value.trim().toLowerCase());
              if (exact) { e.preventDefault(); pick(exact); }
            }
            return;
          }
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, matches.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); pick(matches[Math.min(hi, matches.length - 1)]); }
          else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && rect && matches.length > 0 &&
        createPortal(
          <div style={{ position: 'fixed', left: rect.left, top: rect.top, width: rect.width, zIndex: 1000 }} className="rounded-2xl border border-slate-100 bg-white shadow-xl p-1.5 max-h-72 overflow-y-auto">
            {matches.map((p, i) => (
              <button
                key={`${p.barcode}|${p.name}|${i}`}
                type="button"
                onMouseDown={(e) => { e.preventDefault(); pick(p); }}
                onMouseEnter={() => setHi(i)}
                className={`w-full text-left rounded-xl px-3 py-2 ${i === hi ? 'bg-[#C4A052]/10' : 'hover:bg-slate-50'}`}
              >
                <p className="text-sm font-black text-slate-800 truncate" dir="auto">{mode === 'barcode' ? p.barcode || '—' : p.name || '—'}</p>
                <p className="text-[11px] font-semibold text-slate-400 truncate" dir="auto">{mode === 'barcode' ? p.name : p.barcode}</p>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

type RowState = { key: number; barcode: string; name: string; system: string; actual: string; reason: string };
let rowKey = 0;
const newRow = (): RowState => ({ key: ++rowKey, barcode: '', name: '', system: '', actual: '', reason: '' });
const isUsed = (r: RowState) => !!(r.barcode.trim() || r.name.trim() || r.system.trim() || r.actual.trim() || r.reason.trim());

function AdjustmentForm({ ctx }: { ctx: FormEditorContext<InventoryAdjustment> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA;
  const [rows, setRows] = useState<RowState[]>(() =>
    init?.LINES?.length
      ? init.LINES.map((l) => ({ key: ++rowKey, barcode: l.BARCODE, name: l.PRODUCT_NAME, system: formatQty(l.SYSTEM_QTY), actual: formatQty(l.ACTUAL_QTY), reason: l.REASON }))
      : [newRow(), newRow(), newRow()],
  );
  const [errors, setErrors] = useState<Record<string, boolean>>({});

  // the product catalog (for the barcode / name suggestions)
  const [products, setProducts] = useState<FormProduct[]>([]);
  useEffect(() => {
    let alive = true;
    fetchFormProducts(INVENTORY_ADJUSTMENT_FORM_ID)
      .then((p) => alive && setProducts(p))
      .catch((e) => toast.error(e?.message || 'Could not load the products — you can still type them by hand'));
    return () => { alive = false; };
  }, []);
  const fillProduct = (key: number, p: FormProduct) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, barcode: p.barcode || r.barcode, name: p.name || r.name } : r)));
    setErrors((e) => ({ ...e, [`b${key}`]: false, [`n${key}`]: false, rows: false }));
  };

  const clearErr = (k: string) => setErrors((p) => ({ ...p, [k]: false }));
  const err = (k: string) => (errors[k] ? '!border-red-400 !bg-red-50/40' : '');
  const patch = (key: number, p: Partial<RowState>, ...clear: string[]) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...p } : r)));
    if (clear.length) setErrors((e) => ({ ...e, ...Object.fromEntries(clear.map((k) => [k, false])), rows: false }));
  };
  const move = (i: number, dir: -1 | 1) =>
    setRows((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const diffOf = (r: RowState) => {
    const s = parseQty(r.system);
    const a = parseQty(r.actual);
    return s === null || a === null ? null : lineDiff({ SYSTEM_QTY: s, ACTUAL_QTY: a });
  };
  const totals = diffTotals(
    rows.filter(isUsed).map((r) => ({ SYSTEM_QTY: parseQty(r.system) ?? 0, ACTUAL_QTY: parseQty(r.actual) ?? 0 })),
  );

  const reset = () => {
    setRows([newRow(), newRow(), newRow()]);
    setErrors({});
  };

  const read = (): InventoryAdjustment | null => {
    const errs: Record<string, boolean> = {};
    const used = rows.filter(isUsed);
    if (!used.length) errs.rows = true;
    used.forEach((r) => {
      if (!r.barcode.trim()) errs[`b${r.key}`] = true;
      if (!r.name.trim()) errs[`n${r.key}`] = true;
      if (parseQty(r.system) === null) errs[`s${r.key}`] = true;
      if (parseQty(r.actual) === null) errs[`a${r.key}`] = true;
      if (!r.reason.trim()) errs[`r${r.key}`] = true;
    });
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error(errs.rows ? 'Add at least one product' : 'Fill the highlighted fields — every line needs a reason');
      return null;
    }
    return {
      DATE: init?.DATE || uaeToday(),
      LINES: used.map((r) => ({ BARCODE: r.barcode.trim(), PRODUCT_NAME: r.name.trim(), SYSTEM_QTY: parseQty(r.system) as number, ACTUAL_QTY: parseQty(r.actual) as number, REASON: r.reason.trim() })),
    };
  };

  useEffect(() => {
    ctx.registerSave(() => {
      const f = read();
      return (
        f && {
          TITLE: `Inventory Adjustment · ${formatDate(f.DATE)} · ${f.LINES.length} item${f.LINES.length === 1 ? '' : 's'}`,
          DOC_DATE: f.DATE,
          AMOUNT: null,
          DATA: f,
          afterSave: async (saved) => {
            const { generateInventoryAdjustmentPdf } = await import('./InventoryAdjustmentPdf');
            await generateInventoryAdjustmentPdf(f, saved.REF_NO);
          },
        }
      );
    });
  });

  return (
    <div className="space-y-4">
      {actionsEl &&
        createPortal(
          <button type="button" onClick={reset} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 flex items-center justify-center" title="Clear" aria-label="Clear">
            <RotateCcw className="w-4 h-4" />
          </button>,
          actionsEl,
        )}

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="h-1.5 bg-[#182E56]" />
        <div className="h-[2px] bg-[#C4A052]" />
        <div className="p-5 sm:p-7">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Products *</span>
            <button
              type="button"
              onClick={() => { setRows((p) => [...p, newRow()]); clearErr('rows'); }}
              className="h-8 px-3 rounded-lg bg-[#182E56] text-[#C4A052] text-xs font-black inline-flex items-center gap-1.5 hover:brightness-110"
            >
              <Plus className="w-3.5 h-3.5" /> Add Line
            </button>
          </div>
          <div className={`rounded-2xl border border-slate-100 overflow-x-auto ${errors.rows ? 'ring-2 ring-red-300' : ''}`}>
            <div className="min-w-[1100px]">
              <div className={`${GRID} max-sm:hidden bg-[#F5F7FB] px-3 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 text-center`}>
                <span>Move</span>
                <span>#</span>
                <span>Barcode</span>
                <span>Product Name</span>
                <span>System Qty</span>
                <span>Actual Qty</span>
                <span>Difference</span>
                <span />
              </div>
              {rows.map((r, i) => {
                const d = diffOf(r);
                return (
                  <div key={r.key} className="border-t border-slate-100 px-3 py-2 space-y-2">
                  <div className={`${GRID} items-center`}>
                    <div className="flex items-center justify-center gap-1">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-25 disabled:hover:bg-transparent flex items-center justify-center" title="Move up">
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-25 disabled:hover:bg-transparent flex items-center justify-center" title="Move down">
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </div>
                    <span className="text-xs font-black text-slate-400 text-center">{i + 1}</span>
                    <FieldCell label="Barcode">
                      <ProductInput mode="barcode" products={products} value={r.barcode} onChange={(v) => patch(r.key, { barcode: v }, `b${r.key}`)} onPick={(p) => fillProduct(r.key, p)} placeholder="Barcode" className={`${field} h-10 px-3 text-center font-mono ${err(`b${r.key}`)}`} />
                    </FieldCell>
                    <FieldCell label="Product Name">
                      <ProductInput mode="name" products={products} value={r.name} onChange={(v) => patch(r.key, { name: v }, `n${r.key}`)} onPick={(p) => fillProduct(r.key, p)} dir="auto" placeholder="Product name" className={`${field} h-10 px-3 ${err(`n${r.key}`)}`} />
                    </FieldCell>
                    <FieldCell label="System Qty">
                      <input value={r.system} onChange={(e) => patch(r.key, { system: cleanQty(e.target.value) }, `s${r.key}`)} inputMode="decimal" placeholder="0" className={`${field} h-10 px-3 text-center font-black ${err(`s${r.key}`)}`} />
                    </FieldCell>
                    <FieldCell label="Actual Qty">
                      <input value={r.actual} onChange={(e) => patch(r.key, { actual: cleanQty(e.target.value) }, `a${r.key}`)} inputMode="decimal" placeholder="0" className={`${field} h-10 px-3 text-center font-black ${err(`a${r.key}`)}`} />
                    </FieldCell>
                    <FieldCell label="Difference">
                      <span className={`h-10 rounded-xl flex items-center justify-center text-sm font-black ${d === null ? 'text-slate-300' : d > 0 ? 'bg-emerald-50 text-emerald-700' : d < 0 ? 'bg-red-50 text-red-600' : 'bg-slate-50 text-slate-500'}`}>
                        {d === null ? '—' : formatDiff(d)}
                      </span>
                    </FieldCell>
                    <button type="button" onClick={() => setRows((p) => (p.length > 1 ? p.filter((x) => x.key !== r.key) : [newRow()]))} className="w-9 h-9 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center" title="Remove line">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2 max-sm:block">
                    <span className="max-sm:block max-sm:!w-full max-sm:mb-1 w-[4.5rem] shrink-0 text-center text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Reason</span>
                    <input value={r.reason} onChange={(e) => patch(r.key, { reason: e.target.value }, `r${r.key}`)} dir="auto" maxLength={200} placeholder="Reason (required)" className={`${field} h-10 px-3 ${err(`r${r.key}`)}`} />
                  </div>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-3 bg-[#182E56] px-4 py-3">
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-[#C4A052]">Total</span>
              <span className="text-sm font-black text-white">
                System {formatQty(totals.system)} · Actual {formatQty(totals.actual)} · Difference {formatDiff(totals.diff)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
