'use client';

// Negative Movements: pick the stock move lines of a product, choose the warehouse locations, and see the running
// balance and the movements that made it negative. The file is read in the browser; nothing is saved.

import { useMemo, useState } from 'react';
import UploadZone from '../../Shared/UploadZone';
import KpiRow from '../../Shared/KpiRow';
import { readSheetObjects } from '../../Shared/readSheet';
import { int } from '../../Shared/format';
import { computeBalance, fmtDateTime, fmtQty, isNegative, parseMoves, type ParsedMoves } from './negativeMovementsLogic';

const card = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm';
const pill = 'rounded-full px-3 py-0.5 text-xs font-black';

export default function NegativeMovements() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [parsed, setParsed] = useState<ParsedMoves | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [view, setView] = useState<'all' | 'negative'>('all');

  const load = async (file: File) => {
    setError('');
    setFileName(file.name);
    try {
      const p = await parseMoves((await readSheetObjects(file)).raw);
      setParsed(p);
      setSelected(new Set(p.preferred ? [p.preferred] : []));
    } catch (e: any) {
      setParsed(null);
      setError(e?.message || 'Could not read the file');
    }
  };

  const result = useMemo(() => (parsed && selected.size ? computeBalance(parsed.moves, selected) : null), [parsed, selected]);
  const toggle = (loc: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(loc)) n.delete(loc);
      else n.add(loc);
      return n;
    });
  const label = selected.size === 1 ? [...selected][0] : `${selected.size} selected locations`;

  return (
    <>
      <section className={card}>
        <h2 className="mb-1 text-base font-black text-slate-900">1. Upload the moves file</h2>
        <p className="mb-3 text-xs text-slate-400">Stock Move Line export from Odoo, with: Date, Reference, From, To, Quantity.</p>
        <UploadZone accept=".xlsx,.xls" title="Drop the Excel file here or click to choose" fileName={fileName} onFile={load} />
      </section>

      {error && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          {error}
        </p>
      )}

      {parsed && (
        <section className={card}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-black text-slate-900">2. Choose the warehouse locations (the reference)</h2>
            <div className="flex gap-2">
              <button type="button" onClick={() => setSelected(new Set(parsed.locations))} className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600 hover:bg-slate-50">
                Select all
              </button>
              <button type="button" onClick={() => setSelected(new Set())} className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600 hover:bg-slate-50">
                Clear all
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {parsed.locations.map((loc) => (
              <label key={loc} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition-colors ${selected.has(loc) ? 'border-[#C4A052] bg-[#C4A052]/10 text-slate-900' : 'border-slate-200 text-slate-600'}`}>
                <input type="checkbox" checked={selected.has(loc)} onChange={() => toggle(loc)} />
                {loc}
              </label>
            ))}
          </div>
        </section>
      )}

      {parsed && !result && <p className="p-6 text-center text-sm font-bold text-slate-400">Choose at least one location to see the results.</p>}

      {result && (
        <>
          <KpiRow
            items={[
              { label: `Current balance — ${label}`, value: fmtQty(result.balance) },
              { label: 'Total in', value: fmtQty(result.totalIn) },
              { label: 'Total out', value: fmtQty(result.totalOut) },
              { label: 'Negative balance movements', value: int(result.negative.length) },
            ]}
          />
          <div className="flex gap-2">
            <button type="button" onClick={() => setView('all')} className={`rounded-xl px-4 py-2 text-sm font-bold ${view === 'all' ? 'bg-[#182E56] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
              All movements ({int(result.rows.length)})
            </button>
            <button type="button" onClick={() => setView('negative')} className={`rounded-xl px-4 py-2 text-sm font-bold ${view === 'negative' ? 'bg-[#182E56] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
              Negative balance dates ({int(result.negative.length)})
            </button>
          </div>

          <section className={card}>
            {view === 'all' ? (
              <div className="max-h-[70vh] overflow-auto">
                <table className="w-full text-center">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Reference</th>
                      <th>From</th>
                      <th>To</th>
                      <th>Type</th>
                      <th>Quantity</th>
                      <th>Running balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((r, i) => (
                      <tr key={i} className={isNegative(r.balance) ? 'bg-red-50' : ''}>
                        <td dir="ltr">{fmtDateTime(r.date)}</td>
                        <td>{r.ref}</td>
                        <td>{r.from || '—'}</td>
                        <td>{r.to || '—'}</td>
                        <td>
                          <span className={`${pill} ${r.type === 'in' ? 'bg-emerald-100 text-emerald-700' : r.type === 'out' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-500'}`}>{r.type === 'in' ? 'IN' : r.type === 'out' ? 'OUT' : '—'}</span>
                        </td>
                        <td dir="ltr">{fmtQty(r.qty)}</td>
                        <td dir="ltr" className={isNegative(r.balance) ? 'font-black text-red-700' : ''}>
                          {fmtQty(r.balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : result.negative.length === 0 ? (
              <p className="p-6 text-center text-sm font-bold text-emerald-700">No movement made the balance negative: the stock was available all the time for these locations.</p>
            ) : (
              <div className="max-h-[70vh] overflow-auto">
                <table className="w-full text-center">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Reference</th>
                      <th>From</th>
                      <th>To</th>
                      <th>Quantity moved</th>
                      <th>Balance after</th>
                      <th>Shortage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.negative.map((r, i) => (
                      <tr key={i} className="bg-red-50">
                        <td dir="ltr">{fmtDateTime(r.date)}</td>
                        <td>{r.ref}</td>
                        <td>{r.from || '—'}</td>
                        <td>{r.to || '—'}</td>
                        <td dir="ltr">{fmtQty(r.qty)}</td>
                        <td dir="ltr" className="font-black text-red-700">
                          {fmtQty(r.balance)}
                        </td>
                        <td dir="ltr" className="font-black text-red-700">
                          {fmtQty(Math.abs(r.balance))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
