'use client';

// Payroll Journal: pick the monthly payroll workbook, check the employees (Odoo partner name and group), and get the
// payroll split plus the Odoo journal-entry import files. Everything is read in the browser; the employee settings
// and accounts are kept in this browser only (and can be exported / imported as a file).

import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { saveTrackedAs } from '@/app/Admin/Audit/TrackedDownload';
import UploadZone from '../../Shared/UploadZone';
import SelectBox from '../../Shared/SelectBox';
import { ACCOUNT_FIELDS, DEFAULT_EMPLOYEES, type AccountKey, type Accounts, type EmpGroup, type EmployeeSetting } from './payrollData';
import { generatePayroll, newEmployee, readPayroll, zipFiles, type Note, type OutFile, type PayMode, type PayrollData } from './payrollJournalLogic';

const card = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm';
const input = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#C4A052]';
const label = 'mb-1 block text-sm font-bold text-slate-700';
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const EMP_KEY = 'pjg_emp';
const ACC_KEY = 'pjg_acc';

const defaultAccounts = (): Accounts => Object.fromEntries((Object.keys(ACCOUNT_FIELDS) as AccountKey[]).map((k) => [k, ACCOUNT_FIELDS[k][1]])) as Accounts;
const readStore = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') as T | null;
  } catch {
    return null;
  }
};
const writeStore = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage is only a convenience */
  }
};

export default function PayrollJournal() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [data, setData] = useState<PayrollData | null>(null);
  const [emp, setEmp] = useState<Record<string, EmployeeSetting>>(() => structuredClone(DEFAULT_EMPLOYEES));
  const [acc, setAcc] = useState<Accounts>(defaultAccounts);
  const [accDate, setAccDate] = useState('');
  const [payDate, setPayDate] = useState('');
  const [mode, setMode] = useState<PayMode>('separate');
  const [files, setFiles] = useState<OutFile[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [busy, setBusy] = useState(false);
  const [empOpen, setEmpOpen] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  // the settings saved in this browser
  useEffect(() => {
    const e = readStore<Record<string, EmployeeSetting>>(EMP_KEY);
    if (e) setEmp((cur) => ({ ...cur, ...e }));
    const a = readStore<Partial<Accounts>>(ACC_KEY);
    if (a) setAcc((cur) => ({ ...cur, ...a }));
  }, []);

  const clearOutput = () => {
    setFiles([]);
    setNotes([]);
  };

  const load = async (file: File) => {
    clearOutput();
    setData(null);
    setFileName(file.name);
    try {
      const d = await readPayroll(file);
      setEmp((cur) => {
        const next = { ...cur };
        d.rows.forEach((x) => {
          if (!next[x.code]) next[x.code] = newEmployee(x.name);
        });
        return next;
      });
      const end = d.end ? d.end.toISOString().slice(0, 10) : '';
      setAccDate(end);
      setPayDate(end);
      setData(d);
      if (d.rows.some((x) => !(emp[x.code]?.group))) setEmpOpen(true);
    } catch (e: any) {
      setNotes([{ text: 'Could not read the file. ' + (e?.message || ''), bad: true }]);
    }
  };

  // the table: unassigned employees first, then Operations, then G&A; by payroll name inside each group
  const groupOrder: Record<string, number> = { '': 0, OPS: 1, GA: 2 };
  const sortedRows = data
    ? [...data.rows].sort((a, b) => (groupOrder[emp[a.code]?.group ?? ''] ?? 0) - (groupOrder[emp[b.code]?.group ?? ''] ?? 0) || a.name.localeCompare(b.name))
    : [];

  const patchEmp = (code: string, patch: Partial<EmployeeSetting>) => {
    clearOutput();
    setEmp((cur) => {
      const next = { ...cur, [code]: { ...cur[code], ...patch } };
      writeStore(EMP_KEY, next);
      return next;
    });
  };

  const setAccount = (k: AccountKey, v: string) => {
    clearOutput();
    setAcc((cur) => {
      const next = { ...cur, [k]: v };
      writeStore(ACC_KEY, next);
      return next;
    });
  };

  const generate = async () => {
    if (!data) return;
    clearOutput();
    setBusy(true);
    try {
      const r = await generatePayroll({ data, emp, acc, accDate, payDate, mode });
      if (r.needsEmployees) setEmpOpen(true);
      setFiles(r.files);
      setNotes(r.notes);
    } catch (e: any) {
      setNotes([{ text: 'Generation failed: ' + (e?.message || ''), bad: true }]);
    } finally {
      setBusy(false);
    }
  };

  const saveFile = (f: OutFile) => saveTrackedAs(new Blob([f.buf], { type: XLSX_TYPE }), f.name);

  const exportSettings = () => saveTrackedAs(new Blob([JSON.stringify(emp, null, 1)], { type: 'application/json' }), 'payroll_employee_settings.json');
  const importSettings = async (file: File) => {
    try {
      const j = JSON.parse(await file.text());
      clearOutput();
      setEmp((cur) => {
        const next = { ...cur, ...j };
        writeStore(EMP_KEY, next);
        return next;
      });
    } catch {
      setNotes([{ text: 'Invalid settings file.', bad: true }]);
    }
  };

  return (
    <>
      <section className={card}>
        <h2 className="mb-3 text-base font-black text-slate-900">1. Payroll workbook</h2>
        <UploadZone accept=".xlsx" title="Drop the payroll workbook here or click to choose" fileName={fileName} onFile={load} />
        {data && (
          <p className="mt-3 text-sm font-bold text-slate-500">
            Sheet &quot;{data.ws.name}&quot;: {data.rows.length} employees.
          </p>
        )}
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label className={label}>Accrual date</label>
            <input type="date" className={input} value={accDate} onChange={(e) => { clearOutput(); setAccDate(e.target.value); }} />
          </div>
          <div>
            <label className={label}>Payment date</label>
            <input type="date" className={input} value={payDate} onChange={(e) => { clearOutput(); setPayDate(e.target.value); }} />
          </div>
          <div>
            <label className={label}>Overtime and meal payments</label>
            <SelectBox
              ariaLabel="Overtime and meal payments"
              value={mode}
              onChange={(v) => {
                clearOutput();
                setMode(v as PayMode);
              }}
              options={[
                { value: 'separate', label: 'Separate payment files (salary payment excludes them)' },
                { value: 'combined', label: 'Included in the salary payment' },
              ]}
            />
          </div>
        </div>
      </section>

      <details open={empOpen} onToggle={(e) => setEmpOpen((e.currentTarget as HTMLDetailsElement).open)} className={card}>
        <summary className="cursor-pointer text-base font-black text-slate-900">2. Employees: Odoo partner name and group</summary>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={exportSettings} className="rounded-xl border border-[#182E56] px-3 py-1.5 text-xs font-bold text-[#182E56] hover:bg-[#182E56] hover:text-white">
            Export settings
          </button>
          <button type="button" onClick={() => importRef.current?.click()} className="rounded-xl border border-[#182E56] px-3 py-1.5 text-xs font-bold text-[#182E56] hover:bg-[#182E56] hover:text-white">
            Import settings
          </button>
          <input ref={importRef} type="file" accept=".json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importSettings(f); e.target.value = ''; }} />
        </div>
        {data ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-center">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Payroll name</th>
                  <th>Odoo partner name</th>
                  <th>Group</th>
                  <th>&quot;Others&quot; is an advance</th>
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((x) => {
                  const e = emp[x.code] || newEmployee(x.name);
                  return (
                    <tr key={x.code} className={e.group ? '' : '!bg-amber-50'}>
                      <td>{x.code}</td>
                      <td>{x.name}</td>
                      <td>
                        <input className={input} value={e.name} onChange={(ev) => patchEmp(x.code, { name: ev.target.value, confirmed: true })} />
                      </td>
                      <td>
                        <SelectBox
                          ariaLabel={`Group of ${x.name}`}
                          value={e.group}
                          onChange={(v) => patchEmp(x.code, { group: v as EmpGroup })}
                          options={[
                            { value: '', label: 'Choose…' },
                            { value: 'OPS', label: 'Operations' },
                            { value: 'GA', label: 'G&A' },
                          ]}
                        />
                      </td>
                      <td>
                        <input type="checkbox" checked={e.othersAdvance} onChange={(ev) => patchEmp(x.code, { othersAdvance: ev.target.checked })} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-400">Choose the payroll workbook to see its employees.</p>
        )}
      </details>

      <details className={card}>
        <summary className="cursor-pointer text-base font-black text-slate-900">3. Accounts and journal</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {(Object.keys(ACCOUNT_FIELDS) as AccountKey[]).map((k) => (
            <div key={k}>
              <label className={label}>{ACCOUNT_FIELDS[k][0]}</label>
              <input className={input} value={acc[k]} onChange={(e) => setAccount(k, e.target.value)} />
            </div>
          ))}
        </div>
      </details>

      <section className={card}>
        <h2 className="mb-3 text-base font-black text-slate-900">4. Generate</h2>
        <div className="grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
          <button type="button" disabled={!data || busy} onClick={() => void generate()} className="inline-flex items-center justify-center rounded-xl bg-[#C4A052] px-4 py-2 text-sm font-bold text-[#0a0f1d] hover:brightness-95 disabled:opacity-50">
            {busy ? 'Generating...' : 'Generate files'}
          </button>
          <button
            type="button"
            disabled={files.length === 0}
            onClick={() => void zipFiles(files).then((z) => saveTrackedAs(z, 'Payroll_Journals.zip'))}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#182E56] px-4 py-2 text-sm font-bold text-[#182E56] hover:bg-[#182E56] hover:text-white disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Download all (.zip)
          </button>
        </div>
        {notes.length > 0 && (
          <div className="mt-4 space-y-2">
            {notes.map((n, i) => (
              <p key={i} role={n.bad ? 'alert' : 'status'} className={`rounded-2xl px-4 py-3 text-sm font-bold ${n.bad ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
                {n.text}
              </p>
            ))}
          </div>
        )}
        {files.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-center">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Type</th>
                  <th>Employees</th>
                  <th>Total (AED)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {files.map((f) => (
                  <tr key={f.name}>
                    <td>{f.name}</td>
                    <td>{f.type}</td>
                    <td>{f.count}</td>
                    <td dir="ltr">{f.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td>
                      <button type="button" onClick={() => saveFile(f)} className="rounded-xl border border-[#182E56] px-3 py-1 text-xs font-bold text-[#182E56] hover:bg-[#182E56] hover:text-white">
                        Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
