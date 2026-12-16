'use client';

import { useMemo, useRef, useState } from 'react';
import { Download, Loader2, Save, Upload, X } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { toast } from '@/app/Components/Notification';
import { importStaffAdvancePayments, saveStaffAdvancePayment } from '../Service/StaffAdvancesService';
import { downloadStaffAdvancePaymentsTemplate, readStaffAdvancePaymentsExcel, type ParsedPaymentRow } from '../Utils/StaffAdvancesPaymentsImport';
import Dropdown from '../Utils/Dropdown';
import { allocateOldestFirst, byOldest, fmtDate, isZero, money, round2, type AdvData } from '../Utils/StaffAdvancesTypes';

const CARD = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';
const TH = 'px-3 py-3 text-center text-[11px] font-black uppercase tracking-wider';
const INPUT = 'px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]';
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const BTN = 'h-10 w-10 shrink-0 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm disabled:opacity-50';
const nameKey = (v: string) => v.replace(/\s+/g, ' ').trim().toLowerCase();

type PreviewRow = {
  row: number;
  employee: string; // as it is saved (matched to an existing employee)
  typed: string;
  date: string;
  note: string;
  amount: number;
  open: number;
  lines: number;
  status: 'ready' | 'warn' | 'dup' | 'error';
  msg: string;
  include: boolean;
};
const typing = (v: string) => v.replace(/[^\d.]/g, '');

export default function PaymentsTab({ data, onChanged }: { data: AdvData; onChanged: () => void }) {
  const [employee, setEmployee] = useState('');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [dist, setDist] = useState('');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [parsed, setParsed] = useState<ParsedPaymentRow[] | null>(null);
  const [override, setOverride] = useState<Record<number, boolean>>({});
  // employee picked by hand for a row of the file (when the name in the file is not found)
  const [renamed, setRenamed] = useState<Record<number, string>>({});
  const [importing, setImporting] = useState(false);

  const employees = useMemo(() => {
    const open = new Map<string, number>();
    data.lines.forEach((l) => open.set(l.employee, round2((open.get(l.employee) || 0) + l.open)));
    return Array.from(open.entries())
      .filter(([, v]) => v > 0.004)
      .map(([e]) => e)
      .sort((a, b) => a.localeCompare(b));
  }, [data.lines]);

  // only lines still owed by the employee (credits stay out of the payment)
  const openLines = useMemo(
    () =>
      data.lines
        .filter((l) => l.employee === employee && l.open > 0.004)
        .sort((a, b) => {
          // oldest first; lines with no date go to the end
          if (!a.date !== !b.date) return a.date ? -1 : 1;
          return a.date.localeCompare(b.date) || (a.reference || '').localeCompare(b.reference || '') || a.id.localeCompare(b.id);
        }),
    [data.lines, employee]
  );
  const total = round2(openLines.reduce((s, l) => s + (Number(amounts[l.id]) || 0), 0));
  const extra = round2(openLines.reduce((t, l) => t + Math.max(0, (Number(amounts[l.id]) || 0) - l.open), 0)); // paid above what was open: becomes a credit for the employee


  // what every row of the uploaded file would do, in file order (an earlier row uses up open amounts for the next one of the same employee)
  const preview = useMemo<PreviewRow[]>(() => {
    if (!parsed) return [];
    const names = new Map<string, string>();
    data.lines.forEach((l) => names.set(nameKey(l.employee), l.employee));
    const open = new Map<string, { id: string; open: number }[]>();
    data.lines
      .filter((l) => l.open > 0.004)
      .sort(byOldest)
      .forEach((l) => open.set(l.employee, [...(open.get(l.employee) || []), { id: l.id, open: l.open }]));
    const out: PreviewRow[] = [];
    for (const parsedRow of parsed) {
      const r = { ...parsedRow, employee: renamed[parsedRow.row] ?? parsedRow.employee };
      const base = { row: r.row, typed: r.employee, date: r.date || today(), note: r.note, amount: round2(r.amount) };
      const emp = names.get(nameKey(r.employee));
      const fail = (msg: string): PreviewRow => ({ ...base, employee: emp || r.employee, open: 0, lines: 0, status: 'error', msg, include: false });
      if (!r.employee) { out.push(fail('Employee is empty')); continue; }
      if (!Number.isFinite(r.amount) || r.amount <= 0) { out.push(fail('Invalid amount')); continue; }
      if (r.dateBad) { out.push(fail('Invalid date')); continue; }
      if (!emp) { out.push(fail('Employee not found')); continue; }
      const list = open.get(emp) || [];
      if (list.length === 0) { out.push(fail('No open lines')); continue; }
      const totalOpen = round2(list.reduce((t, l) => t + l.open, 0));
      const dup = data.payments.some((p) => p.employee === emp && p.date === base.date && Math.abs(p.total - base.amount) < 0.005);
      const include = override[r.row] ?? !dup;
      const allocs = allocateOldestFirst(list, base.amount);
      const over = round2(base.amount - totalOpen);
      out.push({
        ...base,
        employee: emp,
        open: totalOpen,
        lines: allocs.length,
        status: dup ? 'dup' : over > 0.004 ? 'warn' : 'ready',
        msg: dup ? 'Same payment already exists' : over > 0.004 ? `${money(over)} more than open — stays as a credit` : '',
        include,
      });
      if (include) {
        allocs.forEach((a) => {
          const item = list.find((x) => x.id === a.lineId);
          if (item) item.open = round2(item.open - a.amount);
        });
        open.set(emp, list.filter((x) => x.open > 0.004));
      }
    }
    return out;
  }, [parsed, override, renamed, data.lines, data.payments]);
  const toImport = preview.filter((r) => r.include);

  const onFile = async (f?: File) => {
    if (!f) return;
    setReading(true);
    try {
      const rows = await readStaffAdvancePaymentsExcel(f);
      if (rows.length === 0) toast.error('The file has no payment rows.');
      else {
        setOverride({});
        setRenamed({});
        setParsed(rows);
      }
    } catch (e: any) {
      toast.error(e?.message || 'Could not read the file.');
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const runImport = async () => {
    setImporting(true);
    const res = await importStaffAdvancePayments(toImport.map((r) => ({ row: r.row, employee: r.employee, date: r.date, note: r.note, amount: r.amount })));
    setImporting(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    if (res.failed.length) toast.error(`${res.created} payments saved, ${res.failed.length} failed (row ${res.failed[0].row}: ${res.failed[0].error})`);
    else toast.success(`${res.created} payments saved.`);
    setParsed(null);
    onChanged();
  };

  const pickEmployee = (e: string) => {
    setEmployee(e);
    setAmounts({});
    setDist('');
  };

  // spread an amount over the open lines, oldest first; anything above the total open lands on the newest line as a credit
  const distribute = (raw: string) => {
    const v = typing(raw);
    setDist(v);
    let left = Number(v) || 0;
    const next: Record<string, string> = {};
    openLines.forEach((l, i) => {
      if (left <= 0.004) return;
      const part = i === openLines.length - 1 ? left : Math.min(left, l.open);
      next[l.id] = String(round2(part));
      left = round2(left - part);
    });
    setAmounts(next);
  };

  const save = async () => {
    setSaving(true);
    const res = await saveStaffAdvancePayment({
      employee,
      date,
      note,
      allocations: openLines.map((l) => ({ lineId: l.id, amount: Number(amounts[l.id]) || 0 })).filter((a) => a.amount > 0),
    });
    setSaving(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(`Payment #${res.no} saved.`);
    setAmounts({});
    setDist('');
    setNote('');
    onChanged();
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Payments</h2>
        <div className="flex items-center gap-2">
          <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          <button onClick={() => void downloadStaffAdvancePaymentsTemplate()} className={BTN} title="Download payments template" aria-label="Download payments template">
            <Download className="h-4 w-4" />
          </button>
          <button onClick={() => fileRef.current?.click()} disabled={reading} className={BTN} title="Upload payments Excel" aria-label="Upload payments Excel">
            {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className={`${CARD} p-5 space-y-4`}>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[11px] font-black uppercase tracking-wider text-slate-400">
            Employee
            <Dropdown value={employee} onChange={pickEmployee} options={employees} placeholder="Choose employee…" searchable className="min-w-[300px] normal-case tracking-normal" />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-black uppercase tracking-wider text-slate-400">
            Amount
            <input
              inputMode="decimal"
              placeholder="0.00"
              value={dist}
              disabled={!employee || openLines.length === 0}
              onChange={(e) => distribute(e.target.value)}
              className={`${INPUT} w-36 text-center font-mono font-bold text-slate-800 disabled:opacity-50`}
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-black uppercase tracking-wider text-slate-400">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${INPUT} text-slate-800 font-bold`} />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-black uppercase tracking-wider text-slate-400 flex-1 min-w-[200px]">
            Note
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. September salary deduction" className={`${INPUT} text-slate-800 normal-case tracking-normal`} />
          </label>
        </div>

        {employee && (
          openLines.length === 0 ? (
            <p className="text-sm font-bold text-slate-400">No open lines for this employee.</p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-slate-100">
                <table className="w-full text-sm">
                  <thead className="bg-slate-900 text-white">
                    <tr>
                      <th className={TH}>Date</th>
                      <th className={TH}>Category</th>
                      <th className={TH}>Reference</th>
                      <th className={TH}>Description</th>
                      <th className={TH}>Open</th>
                      <th className={TH}>Pay Now</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 text-center">
                    {openLines.map((l) => {
                      const v = Number(amounts[l.id]) || 0;
                      return (
                        <tr key={l.id} className="hover:bg-slate-50/60">
                          <td className="px-3 py-2 whitespace-nowrap">{fmtDate(l.date)}</td>
                          <td className="px-3 py-2 text-[11px] font-black uppercase tracking-wide text-slate-500">{l.category || 'OTHER'}</td>
                          <td className="px-3 py-2 font-mono text-xs">{l.reference || '-'}</td>
                          <td className="px-3 py-2 text-xs text-slate-600 max-w-[380px]">{l.description || '-'}</td>
                          <td className="px-3 py-2 font-mono font-bold tabular-nums text-[#B8860B]">{money(l.open)}</td>
                          <td className="px-3 py-2">
                            <div className="flex items-center justify-center gap-1.5">
                              <input
                                inputMode="decimal"
                                placeholder="0"
                                value={amounts[l.id] ?? ''}
                                onChange={(e) => {
                                  setDist('');
                                  setAmounts((p) => ({ ...p, [l.id]: typing(e.target.value) }));
                                }}
                                className={`${INPUT} w-28 text-center font-mono ${v > l.open + 0.004 ? 'border-amber-400 bg-amber-50' : ''}`}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setDist('');
                                  setAmounts((p) => ({ ...p, [l.id]: String(l.open) }));
                                }}
                                className="px-2 py-1.5 rounded-lg text-[11px] font-black text-slate-500 bg-slate-100 hover:bg-slate-200"
                                title="Pay the full open amount"
                              >
                                Full
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-bold text-slate-500">
                  Total payment <span className="ml-2 font-mono text-lg font-black text-slate-900">{money(total)}</span> AED
                  {extra > 0 && <span className="ml-3 text-amber-600">{money(extra)} is more than what is open — it stays as a credit for the employee</span>}
                </p>
                <button
                  onClick={() => void save()}
                  disabled={saving || isZero(total)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Payment
                </button>
              </div>
            </>
          )
        )}
      </div>

      {!employee && <NoData title="No employee selected" message="Choose an employee above to see the lines that are still open." />}

      {parsed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && !importing && setParsed(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="text-lg font-black text-slate-900">Import payments</h2>
              <button onClick={() => setParsed(null)} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto px-6 py-4">
              <div className="overflow-x-auto rounded-xl border border-slate-100">
                <table className="w-full text-sm">
                  <thead className="bg-slate-900 text-white">
                    <tr>
                      <th className={TH}>Row</th>
                      <th className={TH}>Employee</th>
                      <th className={TH}>Date</th>
                      <th className={TH}>Amount</th>
                      <th className={TH}>Open</th>
                      <th className={TH}>Lines</th>
                      <th className={TH}>Status</th>
                      <th className={TH}>Import</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 text-center">
                    {preview.map((r) => (
                      <tr key={r.row} className={r.status === 'error' ? 'bg-rose-50/50' : r.status === 'dup' ? 'bg-slate-50' : ''}>
                        <td className="px-3 py-2 font-mono text-xs text-slate-400">{r.row}</td>
                        <td className="px-3 py-2 font-bold text-slate-800">
                          <Dropdown
                            value={r.employee}
                            onChange={(v) => setRenamed((p) => ({ ...p, [r.row]: v }))}
                            options={employees}
                            placeholder="Choose employee…"
                            searchable
                            className="min-w-[240px] normal-case"
                          />
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">{fmtDate(r.date)}</td>
                        <td className="px-3 py-2 font-mono font-bold tabular-nums text-emerald-600">{Number.isFinite(r.amount) ? money(r.amount) : '-'}</td>
                        <td className="px-3 py-2 font-mono tabular-nums text-[#B8860B]">{r.status === 'error' ? '-' : money(r.open)}</td>
                        <td className="px-3 py-2 font-mono">{r.status === 'error' ? '-' : r.lines}</td>
                        <td className={`px-3 py-2 text-xs font-bold ${r.status === 'error' ? 'text-rose-600' : r.status === 'warn' ? 'text-amber-600' : r.status === 'dup' ? 'text-slate-500' : 'text-emerald-600'}`}>
                          {r.status === 'ready' ? 'Ready' : r.msg}
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={r.include}
                            disabled={r.status === 'error'}
                            onChange={(e) => setOverride((p) => ({ ...p, [r.row]: e.target.checked }))}
                            className="h-4 w-4 accent-slate-900 disabled:opacity-30"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50/60">
              <p className="text-sm font-bold text-slate-500">
                {toImport.length} of {preview.length} rows · total <span className="ml-1 font-mono font-black text-slate-900">{money(round2(toImport.reduce((t, r) => t + r.amount, 0)))}</span> AED
              </p>
              <div className="flex gap-2">
                <button onClick={() => setParsed(null)} className="px-4 h-10 rounded-xl text-sm font-bold text-slate-500 bg-slate-100 hover:bg-slate-200">Cancel</button>
                <button onClick={() => void runImport()} disabled={importing || toImport.length === 0} className="inline-flex items-center gap-2 px-5 h-10 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 disabled:opacity-40">
                  {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Import {toImport.length} payments
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
