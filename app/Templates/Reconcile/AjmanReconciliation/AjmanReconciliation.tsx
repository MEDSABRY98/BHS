'use client';

// Ajman Reconciliation: pick the Ajman statement (PDF) and our ledger (Excel); the lines are matched by month and type,
// and what is missing on each side is listed. Files are read in the browser; nothing is saved.

import { Fragment, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';
import UploadZone from '../../Shared/UploadZone';
import KpiRow from '../../Shared/KpiRow';
import { readFirstSheet } from '../../Shared/readSheet';
import { readPdfLines } from '../../Shared/pdfText';
import {
  TOLERANCE,
  TYPES,
  allMonths,
  amountOf,
  detailRecords,
  extractLedgerRows,
  extractStatementRows,
  findUnmatched,
  guessMapping,
  monthLabel,
  totalsByMonth,
  type LedgerRow,
  type Mapping,
  type MoveType,
} from './ajmanReconciliationLogic';

const card = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm';
const select = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#C4A052]';
const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
type Screen = 'upload' | 'summary' | 'details' | 'diff';
const NUMERIC = ['Debit', 'Credit'];
const diffCls = (n: number) => (Math.abs(n) > TOLERANCE ? 'font-black text-red-700' : 'text-slate-400');

export default function AjmanReconciliation() {
  const [screen, setScreen] = useState<Screen>('upload');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [xlsxName, setXlsxName] = useState<string | null>(null);
  const [table, setTable] = useState<unknown[][] | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [statement, setStatement] = useState<LedgerRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [done, setDone] = useState(false);

  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const [detailsMonth, setDetailsMonth] = useState('');
  const [detailsType, setDetailsType] = useState<'all' | MoveType>('all');
  const [detailsSource, setDetailsSource] = useState<'statement' | 'ledger'>('statement');
  const [diffMonth, setDiffMonth] = useState('all');
  const [diffType, setDiffType] = useState<'all' | MoveType>('all');

  const loadLedger = async (file: File) => {
    setError('');
    setXlsxName(file.name);
    try {
      const rows = (await readFirstSheet(file)) as unknown[][];
      if (!rows.length) throw new Error('The file is empty');
      setTable(rows);
      setMapping(guessMapping(rows[0]));
    } catch (e: any) {
      setTable(null);
      setMapping(null);
      setError(e?.message || 'Could not read the Excel file');
    }
  };

  const run = async () => {
    if (!pdfFile || !table || !mapping) return;
    setBusy(true);
    setError('');
    try {
      const st = extractStatementRows(await readPdfLines(pdfFile));
      if (!st.length) throw new Error('No lines were found in the PDF. Make sure it is the original Ajman statement.');
      const lg = await extractLedgerRows(table, mapping);
      if (!lg.length) throw new Error('No lines were found in the Excel file. Check the columns below.');
      setStatement(st);
      setLedger(lg);
      const months = allMonths(st, lg);
      setDetailsMonth(months[0] || '');
      setDiffMonth('all');
      setDone(true);
      setScreen('summary');
    } catch (e: any) {
      setError(e?.message || 'The analysis failed');
    } finally {
      setBusy(false);
    }
  };

  const months = useMemo(() => allMonths(statement, ledger), [statement, ledger]);
  const pAgg = useMemo(() => totalsByMonth(statement), [statement]);
  const eAgg = useMemo(() => totalsByMonth(ledger), [ledger]);
  const zero = { Sale: 0, Return: 0, Discount: 0 };

  const summary = useMemo(() => {
    let sDiff = 0, rDiff = 0, dDiff = 0, pNet = 0, eNet = 0;
    const tot = { p: { ...zero }, e: { ...zero } };
    months.forEach((m) => {
      const p = pAgg[m] || zero;
      const e = eAgg[m] || zero;
      sDiff += +(p.Sale - e.Sale).toFixed(2);
      rDiff += +(p.Return - e.Return).toFixed(2);
      dDiff += +(p.Discount - e.Discount).toFixed(2);
      pNet += p.Sale - p.Return - p.Discount;
      eNet += e.Sale - e.Return - e.Discount;
      (['Sale', 'Return', 'Discount'] as MoveType[]).forEach((t) => {
        tot.p[t] += p[t];
        tot.e[t] += e[t];
      });
    });
    return { sDiff, rDiff, dDiff, net: pNet - eNet, tot };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [months, pAgg, eAgg]);

  const detailsRows = useMemo(() => {
    let rows = (detailsSource === 'statement' ? statement : ledger).filter((r) => r.monthKey === detailsMonth);
    if (detailsType !== 'all') rows = rows.filter((r) => r.type === detailsType);
    return rows.slice().sort((a, b) => a.date.localeCompare(b.date));
  }, [statement, ledger, detailsSource, detailsMonth, detailsType]);

  const diffs = useMemo(() => {
    const p = diffMonth === 'all' ? statement : statement.filter((r) => r.monthKey === diffMonth);
    const e = diffMonth === 'all' ? ledger : ledger.filter((r) => r.monthKey === diffMonth);
    return TYPES.filter((t) => diffType === 'all' || t.key === diffType).map((t) => ({ ...t, ...findUnmatched(p, e, t.key) }));
  }, [statement, ledger, diffMonth, diffType]);

  const nav = (s: Screen, label: string) => (
    <button key={s} type="button" disabled={s !== 'upload' && !done} onClick={() => setScreen(s)} className={`rounded-xl px-4 py-2 text-sm font-bold transition-colors disabled:opacity-40 ${screen === s ? 'bg-[#182E56] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
      {label}
    </button>
  );
  const colOptions = (table?.[0] || []).map((h, i) => (
    <option key={i} value={i}>
      {i + 1}. {String(h || '') || '(no name)'}
    </option>
  ));
  const mapRow = (label: string, key: keyof Mapping, optional?: boolean) =>
    mapping && (
      <label key={key} className="flex items-center justify-between gap-3 text-sm font-bold text-slate-700">
        {label}
        <select className={`${select} min-w-[180px]`} value={mapping[key]} onChange={(e) => setMapping({ ...mapping, [key]: Number(e.target.value) })}>
          {optional && <option value={-1}>-- ignore --</option>}
          {colOptions}
        </select>
      </label>
    );

  const ReferenceList = ({ rows }: { rows: LedgerRow[] }) =>
    rows.length === 0 ? (
      <p className="p-3 text-center text-sm font-bold text-emerald-700">No differences</p>
    ) : (
      <table className="w-full text-center">
        <thead>
          <tr>
            <th>Date</th>
            <th>Ref</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>{r.date}</td>
              <td>{r.ref}</td>
              <td dir="ltr">{money(amountOf(r))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {nav('upload', 'Upload')}
        {nav('summary', 'Summary')}
        {nav('details', 'Details')}
        {nav('diff', 'Differences')}
      </div>
      {error && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          {error}
        </p>
      )}

      {screen === 'upload' && (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className={card}>
              <h2 className="mb-1 text-base font-black text-slate-900">Ajman statement (PDF)</h2>
              <p className="mb-3 text-xs text-slate-400">Supplier Statement of Account: it is read automatically, no settings.</p>
              <UploadZone accept=".pdf" title="Drop the PDF here or click to choose" fileName={pdfFile?.name ?? null} onFile={(f) => { setError(''); setPdfFile(f); }} />
            </section>
            <section className={card}>
              <h2 className="mb-1 text-base font-black text-slate-900">Our ledger (Excel)</h2>
              <p className="mb-3 text-xs text-slate-400">The columns are guessed; change them below if they are not right.</p>
              <UploadZone accept=".xlsx,.xls" title="Drop the Excel file here or click to choose" fileName={xlsxName} onFile={loadLedger} />
              {mapping && table && (
                <div className="mt-4 space-y-2">
                  {mapRow('Date', 'dateCol')}
                  {mapRow('Invoice number', 'refCol')}
                  {mapRow('Debit', 'debitCol')}
                  {mapRow('Credit', 'creditCol')}
                  {mapRow('Type (optional)', 'typeCol', true)}
                </div>
              )}
            </section>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" disabled={!pdfFile || !table || busy} onClick={() => void run()} className="rounded-xl bg-[#C4A052] px-5 py-2.5 text-sm font-bold text-[#0a0f1d] hover:brightness-95 disabled:opacity-50">
              {busy ? 'Analyzing...' : 'Analyze and match the two files'}
            </button>
            {(!pdfFile || !table) && <span className="text-xs text-slate-400">Upload both files first</span>}
          </div>
        </>
      )}

      {screen === 'summary' && done && (
        <>
          <KpiRow
            items={[
              { label: 'Months', value: String(months.length) },
              { label: 'Total sales difference', value: money(summary.sDiff) },
              { label: 'Returns + discounts difference', value: money(summary.rDiff + summary.dDiff) },
              { label: 'Net statement vs ledger', value: money(summary.net) },
            ]}
          />
          <p className="text-sm font-bold text-slate-500">
            Statement: {statement.length} lines · Ledger: {ledger.length} lines
          </p>
          <section className={card}>
            <div className="overflow-x-auto">
              <table className="w-full text-center">
                <thead>
                  <tr>
                    <th rowSpan={2}>Month</th>
                    <th colSpan={3}>Sales</th>
                    <th colSpan={3}>Returns</th>
                    <th colSpan={3}>Discounts</th>
                    <th rowSpan={2} />
                  </tr>
                  <tr>
                    {['Sales', 'Returns', 'Discounts'].flatMap((g) => ['Statement', 'Ledger', 'Diff'].map((c) => <th key={g + c}>{c}</th>))}
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => {
                    const p = pAgg[m] || zero;
                    const e = eAgg[m] || zero;
                    const d = { Sale: +(p.Sale - e.Sale).toFixed(2), Return: +(p.Return - e.Return).toFixed(2), Discount: +(p.Discount - e.Discount).toFixed(2) };
                    return (
                      <Fragment key={m}>
                        <tr>
                          <td className="font-black">{monthLabel(m)}</td>
                          {(['Sale', 'Return', 'Discount'] as MoveType[]).flatMap((t) => [
                            <td key={t + 'p'} dir="ltr">{money(p[t])}</td>,
                            <td key={t + 'e'} dir="ltr">{money(e[t])}</td>,
                            <td key={t + 'd'} dir="ltr" className={diffCls(d[t])}>{money(d[t])}</td>,
                          ])}
                          <td>
                            <button type="button" onClick={() => setOpenMonth(openMonth === m ? null : m)} className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600 hover:bg-slate-50">
                              {openMonth === m ? 'Hide' : 'Show differences'}
                            </button>
                          </td>
                        </tr>
                        {openMonth === m && (
                          <tr>
                            <td colSpan={11} className="!bg-slate-50 text-left">
                              <div className="grid gap-4 p-3 lg:grid-cols-3">
                                {TYPES.map((t) => {
                                  const u = findUnmatched(statement.filter((r) => r.monthKey === m), ledger.filter((r) => r.monthKey === m), t.key);
                                  return (
                                    <div key={t.key}>
                                      <p className="mb-1 text-xs font-black text-slate-600">{t.label} — in the statement, not in the ledger</p>
                                      <ReferenceList rows={u.missingInLedger} />
                                      <p className="mb-1 mt-3 text-xs font-black text-slate-600">{t.label} — in the ledger, not in the statement</p>
                                      <ReferenceList rows={u.missingInStatement} />
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  <tr className="font-black">
                    <td>Total</td>
                    {(['Sale', 'Return', 'Discount'] as MoveType[]).flatMap((t) => [
                      <td key={t + 'p'} dir="ltr">{money(summary.tot.p[t])}</td>,
                      <td key={t + 'e'} dir="ltr">{money(summary.tot.e[t])}</td>,
                      <td key={t + 'd'} dir="ltr">{money(summary.tot.p[t] - summary.tot.e[t])}</td>,
                    ])}
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {screen === 'details' && done && (
        <section className={card}>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <select className={select} value={detailsMonth} onChange={(e) => setDetailsMonth(e.target.value)}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
            <select className={select} value={detailsType} onChange={(e) => setDetailsType(e.target.value as any)}>
              <option value="all">All types</option>
              {TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
            <select className={select} value={detailsSource} onChange={(e) => setDetailsSource(e.target.value as any)}>
              <option value="statement">From the Ajman statement (PDF)</option>
              <option value="ledger">From our ledger (Excel)</option>
            </select>
            <button type="button" disabled={!detailsRows.length} onClick={() => void exportStyledExcel(detailRecords(detailsRows), 'Movements_details', { sheetName: 'Data', numericColumns: NUMERIC })} className="ml-auto inline-flex items-center gap-2 rounded-xl bg-[#182E56] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a0f1d] disabled:opacity-50">
              <Download className="h-4 w-4" />
              Download Excel
            </button>
          </div>
          {detailsRows.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-400">No movements in this month for this source</p>
          ) : (
            <div className="max-h-[70vh] overflow-auto">
              <table className="w-full text-center">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Invoice Number</th>
                    <th>Debit</th>
                    <th>Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {detailsRows.map((r, i) => (
                    <tr key={i}>
                      <td>{r.date}</td>
                      <td>{r.type}</td>
                      <td>{r.ref}</td>
                      <td dir="ltr">{r.debit ? money(r.debit) : '—'}</td>
                      <td dir="ltr">{r.credit ? money(r.credit) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {screen === 'diff' && done && (
        <>
          <div className="flex flex-wrap gap-3">
            <select className={select} value={diffMonth} onChange={(e) => setDiffMonth(e.target.value)}>
              <option value="all">All months</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
            <select className={select} value={diffType} onChange={(e) => setDiffType(e.target.value as any)}>
              <option value="all">All types</option>
              {TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <KpiRow
            items={[
              { label: 'Missing in our ledger (statement only)', value: String(diffs.reduce((a, d) => a + d.missingInLedger.length, 0)) },
              { label: 'Missing at Ajman (ours only)', value: String(diffs.reduce((a, d) => a + d.missingInStatement.length, 0)) },
            ]}
          />
          {diffs.map((d) => (
            <section key={d.key} className={card}>
              <h2 className="mb-3 text-base font-black text-slate-900">{d.label}</h2>
              <div className="grid gap-5 lg:grid-cols-2">
                {[
                  { title: 'In the Ajman statement (PDF), not in our ledger', rows: d.missingInLedger, file: `Differences_${d.key}_statement_only` },
                  { title: 'In our ledger (Excel), not in the Ajman statement', rows: d.missingInStatement, file: `Differences_${d.key}_ledger_only` },
                ].map((b) => (
                  <div key={b.title}>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-sm font-black text-slate-700">
                        {b.title} <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{b.rows.length}</span>
                      </p>
                      <button type="button" disabled={!b.rows.length} title="Download" onClick={() => void exportStyledExcel(detailRecords(b.rows), b.file, { sheetName: 'Data', numericColumns: NUMERIC })} className="text-slate-500 hover:text-[#182E56] disabled:opacity-30">
                        <Download className="h-4 w-4" />
                      </button>
                    </div>
                    <ReferenceList rows={b.rows} />
                    {b.rows.length > 0 && <p className="mt-1 text-xs font-bold text-slate-500">Total: {money(b.rows.reduce((s, r) => s + amountOf(r), 0))}</p>}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}
