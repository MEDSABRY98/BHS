'use client';

import { useEffect, useMemo, useState, type MutableRefObject } from 'react';
import { exportEmployeesExcel } from '../Utils/StaffEntitlementsExcel';
import { ArrowLeft, Loader2, Pencil, Plus, Save, Settings as SettingsIcon, Trash2, X } from 'lucide-react';
import EmployeeInfo, { blank, toDraft, toInput, type Draft } from './EmployeeInfo';
import SearchBox from '../Utils/SearchBox';
import NoData from '@/app/Components/DataState/NoDataTab';
import ConfirmDialog from '@/app/Components/Dialog/ConfirmDialog';
import { toast } from '@/app/Components/Notification';
import { useModuleRights } from '@/app/Components/Auth/useModuleRights';
import EmployeeHistory from './EmployeeHistory';
import { TH, TH_ROW, type ExportFn } from './SummaryTab';
import { deleteStaffEntEmployee, saveStaffEntEmployee, saveStaffEntSettings } from '../Service/StaffEntitlementsService';
import { STAFF_ENT_SYSTEM_ID, fmtDate, money, type StaffEmployee, type StaffEntData, type StaffEntSettings } from '../Utils/StaffEntitlementsTypes';

// fixed column widths (px): code, name, dept, joined, full, basic, accrual from, last day, actions
const EMP_COLS = [110, 260, 120, 110, 120, 110, 120, 120, 90];
const CARD = 'bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]';
const INPUT = 'w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-black text-slate-500 uppercase mb-1">{label}</span>
      {children}
    </label>
  );
}

export default function EmployeesTab({ data, onChanged, exportRef }: { data: StaffEntData; onChanged: () => void; exportRef: MutableRefObject<ExportFn> }) {
  const rights = useModuleRights(STAFF_ENT_SYSTEM_ID);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [view, setView] = useState<'info' | 'summary'>('summary'); // the tab of the open employee
  const selected = data.employees.find((x) => x.id === draft?.id) || null;
  const dirty = !!draft && (!selected || JSON.stringify(toInput(draft)) !== JSON.stringify(toInput(toDraft(selected))));
  const open = (e: StaffEmployee, tab: 'info' | 'summary') => {
    setDraft(toDraft(e));
    setView(tab);
  };
  const [saving, setSaving] = useState(false);
  const [delAsk, setDelAsk] = useState<StaffEmployee | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [settings, setSettings] = useState<Record<keyof StaffEntSettings, string> | null>(null);
  const [savingSet, setSavingSet] = useState(false);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.employees.filter((e) => !needle || e.name.toLowerCase().includes(needle) || e.code.toLowerCase().includes(needle));
  }, [data.employees, q]);

  useEffect(() => {
    if (draft) return; // the open employee's summary sets its own export
    exportRef.current = () => exportEmployeesExcel(rows);
    return () => {
      exportRef.current = null;
    };
  }, [exportRef, rows, draft, view]);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    const r = await saveStaffEntEmployee(toInput(draft));
    setSaving(false);
    if (!r.success) return toast.error(r.error);
    toast.success('Saved');
    setDraft({ ...draft, id: r.id }); // stay on the employee
    onChanged();
  };

  const remove = async () => {
    if (!delAsk) return;
    setDeleting(true);
    const r = await deleteStaffEntEmployee(delAsk.id);
    setDeleting(false);
    if (!r.success) return toast.error(r.error);
    toast.success('Deleted');
    if (draft?.id === delAsk.id) setDraft(null);
    setDelAsk(null);
    onChanged();
  };

  const saveSet = async () => {
    if (!settings) return;
    setSavingSet(true);
    const r = await saveStaffEntSettings({
      leaveDays: Number(settings.leaveDays),
      daysBasis: Number(settings.daysBasis),
      gratuityDays: Number(settings.gratuityDays),
      gratuityDivisor: Number(settings.gratuityDivisor),
      companyStart: settings.companyStart,
    });
    setSavingSet(false);
    if (!r.success) return toast.error(r.error);
    toast.success('Saved');
    setSettings(null);
    onChanged();
  };

  const openSettings = () => {
    const s = data.settings;
    setSettings({ leaveDays: String(s.leaveDays), daysBasis: String(s.daysBasis), gratuityDays: String(s.gratuityDays), gratuityDivisor: String(s.gratuityDivisor), companyStart: s.companyStart });
  };

  const popups = (
    <>
      {settings && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => !savingSet && setSettings(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-black text-slate-900">Settings</h3>
              <button onClick={() => setSettings(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Company start"><input type="date" className={INPUT} value={settings.companyStart} onChange={(e) => setSettings({ ...settings, companyStart: e.target.value })} /></Field>
              <Field label="Leave days / year"><input type="number" className={INPUT} value={settings.leaveDays} onChange={(e) => setSettings({ ...settings, leaveDays: e.target.value })} /></Field>
              <Field label="Leave daily rate basis"><input type="number" className={INPUT} value={settings.daysBasis} onChange={(e) => setSettings({ ...settings, daysBasis: e.target.value })} /></Field>
              <Field label="EOSB days / year"><input type="number" className={INPUT} value={settings.gratuityDays} onChange={(e) => setSettings({ ...settings, gratuityDays: e.target.value })} /></Field>
              <Field label="EOSB daily wage divisor"><input type="number" className={INPUT} value={settings.gratuityDivisor} onChange={(e) => setSettings({ ...settings, gratuityDivisor: e.target.value })} /></Field>
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setSettings(null)} disabled={savingSet} className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100">Cancel</button>
              <button onClick={saveSet} disabled={savingSet} className="flex items-center gap-2 px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 disabled:opacity-60">
                {savingSet ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!delAsk}
        title="Delete employee"
        message={delAsk ? `${delAsk.code} · ${delAsk.name} will be removed from the accruals.` : ''}
        busy={deleting}
        onConfirm={remove}
        onCancel={() => setDelAsk(null)}
      />
    </>
  );

  if (draft)
    return (
      <>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 min-w-0">
              <button onClick={() => setDraft(null)} disabled={saving} title="Back" aria-label="Back" className="w-10 h-10 shrink-0 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2 className="text-2xl font-black text-slate-900 tracking-tight truncate">{selected ? selected.name : draft.name || 'New employee'}</h2>
                {selected && (
                  <div className="text-xs font-bold text-slate-400">
                    {selected.code} · {selected.dept} · Joined {fmtDate(selected.join)}
                    {selected.last ? ` · Last day ${fmtDate(selected.last)}` : ''}
                  </div>
                )}
              </div>
              {selected && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                  {(['info', 'summary'] as const).map((t) => (
                    <button key={t} onClick={() => setView(t)} className={`w-32 py-1.5 rounded-lg text-sm font-bold transition ${view === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
                      {t === 'info' ? 'Information' : 'Summary'}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(view === 'info' || !selected) && (
                <button onClick={save} disabled={saving || !dirty} title="Save" aria-label="Save" className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                </button>
              )}
              {selected && rights.canDelete && (
                <button onClick={() => setDelAsk(selected)} title="Delete" aria-label="Delete" className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-rose-600 hover:bg-rose-50">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {view === 'summary' && selected ? (
            <EmployeeHistory employee={selected} settings={data.settings} exportRef={exportRef} />
          ) : (
            <EmployeeInfo draft={draft} setDraft={setDraft} breaksReady={data.breaksReady} />
          )}
        </div>
        {popups}
      </>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Employees</h2>
          <SearchBox value={q} onChange={setQ} />
        </div>
        <div className="flex items-center gap-2">
          <button onClick={openSettings} title="Settings" aria-label="Settings" className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50">
            <SettingsIcon className="w-4 h-4" />
          </button>
          <button onClick={() => {
            setDraft(blank(data.settings));
            setView('info');
          }} title="Add employee" aria-label="Add employee" className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-900 text-white hover:bg-slate-800">
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className={`${CARD} overflow-x-auto`}>
        <table className="text-sm text-center table-fixed" style={{ width: '100%', minWidth: EMP_COLS.reduce((a, b) => a + b, 0) }}>
          <colgroup>
            {EMP_COLS.map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr className={TH_ROW}>
              {['Code', 'Name', 'Dept', 'Joined', 'Full Salary', 'Basic', 'Accrual From', 'Last Day', ''].map((h, i) => (
                <th key={i} className={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((e) => (
              <tr key={e.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => open(e, 'summary')}>
                <td className="px-3 py-2 font-bold text-slate-700 whitespace-nowrap">{e.code}</td>
                <td className="px-3 py-2 text-slate-800 text-left truncate" title={e.name}>{e.name}</td>
                <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{e.dept}</td>
                <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fmtDate(e.join)}</td>
                <td className="px-3 py-2 tabular-nums">{money(e.full)}</td>
                <td className="px-3 py-2 tabular-nums">{money(e.basic)}</td>
                <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fmtDate(e.from)}</td>
                <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{e.last ? fmtDate(e.last) : '-'}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <button
                    onClick={(ev) => {
                      ev.stopPropagation();
                      open(e, 'info');
                    }}
                    title="Edit"
                    aria-label="Edit"
                    className="p-1 text-slate-400 hover:text-slate-800"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {rights.canDelete && (
                    <button
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setDelAsk(e);
                      }}
                      className="ml-3 p-1 text-slate-300 hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <NoData isTable colSpan={9} />}
          </tbody>
        </table>
      </div>

      {popups}
    </div>
  );
}
