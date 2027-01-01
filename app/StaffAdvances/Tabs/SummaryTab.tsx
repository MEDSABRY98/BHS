'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, ChevronRight, Combine, Eye, EyeOff, FileSpreadsheet, FileText, Loader2, Pencil, Save, Search, Trash2, X } from 'lucide-react';
import Dropdown from '../Utils/Dropdown';
import { exportStaffAdvanceStatementExcel, exportStaffAdvanceStatementPdf, type StatementScope } from '../Utils/StaffAdvancesStatement';
import NoData from '@/app/Components/DataState/NoDataTab';
import { toast } from '@/app/Components/Notification';
import { exportStyledExcelWorkbook } from '@/app/Components/Export/ExcelExport';
import { deleteStaffAdvanceLine, deleteStaffAdvancePayment, renameStaffAdvanceEmployee, updateStaffAdvanceLine, updateStaffAdvancePayment } from '../Service/StaffAdvancesService';
import { CATEGORIES, fmtDate, isZero, money, round2, type AdvData, type AdvLine, type AdvPayment } from '../Utils/StaffAdvancesTypes';
import ConfirmDialog from '@/app/Components/Dialog/ConfirmDialog';
import { useModuleRights } from '@/app/Components/Auth/UseModuleRights';

const CARD = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';
const TH = 'px-4 py-3 text-center text-[11px] font-black uppercase tracking-wider';
const catRank = (c: string) => {
  const i = CATEGORIES.indexOf(c);
  return i === -1 ? CATEGORIES.length - 1 : i;
};

interface Props {
  data: AdvData;
  canDeleteLines: boolean;
  canDeletePayments: boolean;
  onChanged: () => void;
}

export default function SummaryTab({ data, canDeleteLines, canDeletePayments, onChanged }: Props) {
  const [search, setSearch] = useState('');
  const [showSettled, setShowSettled] = useState(false);
  const [showNegative, setShowNegative] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);

  const { rows, cats } = useMemo(() => {
    const by = new Map<string, Map<string, number>>();
    for (const l of data.lines) {
      const m = by.get(l.employee) || new Map<string, number>();
      // UNCLASSIFIED is not one of the module's categories (it only exists on stored lines), so it counts under OTHER
      const cat = !l.category || l.category === 'UNCLASSIFIED' ? 'OTHER' : l.category;
      m.set(cat, round2((m.get(cat) || 0) + l.open));
      by.set(l.employee, m);
    }
    const catSet = new Set<string>();
    const list = Array.from(by.entries()).map(([employee, m]) => {
      const total = round2(Array.from(m.values()).reduce((s, v) => s + v, 0));
      m.forEach((v, c) => {
        if (!isZero(v)) catSet.add(c);
      });
      const own = data.lines.filter((l) => l.employee === employee);
      const amount = round2(own.reduce((s, l) => s + l.amount, 0));
      const openCount = own.filter((l) => !isZero(l.open)).length;
      return { employee, byCat: m, total, amount, openCount };
    });
    return {
      rows: list.sort((a, b) => a.employee.localeCompare(b.employee)),
      cats: Array.from(catSet).sort((a, b) => catRank(a) - catRank(b) || a.localeCompare(b)),
    };
  }, [data.lines]);

  const shown = rows.filter((r) => (showNegative || r.total >= 0 || isZero(r.total)) && (showSettled || !isZero(r.total) || cats.some((c) => !isZero(r.byCat.get(c) || 0))) && r.employee.toLowerCase().includes(search.trim().toLowerCase()));
  const grand = round2(shown.reduce((s, r) => s + r.total, 0));

  const grandAmount = round2(shown.reduce((s, r) => s + r.amount, 0));
  const grandCount = shown.reduce((s, r) => s + r.openCount, 0);

  const [pdfFor, setPdfFor] = useState<string | null>(null); // the employee whose PDF is being asked for
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const downloadPdf = async (employee: string, scope: StatementScope) => {
    setPdfBusy(employee);
    try {
      await exportStaffAdvanceStatementPdf(employee, data, scope);
    } catch (e: any) {
      toast.error(e?.message || 'Download failed');
    } finally {
      setPdfBusy(null);
    }
  };

  const exportExcel = async () => {
    const tableRows = shown.map((r) => ({ Employee: r.employee, 'Total Amount': r.amount, 'Open Amount': r.total, 'Open Lines': r.openCount }));
    const sheetCats = cats.filter((c) => shown.some((r) => !isZero(r.byCat.get(c) || 0))).sort((a, b) => a.localeCompare(b));
    const sheetRows = shown.map((r) => {
      const o: Record<string, string | number> = { Employee: r.employee };
      sheetCats.forEach((c) => (o[c] = r.byCat.get(c) || 0));
      o['Total Open'] = r.total;
      return o;
    });
    await exportStyledExcelWorkbook([{ name: 'Summary', data: tableRows, options: { numericColumns: ['Total Amount', 'Open Amount'] } }, { name: 'Open by Category', data: sheetRows, options: { numericColumns: [...sheetCats, 'Total Open'] } }], 'Staff_Advances_Open_Balance');
  };

  // merge employees: tick two or more rows, choose the name to keep; the rest move under it
  const rights = useModuleRights('staff-advances');
  const canMerge = canDeleteLines && rights.canEdit;
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const tickedNames = rows.map((r) => r.employee).filter((n) => ticked.has(n));
  const [keep, setKeep] = useState<string | null>(null); // the name to keep (null = dialog closed)
  const [mergingRows, setMergingRows] = useState(false);
  const tick = (name: string, on: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });

  const mergeRows = async () => {
    if (!keep) return;
    setMergingRows(true);
    let failed = '';
    for (const name of tickedNames) {
      if (name === keep) continue;
      const res = await renameStaffAdvanceEmployee(name, keep);
      if (!res.success) {
        failed = res.error;
        break;
      }
    }
    setMergingRows(false);
    setKeep(null);
    if (failed) toast.error(failed);
    else {
      toast.success('Rows merged.');
      setTicked(new Set());
    }
    onChanged();
  };

  if (selected) return <EmployeeView employee={selected} data={data} canDeleteLines={canDeleteLines} canDeletePayments={canDeletePayments} onBack={() => setSelected(null)} onChanged={onChanged} onRenamed={setSelected} />;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Summary</h2>
          <button
            type="button"
            onClick={() => setShowNegative((v) => !v)}
            aria-pressed={!showNegative}
            className={`h-10 w-40 shrink-0 flex items-center justify-center gap-2 rounded-xl border text-xs font-black transition-all shadow-sm ${showNegative ? 'bg-white border-slate-200 text-slate-600 hover:border-[#D4AF37]' : 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'}`}
          >
            {showNegative ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {showNegative ? 'Hide negative' : 'Show negative'}
          </button>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canMerge && tickedNames.length > 1 && (
            <>
              <button type="button" onClick={() => setKeep(tickedNames[0])} className="h-10 w-32 shrink-0 flex items-center justify-center gap-2 rounded-xl bg-[#B8860B] text-white text-xs font-black shadow-sm hover:bg-[#9A700A]">
                <Combine className="h-4 w-4" /> Merge ({tickedNames.length})
              </button>
              <button type="button" onClick={() => setTicked(new Set())} className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-rose-600" title="Clear selection" aria-label="Clear selection">
                <X className="h-4 w-4" />
              </button>
            </>
          )}
          <label className="flex items-center gap-2 text-xs font-bold text-slate-500 select-none cursor-pointer">
            <input type="checkbox" checked={showSettled} onChange={(e) => setShowSettled(e.target.checked)} className="accent-[#B8860B]" /> Show settled
          </label>
          <div className="relative">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employee" className="w-full sm:w-64 pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]" />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          </div>
          <button onClick={() => void exportExcel()} className="h-10 w-10 shrink-0 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group" title="Export to Excel" aria-label="Export to Excel">
            <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />
          </button>
        </div>
      </div>

      {shown.length === 0 ? (
        <NoData title="No balances" message="Add lines from the Entry tab." />
      ) : (
        <div className={`${CARD} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-900 text-white">
                <tr>
                  {canMerge && <th className={`${TH} w-14`} />}
                  <th className={TH}>Employee</th>
                  <th className={TH}>Total Amount</th>
                  <th className={TH}>Open Amount</th>
                  <th className={TH}>Open Lines</th>
                  <th className={`${TH} w-20`}>PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 text-center">
                {shown.map((r) => (
                  <tr key={r.employee} onClick={() => setSelected(r.employee)} className="cursor-pointer hover:bg-amber-50/40">
                    {canMerge && (
                      <td className="px-4 py-3 cursor-default" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" checked={ticked.has(r.employee)} onChange={(e) => tick(r.employee, e.target.checked)} className="w-4 h-4 align-middle accent-[#B8860B] cursor-pointer" aria-label={`Select ${r.employee}`} />
                      </td>
                    )}
                    <td className="px-4 py-3 font-bold text-slate-900">
                      <button type="button" className="hover:text-[#B8860B]">{r.employee}</button>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">{money(r.amount)}</td>
                    <td className={`px-4 py-3 font-mono font-bold tabular-nums ${r.total < 0 ? 'text-emerald-600' : 'text-[#B8860B]'}`}>{money(r.total)}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-500">{r.openCount}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPdfFor(r.employee);
                        }}
                        disabled={pdfBusy !== null}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-[#B8860B] hover:bg-amber-50 disabled:opacity-40"
                        title="Download PDF"
                        aria-label={`Download PDF for ${r.employee}`}
                      >
                        {pdfBusy === r.employee ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50/50 border-t border-slate-200 text-center font-black text-slate-900">
                <tr>
                  {canMerge && <td />}
                  <td className="px-4 py-3">{shown.length} employee{shown.length === 1 ? '' : 's'}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{money(grandAmount)}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{money(grand)}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{grandCount}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {keep !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && !mergingRows && setKeep(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h2 className="text-lg font-black text-slate-900">Merge {tickedNames.length} employees</h2>
              <p className="text-xs font-semibold text-slate-400">Choose the name to keep. All lines and payments move under it. This cannot be undone.</p>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-2">
              {tickedNames.map((name) => (
                <label key={name} className={`flex items-center gap-3 rounded-xl border px-4 py-3 cursor-pointer ${keep === name ? 'border-[#D4AF37] bg-[#FBF8EE]' : 'border-slate-200'}`}>
                  <input type="radio" name="keep-name" checked={keep === name} onChange={() => setKeep(name)} className="accent-[#B8860B]" />
                  <span className="flex-1 min-w-0 truncate font-bold text-slate-900">{name}</span>
                  <span className="font-mono text-xs font-bold text-slate-500">{money(rows.find((r) => r.employee === name)?.total || 0)}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50/60">
              <button onClick={() => setKeep(null)} disabled={mergingRows} className="h-10 w-28 rounded-xl text-sm font-bold text-slate-500 bg-slate-100 hover:bg-slate-200">Cancel</button>
              <button onClick={() => void mergeRows()} disabled={mergingRows} className="h-10 w-28 flex items-center justify-center gap-2 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 disabled:opacity-40">
                {mergingRows ? <Loader2 className="w-4 h-4 animate-spin" /> : <Combine className="w-4 h-4" />} Merge
              </button>
            </div>
          </div>
        </div>
      )}

      {pdfFor && <StatementDialog employee={pdfFor} onClose={() => setPdfFor(null)} onPick={(scope) => void downloadPdf(pdfFor, scope)} />}
    </div>
  );
}

type EmpView = 'open' | 'payments';
type PayDraft = { id: string; no: number; date: string; note: string; amounts: Record<string, string> };
type EditDraft = { id: string; employee: string; date: string; reference: string; category: string; description: string; amount: string; paid: number };
const EDIT_INPUT = 'w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]';

function EditField({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 text-[11px] font-black uppercase tracking-wider text-slate-400">
      {label}
      {children}
    </div>
  );
}

/** An employee's own page inside the Summary tab: two sub-tabs beside the header — what he owes, and his payments. */
/** The part of a payment that is not on any line (its line was deleted). */
const unlinkedOf = (p?: AdvPayment) => (p ? Math.max(0, round2(p.total - p.allocations.reduce((t, a) => t + a.amount, 0))) : 0);

/** "What should the PDF hold?" popup, used by the employee card and the summary table. */
function StatementDialog({ employee, onClose, onPick }: { employee: string; onClose: () => void; onPick: (scope: StatementScope) => void }) {
  return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="min-w-0">
                <h2 className="text-lg font-black text-slate-900">Statement PDF</h2>
                <p className="text-xs font-semibold text-slate-400 truncate">{employee}</p>
              </div>
              <button onClick={() => onClose()} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-sm font-semibold text-slate-500">What should the statement show?</p>
              {([
                { scope: 'all' as const, title: 'All transactions' },
                { scope: 'open' as const, title: 'Open lines only' },
              ]).map((o) => (
                <button
                  key={o.scope}
                  type="button"
                  onClick={() => {
                    onClose();
                    onPick(o.scope);
                  }}
                  className="w-full text-left rounded-2xl border border-slate-200 px-5 py-4 hover:border-[#D4AF37] hover:bg-[#FBF8EE] transition-colors"
                >
                  <p className="font-black text-slate-900">{o.title}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
  );
}

function EmployeeView({ employee, data, canDeleteLines, canDeletePayments, onBack, onChanged, onRenamed }: { employee: string; data: AdvData; canDeleteLines: boolean; canDeletePayments: boolean; onBack: () => void; onChanged: () => void; onRenamed: (name: string) => void }) {
  const rights = useModuleRights('staff-advances');
  const [view, setView] = useState<EmpView>('open');
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<EditDraft | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null);
  const [pdfAsk, setPdfAsk] = useState(false); // the "what should the PDF hold" popup
  const [delAsk, setDelAsk] = useState<{ kind: 'line'; line: AdvLine } | { kind: 'payment'; id: string; no: string | number } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [mergeAsk, setMergeAsk] = useState<string | null>(null); // the existing name the typed one would be merged into
  const [renaming, setRenaming] = useState<string | null>(null); // the name being typed (null = not renaming)
  const [savingName, setSavingName] = useState(false);
  const [payEdit, setPayEdit] = useState<PayDraft | null>(null);
  const [savingPay, setSavingPay] = useState(false);
  const employeeNames = Array.from(new Set(data.lines.map((l) => l.employee))).sort((a, b) => a.localeCompare(b));
  const lines = data.lines.filter((l) => l.employee === employee).sort((a, b) => (a.date < b.date ? -1 : 1));
  const shown = showAll ? lines : lines.filter((l) => !isZero(l.open));
  const payments = data.payments.filter((p) => p.employee === employee);
  const totalOpen = round2(lines.reduce((s, l) => s + l.open, 0));

  const saveName = async (confirmed = false) => {
    const next = (renaming ?? '').replace(/\s+/g, ' ').trim();
    if (!next || next === employee) {
      setRenaming(null);
      return;
    }
    if (employeeNames.includes(next) && !confirmed) {
      setMergeAsk(next); // the name exists: ask before merging
      return;
    }
    setSavingName(true);
    const res = await renameStaffAdvanceEmployee(employee, next);
    setSavingName(false);
    setMergeAsk(null);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success('Employee renamed.');
    setRenaming(null);
    onRenamed(next);
    onChanged();
  };

  const download = async (kind: 'pdf' | 'xlsx', scope: StatementScope = 'open') => {
    setExporting(kind);
    try {
      if (kind === 'pdf') await exportStaffAdvanceStatementPdf(employee, data, scope);
      else await exportStaffAdvanceStatementExcel(employee, data);
    } catch (e: any) {
      toast.error(e?.message || 'Download failed');
    } finally {
      setExporting(null);
    }
  };

  const startEdit = (l: AdvLine) => setEditing({ id: l.id, employee: l.employee, date: l.date, reference: l.reference, category: l.category, description: l.description, amount: String(l.amount), paid: l.paid });

  const saveEdit = async () => {
    if (!editing) return;
    setSavingEdit(true);
    const res = await updateStaffAdvanceLine({ id: editing.id, employee: editing.employee, date: editing.date, reference: editing.reference, category: editing.category, description: editing.description, amount: Number(editing.amount) });
    setSavingEdit(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success('Line updated.');
    setEditing(null);
    onChanged();
  };

  const removeLine = (l: AdvLine) => setDelAsk({ kind: 'line', line: l });

  const confirmDelete = async () => {
    if (!delAsk) return;
    setDeleting(true);
    const res = delAsk.kind === 'line' ? await deleteStaffAdvanceLine(delAsk.line.id) : await deleteStaffAdvancePayment(delAsk.id);
    setDeleting(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(delAsk.kind === 'line' ? 'Line deleted.' : 'Payment deleted.');
    if (delAsk.kind === 'payment') setPayEdit(null);
    setDelAsk(null);
    onChanged();
  };

  const openPayment = (p: AdvPayment) => setPayEdit({ id: p.id, no: p.no, date: p.date, note: p.note, amounts: Object.fromEntries(p.allocations.map((a) => [a.lineId, String(a.amount)])) });

  const savePayment = async () => {
    if (!payEdit) return;
    setSavingPay(true);
    const res = await updateStaffAdvancePayment({ id: payEdit.id, date: payEdit.date, note: payEdit.note, allocations: Object.entries(payEdit.amounts).map(([lineId, v]) => ({ lineId, amount: Number(v) || 0 })) });
    setSavingPay(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success('Payment updated.');
    setPayEdit(null);
    onChanged();
  };

  const removePayment = (id: string) => setDelAsk({ kind: 'payment', id, no: payEdit?.no ?? '' });

  const tabBtn = (id: EmpView, label: string, count: number) => (
    <button
      onClick={() => setView(id)}
      className={`w-36 px-4 py-2 rounded-lg text-sm font-bold text-center transition-all ${view === id ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
    >
      {label} <span className={`ml-1 text-xs ${view === id ? 'text-white/70' : 'text-slate-400'}`}>{count}</span>
    </button>
  );

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} className="h-10 w-10 shrink-0 flex items-center justify-center bg-white border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 transition-all" title="Back" aria-label="Back">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            {renaming === null ? (
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-2xl font-black text-slate-900 tracking-tight truncate">{employee}</h2>
                {canDeleteLines && rights.canEdit && (
                  <button onClick={() => setRenaming(employee)} className="p-1.5 rounded-lg text-slate-300 hover:text-[#B8860B] hover:bg-amber-50 shrink-0" title="Edit employee name">
                    <Pencil className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  autoFocus
                  value={renaming}
                  onChange={(e) => setRenaming(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void saveName();
                    if (e.key === 'Escape') setRenaming(null);
                  }}
                  className="w-[min(420px,60vw)] px-3 py-1.5 bg-white border border-[#D4AF37] ring-2 ring-[#D4AF37]/30 rounded-xl text-lg font-black text-slate-900 outline-none"
                />
                <button onClick={() => void saveName()} disabled={savingName} className="h-9 w-9 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50" title="Save name">
                  {savingName ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                </button>
                <button onClick={() => setRenaming(null)} className="h-9 w-9 flex items-center justify-center bg-white border border-slate-200 text-slate-500 rounded-xl hover:bg-slate-50" title="Cancel">
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            <p className="text-xs font-bold text-[#B8860B] font-mono">Open {money(totalOpen)} AED</p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {view === 'open' && (
            <label className="flex items-center gap-2 text-xs font-bold text-slate-500 select-none cursor-pointer">
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="accent-[#B8860B]" /> Show settled lines
            </label>
          )}
          <div className="flex items-center gap-2">
            {(['xlsx', 'pdf'] as const).map((k) => (
              <button
                key={k}
                onClick={() => (k === 'pdf' ? setPdfAsk(true) : void download(k))}
                disabled={exporting !== null}
                className="h-10 w-10 shrink-0 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group disabled:opacity-50"
                title={k === 'pdf' ? 'Download statement (PDF)' : 'Download statement (Excel)'}
                aria-label={k === 'pdf' ? 'Download statement PDF' : 'Download statement Excel'}
              >
                {exporting === k ? <Loader2 className="h-5 w-5 animate-spin" /> : k === 'pdf' ? <FileText className="h-5 w-5 transition-transform group-hover:scale-110" /> : <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
            {tabBtn('open', 'Owed', lines.filter((l) => !isZero(l.open)).length)}
            {tabBtn('payments', 'Payments', payments.length)}
          </div>
        </div>
      </div>

      {view === 'open' ? (
        shown.length === 0 ? (
          <NoData title="No open lines" />
        ) : (
          <div className={`${CARD} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className={TH}>Date</th>
                    <th className={TH}>Reference</th>
                    <th className={TH}>Category</th>
                    <th className={TH}>Description</th>
                    <th className={TH}>Amount</th>
                    <th className={TH}>Paid</th>
                    <th className={TH}>Open</th>
                    {canDeleteLines && (rights.canEdit || rights.canDelete) && <th className={`${TH} w-20`} />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50 text-center">
                  {shown.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-4 whitespace-nowrap">{fmtDate(l.date)}</td>
                      <td className="px-3 py-4 font-mono text-xs">{l.reference || '-'}</td>
                      <td className="px-3 py-4 text-xs font-bold text-slate-600">{l.category || '-'}</td>
                      <td className="px-3 py-4 text-xs text-slate-600 max-w-[420px]">{l.description || '-'}</td>
                      <td className="px-3 py-4 font-mono tabular-nums">{money(l.amount)}</td>
                      <td className="px-3 py-4 font-mono tabular-nums text-emerald-600">{isZero(l.paid) ? '-' : money(l.paid)}</td>
                      <td className={`px-3 py-4 font-mono font-bold tabular-nums ${l.open < 0 ? 'text-emerald-600' : 'text-[#B8860B]'}`}>{money(l.open)}</td>
                      {canDeleteLines && (rights.canEdit || rights.canDelete) && (
                        <td className="px-2 py-4 whitespace-nowrap">
                          {!l.credit && rights.canEdit && (
                            <button onClick={() => startEdit(l)} className="p-1.5 rounded-lg text-slate-300 hover:text-[#B8860B] hover:bg-amber-50" title="Edit line">
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {!l.credit && rights.canDelete && (
                            <button onClick={() => void removeLine(l)} className="p-1.5 rounded-lg text-slate-300 hover:text-rose-500 hover:bg-rose-50" title="Delete line">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : payments.length === 0 ? (
        <NoData title="No payments yet" />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
          {payments.map((p) => (
            <button key={p.id} onClick={() => openPayment(p)} className={`${CARD} p-5 text-left transition-all hover:border-[#D4AF37]/60 hover:-translate-y-0.5`}>
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-black text-slate-900">Payment #{p.no}</span>
                <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
              </div>
              <p className="mt-1 text-xs font-bold text-slate-400">{fmtDate(p.date)}</p>
              <p className="mt-3 font-mono text-xl font-black tabular-nums text-emerald-600">{money(p.total)}</p>
              <p className="mt-1 text-[11px] font-bold text-slate-400">{p.allocations.length} line{p.allocations.length === 1 ? '' : 's'}</p>
              {p.note && <p className="mt-2 text-xs text-slate-500 line-clamp-2">{p.note}</p>}
            </button>
          ))}
        </div>
      )}

      {payEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && !savingPay && setPayEdit(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="text-lg font-black text-slate-900">Payment #{payEdit.no}</h2>
              <button onClick={() => setPayEdit(null)} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              {canDeletePayments ? (
                <>
                  <div className="w-[170px]">
                    <EditField label="Date"><input type="date" value={payEdit.date} onChange={(e) => setPayEdit({ ...payEdit, date: e.target.value })} className={EDIT_INPUT} /></EditField>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-slate-100">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-900 text-white">
                        <tr>
                          <th className={TH}>Date</th>
                          <th className={TH}>Category</th>
                          <th className={TH}>Reference</th>
                          <th className={TH}>Paid</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50 text-center">
                        {(payments.find((x) => x.id === payEdit.id)?.allocations || []).map((a) => (
                          <tr key={a.lineId}>
                            <td className="px-3 py-2 whitespace-nowrap">{fmtDate(a.date)}</td>
                            <td className="px-3 py-2 text-[11px] font-black uppercase tracking-wide text-slate-500">{a.category}</td>
                            <td className="px-3 py-2 text-xs text-slate-600">{a.reference || a.description || '-'}</td>
                            <td className="px-3 py-2">
                              <input
                                inputMode="decimal"
                                value={payEdit.amounts[a.lineId] ?? ''}
                                onChange={(e) => setPayEdit({ ...payEdit, amounts: { ...payEdit.amounts, [a.lineId]: e.target.value.replace(/[^\d.]/g, '') } })}
                                className={`${EDIT_INPUT} w-28 text-center font-mono`}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-sm font-bold text-slate-500">
                    Total <span className="ml-2 font-mono text-lg font-black text-slate-900">{money(round2(Object.values(payEdit.amounts).reduce<number>((t, v) => t + (Number(v) || 0), 0) + unlinkedOf(payments.find((x) => x.id === payEdit.id))))}</span> AED
                    {!isZero(unlinkedOf(payments.find((x) => x.id === payEdit.id))) && <span className="ml-3 text-xs text-slate-400">includes {money(unlinkedOf(payments.find((x) => x.id === payEdit.id)))} credit from a deleted line</span>}
                  </p>
                  <EditField label="Note"><textarea rows={4} maxLength={300} value={payEdit.note} onChange={(e) => setPayEdit({ ...payEdit, note: e.target.value })} className={`${EDIT_INPUT} resize-y whitespace-pre-wrap break-words normal-case tracking-normal font-medium text-slate-700`} /></EditField>
                </>
              ) : (
                <p className="text-sm font-bold text-slate-400">You do not have permission to edit payments.</p>
              )}
            </div>
            {canDeletePayments && rights.canDelete && (
              <div className="flex items-center justify-between gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50/60">
                <button onClick={() => void removePayment(payEdit.id)} className="inline-flex items-center gap-2 px-4 h-10 rounded-xl text-sm font-bold text-rose-600 bg-rose-50 hover:bg-rose-100">
                  <Trash2 className="w-4 h-4" /> Delete
                </button>
                <div className="flex gap-2">
                  <button onClick={() => setPayEdit(null)} className="px-4 h-10 rounded-xl text-sm font-bold text-slate-500 bg-slate-100 hover:bg-slate-200">Cancel</button>
                  <button onClick={() => void savePayment()} disabled={savingPay} className="inline-flex items-center gap-2 px-5 h-10 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 disabled:opacity-40">
                    {savingPay ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {pdfAsk && <StatementDialog employee={employee} onClose={() => setPdfAsk(false)} onPick={(scope) => void download('pdf', scope)} />}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && !savingEdit && setEditing(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="text-lg font-black text-slate-900">Edit Line</h2>
              <button onClick={() => setEditing(null)} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {editing.paid > 0 && <p className="text-xs font-bold text-amber-600">This line has {money(editing.paid)} paid, so its employee cannot change.</p>}
              <EditField label="Employee">
                {editing.paid > 0 ? (
                  <div className={`${EDIT_INPUT} bg-slate-100 text-slate-500`}>{editing.employee}</div>
                ) : (
                  <Dropdown value={editing.employee} onChange={(v) => setEditing({ ...editing, employee: v })} options={employeeNames} placeholder="Employee" allowCustom />
                )}
              </EditField>
              <div className="grid grid-cols-2 gap-3">
                <EditField label="Date"><input type="date" value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} className={EDIT_INPUT} /></EditField>
                <EditField label="Reference"><input value={editing.reference} onChange={(e) => setEditing({ ...editing, reference: e.target.value })} className={EDIT_INPUT} /></EditField>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <EditField label="Category"><Dropdown value={editing.category} onChange={(v) => setEditing({ ...editing, category: v })} options={CATEGORIES} searchable /></EditField>
                <EditField label="Amount"><input inputMode="decimal" value={editing.amount} onChange={(e) => setEditing({ ...editing, amount: e.target.value.replace(/[^\d.-]/g, '') })} className={`${EDIT_INPUT} text-center font-mono`} /></EditField>
              </div>
              <EditField label="Description"><textarea rows={3} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className={`${EDIT_INPUT} resize-none`} /></EditField>
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50/60">
              <button onClick={() => setEditing(null)} className="px-4 h-10 rounded-xl text-sm font-bold text-slate-500 bg-slate-100 hover:bg-slate-200">Cancel</button>
              <button onClick={() => void saveEdit()} disabled={savingEdit} className="inline-flex items-center gap-2 px-5 h-10 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 disabled:opacity-40">
                {savingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
              </button>
            </div>
          </div>
        </div>
      )}
   
    <ConfirmDialog
      open={mergeAsk !== null}
      title="Merge employees"
      message={`"${mergeAsk ?? ''}" already exists. All of ${employee}'s lines and payments will be moved into it.`}
      confirmLabel="Merge"
      busy={savingName}
      onConfirm={() => void saveName(true)}
      onCancel={() => setMergeAsk(null)}
    />
    <ConfirmDialog
      open={!!delAsk}
      title={delAsk?.kind === 'payment' ? 'Delete payment' : 'Delete line'}
      message={
        delAsk?.kind === 'line'
          ? `${delAsk.line.reference || delAsk.line.description || 'This line'} · ${fmtDate(delAsk.line.date)} · AED ${money(delAsk.line.amount)} will be removed from ${employee}'s advances.${isZero(delAsk.line.paid) ? '' : ` AED ${money(delAsk.line.paid)} was paid on it: the payment stays and that amount becomes a credit for the employee.`} This cannot be undone.`
          : `${delAsk?.kind === 'payment' && delAsk.no ? `Payment ${delAsk.no}` : 'This payment'} will be removed, and its amounts go back to the lines as open. This cannot be undone.`
      }
      busy={deleting}
      onConfirm={() => void confirmDelete()}
      onCancel={() => setDelAsk(null)}
    />
    </div>
  );
}
