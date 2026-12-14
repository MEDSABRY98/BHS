'use client';

// Archive → one saved allocation: Details (what was entered), By Account (each account with the people under it), Account Summary, By Person.

import { Fragment, useMemo, useState } from 'react';
import { ArrowLeft, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { exportAllocationExcel, exportAllocationPdf } from '../Utils/AnalyticExport';
import { computeAllocation, formatAmount, formatDate, formatPct, lineLabel, resolvePcts, round2, shortId, type Allocation } from '../Utils/AnalyticTypes';

type View = 'details' | 'by-account' | 'account-summary' | 'by-person';
const VIEWS: { id: View; label: string }[] = [
  { id: 'details', label: 'Details' },
  { id: 'by-account', label: 'By Account' },
  { id: 'account-summary', label: 'Account Summary' },
  { id: 'by-person', label: 'By Person' },
];

const th = 'py-4 px-4 text-[11px] font-black uppercase tracking-[0.15em] text-white text-center';
const td = 'py-3 px-4 text-center tabular-nums';

export default function AllocationDetails({ allocation: a, onBack }: { allocation: Allocation; onBack: () => void }) {
  const [view, setView] = useState<View>('details');
  const [busy, setBusy] = useState<'pdf' | 'excel' | null>(null);
  const c = useMemo(() => computeAllocation(a.AMOUNT, a.PEOPLE), [a]);

  const run = async (kind: 'pdf' | 'excel') => {
    setBusy(kind);
    try {
      await (kind === 'pdf' ? exportAllocationPdf(a) : exportAllocationExcel(a));
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the file');
    } finally {
      setBusy(null);
    }
  };

  const personsTotal = round2(c.persons.reduce((s, p) => s + p.AMOUNT, 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} className="w-10 h-10 shrink-0 flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" title="Back to the archive">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-normal text-black tracking-tighter truncate" dir="auto">{a.TITLE}</h1>
            <p className="text-xs font-semibold text-slate-400">
              #{shortId(a.ID)} · {formatDate(a.ALLOC_DATE)} · {a.PEOPLE.length} people · AED {formatAmount(a.AMOUNT)}
            </p>
            {a.NOTES && <p className="text-xs text-slate-500 mt-0.5" dir="auto">{a.NOTES}</p>}
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void run('excel')} disabled={!!busy} className="h-10 w-32 px-3 rounded-xl border border-slate-200 bg-white text-sm font-bold text-emerald-700 hover:bg-emerald-50 flex items-center justify-center gap-1.5 disabled:opacity-40">
            {busy === 'excel' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />} Excel
          </button>
          <button onClick={() => void run('pdf')} disabled={!!busy} className="h-10 w-32 px-3 rounded-xl border border-slate-200 bg-white text-sm font-bold text-red-600 hover:bg-red-50 flex items-center justify-center gap-1.5 disabled:opacity-40">
            {busy === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />} PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-white border border-slate-100 shadow-sm w-full max-w-[760px]">
        {VIEWS.map((v) => (
          <button key={v.id} onClick={() => setView(v.id)} className={`h-10 px-3 rounded-xl text-sm font-bold whitespace-nowrap transition-colors ${view === v.id ? 'bg-black text-[#C4A052]' : 'text-slate-500 hover:bg-slate-50'}`}>
            {v.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {view === 'details' && (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-black border-b-2 border-[#C4A052]">
                  <th className={`${th} w-12`}>#</th>
                  <th className={th}>Person</th>
                  <th className={th}>Amount (AED)</th>
                  <th className={th}>% of Total</th>
                  <th className={th}>Analytic Accounts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {a.PEOPLE.map((p, i) => {
                  const split = resolvePcts(p.SPLIT);
                  return (
                    <tr key={p.NAME} className="text-slate-800 align-middle">
                      <td className={`${td} text-xs font-bold text-slate-400`}>{i + 1}</td>
                      <td className={`${td} font-bold`} dir="auto">{p.NAME}</td>
                      <td className={`${td} font-black`}>{formatAmount(c.persons[i]?.AMOUNT)}</td>
                      <td className={td}>{formatPct(c.persons[i]?.PCT ?? 0)}</td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          {p.SPLIT.map((sp, k) => (
                            <span key={`${sp.ACCOUNT}|${sp.PROJECT || ''}`} className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${sp.PCT !== null ? 'bg-violet-50 text-violet-700' : 'bg-[#C4A052]/10 text-slate-700'}`} dir="auto">
                              {lineLabel(sp.ACCOUNT, sp.PROJECT)} {split.pcts[k].toFixed(2)}%
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-black border-t-2 border-[#C4A052] bg-[#C4A052]/5">
                  <td className={td} />
                  <td className={td}>Total</td>
                  <td className={td}>{formatAmount(personsTotal)}</td>
                  <td className={td}>100.00%</td>
                  <td className={td} />
                </tr>
              </tfoot>
            </table>
          )}

          {view === 'by-account' && (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-black border-b-2 border-[#C4A052]">
                  <th className={th}>Analytic Account</th>
                  <th className={th}>Project</th>
                  <th className={th}>Amount (AED)</th>
                  <th className={th}>%</th>
                </tr>
              </thead>
              <tbody>
                {c.accounts.map((x) => (
                  <Fragment key={`${x.ACCOUNT}|${x.PROJECT}`}>
                    <tr className="bg-slate-50/70 font-black text-slate-900 border-t border-slate-100">
                      <td className={td} dir="auto">{x.ACCOUNT}</td>
                      <td className={td} dir="auto">{x.PROJECT || '-'}</td>
                      <td className={td}>{formatAmount(x.AMOUNT)}</td>
                      <td className={td}>{formatPct(x.PCT)}</td>
                    </tr>
                    {x.PEOPLE.map((p) => (
                      <tr key={p.NAME} className="text-slate-500 text-[13px]">
                        <td className={`${td} !py-2`} dir="auto">↳ {p.NAME}</td>
                        <td className={`${td} !py-2`} />
                        <td className={`${td} !py-2`}>{formatAmount(p.AMOUNT)}</td>
                        <td className={`${td} !py-2`}>{formatPct(p.PCT)}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-black border-t-2 border-[#C4A052] bg-[#C4A052]/5">
                  <td className={td}>Total</td>
                  <td className={td} />
                  <td className={td}>{formatAmount(c.allocated)}</td>
                  <td className={td}>100.00%</td>
                </tr>
              </tfoot>
            </table>
          )}

          {view === 'account-summary' && (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-black border-b-2 border-[#C4A052]">
                  <th className={th}>Analytic Account</th>
                  <th className={th}>Project</th>
                  <th className={th}>Amount (AED)</th>
                  <th className={th}>%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {c.accounts.map((x) => (
                  <tr key={`${x.ACCOUNT}|${x.PROJECT}`} className="text-slate-800">
                    <td className={`${td} font-bold`} dir="auto">{x.ACCOUNT}</td>
                    <td className={td} dir="auto">{x.PROJECT || '-'}</td>
                    <td className={`${td} font-black`}>{formatAmount(x.AMOUNT)}</td>
                    <td className={td}>{formatPct(x.PCT)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-black border-t-2 border-[#C4A052] bg-[#C4A052]/5">
                  <td className={td}>Total</td>
                  <td className={td} />
                  <td className={td}>{formatAmount(c.allocated)}</td>
                  <td className={td}>100.00%</td>
                </tr>
              </tfoot>
            </table>
          )}

          {view === 'by-person' && (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-black border-b-2 border-[#C4A052]">
                  <th className={th}>Person</th>
                  <th className={th}>Analytic Account</th>
                  <th className={th}>%</th>
                  <th className={th}>Amount (AED)</th>
                </tr>
              </thead>
              <tbody>
                {c.persons.map((p) => (
                  <Fragment key={p.NAME}>
                    <tr className="bg-slate-50/70 font-black text-slate-900 border-t border-slate-100">
                      <td className={td} dir="auto">{p.NAME}</td>
                      <td className={td} />
                      <td className={td}>{formatPct(p.PCT)}</td>
                      <td className={td}>{formatAmount(p.AMOUNT)}</td>
                    </tr>
                    {c.lines
                      .filter((l) => l.PERSON === p.NAME)
                      .map((l) => (
                        <tr key={`${l.ACCOUNT}|${l.PROJECT || ''}`} className="text-slate-500 text-[13px]">
                          <td className={`${td} !py-2`} />
                          <td className={`${td} !py-2`} dir="auto">↳ {lineLabel(l.ACCOUNT, l.PROJECT)}</td>
                          <td className={`${td} !py-2`}>{formatPct(l.PCT)}</td>
                          <td className={`${td} !py-2`}>{formatAmount(l.AMOUNT)}</td>
                        </tr>
                      ))}
                  </Fragment>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-black border-t-2 border-[#C4A052] bg-[#C4A052]/5">
                  <td className={td}>Total</td>
                  <td className={td} />
                  <td className={td}>100.00%</td>
                  <td className={td}>{formatAmount(personsTotal)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
