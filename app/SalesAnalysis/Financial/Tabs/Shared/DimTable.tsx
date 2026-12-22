'use client';

import { useEffect, useMemo, useState } from 'react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { DimRow, f0, f2, pct1 } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';
import { Panel, Badge, gpTone, ShareBar, TableCard, THEAD } from '@/app/SalesAnalysis/Financial/Components/FinSalesUi';

/** `pageSize` set -> all rows, split into pages; otherwise only the top `limit` rows. */
export default function DimTable({ title, rows, label, showCosts, limit = 15, withAbc = false, pageSize }: { title: string; rows: DimRow[]; label: string; showCosts: boolean; limit?: number; withAbc?: boolean; pageSize?: number }) {
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [rows]);
  const size = pageSize || 0;
  const totalPages = size ? Math.max(1, Math.ceil(rows.length / size)) : 1;
  const curPage = Math.min(page, totalPages);
  const shown = size ? rows.slice((curPage - 1) * size, curPage * size) : rows.slice(0, limit);
  const pageNumbers = useMemo(() => {
    const out: (number | '…')[] = [];
    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || Math.abs(i - curPage) <= 2) out.push(i);
      else if (out[out.length - 1] !== '…') out.push('…');
    }
    return out;
  }, [totalPages, curPage]);

  return (
    <Panel title={title} subtitle={size ? `${rows.length} rows` : rows.length > limit ? `Top ${limit} of ${rows.length}` : `${rows.length} rows`}>
      <TableCard>
        <table className="w-full text-sm">
          <thead className={THEAD}><tr>
            <th className="px-4 py-3">{label}</th>{withAbc && <th>ABC</th>}<th>Paid</th><th>Free</th><th>Net Sales</th><th>Share</th>{showCosts && <><th>GP</th><th>GP %</th></>}<th>Returns</th>
          </tr></thead>
          <tbody className="text-center divide-y divide-slate-50">
            {rows.length === 0 && <NoData isTable colSpan={9} />}
            {shown.map(r => (
              <tr key={r.name} className="hover:bg-slate-50/60">
                <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                {withAbc && <td><Badge tone={r.abc === 'A' ? 'good' : r.abc === 'B' ? 'warn' : 'neutral'}>{r.abc}</Badge></td>}
                <td className="font-mono text-slate-600">{f0(r.paidUnits)}</td><td className="font-mono text-slate-600">{f0(r.freeUnits)}</td>
                <td className="font-mono font-bold text-[#B8860B]">{f2(r.sales)}</td><td><ShareBar value={r.share} /></td>
                {showCosts && <><td className={`font-mono font-bold ${r.gp < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{f2(r.gp)}</td><td><Badge tone={gpTone(r.gpPct)}>{pct1(r.gpPct)}</Badge></td></>}
                <td className="font-mono text-slate-600">{f2(r.returns)}</td>
              </tr>))}
          </tbody>
        </table>
      </TableCard>
      {size > 0 && rows.length > size && (
        <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-sm text-slate-500 font-medium">Showing {(curPage - 1) * size + 1}–{Math.min(curPage * size, rows.length)} of {rows.length}</div>
          <div className="flex items-center gap-1">
            <button disabled={curPage === 1} onClick={() => setPage(curPage - 1)} className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm font-bold text-slate-600 disabled:opacity-40 hover:border-[#D4AF37]">Prev</button>
            {pageNumbers.map((n, i) => n === '…'
              ? <span key={'e' + i} className="px-2 text-slate-400">…</span>
              : <button key={n} onClick={() => setPage(n)} className={`min-w-[38px] px-3 py-2 rounded-lg text-sm font-bold border ${n === curPage ? 'bg-slate-900 text-[#D4AF37] border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-[#D4AF37]'}`}>{n}</button>)}
            <button disabled={curPage === totalPages} onClick={() => setPage(curPage + 1)} className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm font-bold text-slate-600 disabled:opacity-40 hover:border-[#D4AF37]">Next</button>
          </div>
        </div>
      )}
    </Panel>
  );
}
