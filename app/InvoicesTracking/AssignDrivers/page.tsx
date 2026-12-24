'use client';

// Assign Drivers: upload invoice numbers + driver names, the invoices come up in a table with their current driver
// and the new one. A driver name that is not a registered user stays editable (search the users or rename it);
// nothing is saved until every driver name is a registered user.

import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, Loader2, Save, Trash2, Upload } from 'lucide-react';
import { bhs_supabas } from '@/app/api/Supabase/secureDb';
import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';
import { toast } from '@/app/Components/Notification';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import { useInvoicesTrackingData } from '../Context/InvoicesTrackingDataContext';
import { usePermissions } from '../Hooks/usePermissions';
import { TRACKING_TABLE, deliveryUpdate } from '../Utils/TrackingTable';
import NoPermission from '@/app/Components/DataState/NoPermission';

type Row = { key: number; invoice: string; driverText: string; driverId: string | null };
let rowKey = 0;

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const cell = (r: Record<string, any>, names: string[]) => {
  const k = Object.keys(r).find((x) => names.includes(norm(x)));
  return k ? String(r[k] ?? '').trim() : '';
};

/** Search the users or type another name; the name is taken when you leave the box (or pick from the list). */
function DriverBox({ value, options, onCommit }: { value: string; options: string[]; onCommit: (name: string) => void }) {
  const [text, setText] = useState(value);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => setText(value), [value]);
  const q = text.trim().toLowerCase();
  const list = options.filter((n) => !q || n.toLowerCase().includes(q)).slice(0, 50);
  useEffect(() => {
    if (!rect) return;
    const off = () => setRect(null);
    window.addEventListener('scroll', off, true);
    window.addEventListener('resize', off);
    return () => {
      window.removeEventListener('scroll', off, true);
      window.removeEventListener('resize', off);
    };
  }, [rect]);
  const commit = (name: string) => {
    setRect(null);
    onCommit(name);
  };
  return (
    <>
      <input
        ref={ref}
        value={text}
        dir="auto"
        onChange={(e) => {
          setText(e.target.value);
          setRect(ref.current?.getBoundingClientRect() ?? null);
        }}
        onFocus={(e) => setRect(e.currentTarget.getBoundingClientRect())}
        onBlur={() => commit(text)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setText(value);
            setRect(null);
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            if (list.length === 1 && q) commit(list[0]);
            else ref.current?.blur();
          }
        }}
        placeholder="Search or rename…"
        className="w-full min-w-[220px] h-10 px-3 rounded-xl border border-red-200 bg-red-50/40 text-center text-sm font-bold text-black focus:outline-none focus:ring-2 focus:ring-black/5"
      />
      {rect && list.length > 0 && (
        <div className="fixed z-[80] bg-white rounded-xl border border-gray-200 shadow-xl p-1.5 max-h-[260px] overflow-y-auto" style={{ top: rect.bottom + 4, left: rect.left, width: Math.max(rect.width, 240) }}>
          {list.map((n) => (
            <button key={n} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => commit(n)} dir="auto" className="w-full px-3 py-2 rounded-lg text-left text-[13px] font-bold text-slate-700 hover:bg-amber-50">
              {n}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export default function AssignDriversPage() {
  const { orders, users, loading, refresh } = useInvoicesTrackingData();
  const { canEdit } = usePermissions();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<'' | 'read' | 'save'>('');
  const fileRef = useRef<HTMLInputElement>(null);

  const userByName = useMemo(() => new Map(users.map((u: any) => [norm(u.NAME), u])), [users]);
  const userById = useMemo(() => new Map(users.map((u: any) => [String(u.ID), u])), [users]);
  const userNames = useMemo(() => users.map((u: any) => String(u.NAME || '').trim()).filter(Boolean).sort((a, b) => a.localeCompare(b)), [users]);
  const ordersByInvoice = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const o of orders) {
      const k = norm(o.INVOICE_ID);
      if (!k) continue;
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(o);
    }
    return m;
  }, [orders]);

  const resolve = (name: string): { driverText: string; driverId: string | null } => {
    const u = userByName.get(norm(name));
    return u ? { driverText: String(u.NAME), driverId: String(u.ID) } : { driverText: name.trim(), driverId: null };
  };

  const view = useMemo(
    () =>
      rows.map((r) => {
        const found = ordersByInvoice.get(norm(r.invoice)) || [];
        const current = found.map((o) => o.deliveries?.[0]?.DRIVERS_NAME).find(Boolean);
        const currentName = current ? String(userById.get(String(current))?.NAME || current) : '';
        const changed = found.length > 0 && !!r.driverId && found.some((o) => String(o.deliveries?.[0]?.DRIVERS_NAME ?? '') !== r.driverId);
        return { r, found, currentName, changed };
      }),
    [rows, ordersByInvoice, userById],
  );

  const unresolved = view.filter((v) => v.found.length > 0 && !v.r.driverId).length;
  const notFound = view.filter((v) => v.found.length === 0).length;
  const toSave = view.filter((v) => v.changed);
  const canSave = canEdit && unresolved === 0 && toSave.length > 0 && busy === '';

  const downloadTemplate = () =>
    exportStyledExcel([{ 'Invoice ID': 'INV-001', 'Driver Name': 'Driver name' }], 'Assign_Drivers_Template', { sheetName: 'Assign Drivers' });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy('read');
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const data = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' }) as any[];
      const next: Row[] = [];
      const seen = new Set<string>();
      for (const d of data) {
        const invoice = cell(d, ['invoice id', 'invoice', 'invoice no', 'invoice number', 'invoice no.']);
        const driver = cell(d, ['driver name', 'driver', 'drivers name', 'driver id']);
        if (!invoice) continue;
        const k = norm(invoice);
        if (seen.has(k)) {
          // the same invoice twice: the last driver wins
          const i = next.findIndex((x) => norm(x.invoice) === k);
          next[i] = { ...next[i], ...resolve(driver) };
          continue;
        }
        seen.add(k);
        next.push({ key: ++rowKey, invoice, ...resolve(driver) });
      }
      if (!next.length) toast.error('No rows found: the file needs the columns Invoice ID and Driver Name');
      setRows(next);
    } catch {
      toast.error('Could not read the Excel file');
    } finally {
      setBusy('');
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async () => {
    if (!canSave) return;
    setBusy('save');
    try {
      const jobs: { id: string; fields: Record<string, unknown> }[] = [];
      for (const v of toSave) {
        for (const o of v.found) {
          if (String(o.deliveries?.[0]?.DRIVERS_NAME ?? '') === v.r.driverId) continue;
          // an invoice that never had a driver also starts its delivery; the others only change the driver
          const fields = o.deliveries?.[0] ? { DRIVERS_NAME: v.r.driverId } : { DRIVERS_NAME: v.r.driverId, STATUS: 'Dispatched', DISPATCH_TIME: new Date().toISOString() };
          jobs.push({ id: String(o.ID), fields: deliveryUpdate(fields) });
        }
      }
      for (let i = 0; i < jobs.length; i += 10) {
        const results = await Promise.all(jobs.slice(i, i + 10).map((j) => bhs_supabas.from(TRACKING_TABLE).update(j.fields).eq('ID', j.id)));
        const bad = results.find((x: any) => x.error);
        if (bad) throw (bad as any).error;
      }
      toast.success(`Driver updated on ${jobs.length} invoice${jobs.length === 1 ? '' : 's'}`);
      setRows([]);
      await refresh();
    } catch (e: any) {
      toast.error(e?.message || 'Could not save the drivers');
    } finally {
      setBusy('');
    }
  };

  if (loading) return <TabLoader />;

  const btn = 'h-12 w-56 px-5 rounded-2xl text-xs font-black uppercase tracking-widest inline-flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h1 className="text-4xl font-normal text-black tracking-tighter">Assign Drivers</h1>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          <button type="button" onClick={() => void downloadTemplate()} className={`${btn} bg-gray-100 text-gray-700 hover:bg-gray-200`}>
            <Download className="w-4 h-4" /> Template
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={!canEdit || busy !== ''} className={`${btn} bg-white border border-gray-200 text-black hover:border-black`}>
            {busy === 'read' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Upload Excel
          </button>
          <button type="button" onClick={() => void save()} disabled={!canSave} className={`${btn} !w-auto bg-black text-[#D4AF37] hover:bg-gray-900 shadow-lg`}>
            {busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save{toSave.length ? ` (${toSave.length})` : ''}
          </button>
        </div>
      </div>

      {!canEdit ? (
        <NoPermission message="You don't have permission to change the drivers." />
      ) : rows.length === 0 ? (
        <NoData title="Upload invoices" message="Upload an Excel file with the columns Invoice ID and Driver Name." />
      ) : (
        <div className="bg-white rounded-[2rem] border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-center">
              <thead>
                <tr className="bg-black text-white text-[10px] font-black uppercase tracking-[0.2em]">
                  <th className="px-5 py-4 w-14">#</th>
                  <th className="px-4 py-4">Invoice ID</th>
                  <th className="px-4 py-4">Customer</th>
                  <th className="px-4 py-4">Current Driver</th>
                  <th className="px-4 py-4">New Driver</th>
                  <th className="px-5 py-4 w-16" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {view.map(({ r, found, currentName, changed }, i) => (
                  <tr key={r.key} className={found.length === 0 ? 'bg-red-50/30' : 'hover:bg-gray-50/60'}>
                    <td className="px-5 py-3 text-xs font-black text-gray-300">{i + 1}</td>
                    <td className="px-4 py-3 font-mono font-bold text-black">{r.invoice}</td>
                    <td className="px-4 py-3 font-bold text-gray-700" dir="auto">
                      {found.length === 0 ? <span className="text-red-500 font-black text-xs uppercase tracking-widest">Not found</span> : found[0].bhs_CUSTOMERS?.['CUSTOMER SUB NAME'] || found[0].bhs_CUSTOMERS?.['CUSTOMER NAME'] || found[0].CUSTOMER_ID || '-'}
                    </td>
                    <td className="px-4 py-3 font-bold text-gray-500" dir="auto">{found.length === 0 ? '' : currentName || '-'}</td>
                    <td className="px-4 py-3">
                      {found.length === 0 ? (
                        <span className="font-bold text-gray-300" dir="auto">{r.driverText || '-'}</span>
                      ) : r.driverId ? (
                        <span className={`font-black ${changed ? 'text-[#B8860B]' : 'text-gray-400'}`} dir="auto" onClick={() => setRows((p) => p.map((x) => (x.key === r.key ? { ...x, driverId: null } : x)))} title="Click to change">
                          {r.driverText}
                          {!changed && <span className="ml-2 text-[10px] font-black uppercase tracking-widest text-gray-300">same</span>}
                        </span>
                      ) : (
                        <DriverBox value={r.driverText} options={userNames} onCommit={(name) => setRows((p) => p.map((x) => (x.key === r.key ? { ...x, ...resolve(name) } : x)))} />
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <button type="button" onClick={() => setRows((p) => p.filter((x) => x.key !== r.key))} className="w-9 h-9 rounded-lg text-gray-300 hover:text-red-600 hover:bg-red-50 inline-flex items-center justify-center" title="Remove" aria-label="Remove">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-6 py-4 bg-gray-50/60 border-t border-gray-100 text-xs font-black uppercase tracking-widest text-gray-400">
            <span>{rows.length} invoices</span>
            <span className="text-[#B8860B]">{toSave.length} to update</span>
            {unresolved > 0 && <span className="text-red-500">{unresolved} driver not registered</span>}
            {notFound > 0 && <span className="text-red-500">{notFound} invoice not found</span>}
          </div>
        </div>
      )}
    </div>
  );
}
