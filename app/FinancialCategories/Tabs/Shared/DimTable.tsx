'use client';

import NoData from '@/app/Components/DataState/NoDataTab';
import { DimRow, f0, f2, pct1 } from '@/app/FinancialCategories/Utils/FinCatCalculations';
import { Panel, Badge, gpTone, ShareBar, TableCard, THEAD } from '@/app/FinancialCategories/Components/FinCatUi';

export default function DimTable({ title, rows, label, showCosts, limit = 15, withAbc = false }: { title: string; rows: DimRow[]; label: string; showCosts: boolean; limit?: number; withAbc?: boolean }) {
  return (
    <Panel title={title} subtitle={rows.length > limit ? `Top ${limit} of ${rows.length}` : `${rows.length} rows`}>
      <TableCard>
        <table className="w-full text-sm">
          <thead className={THEAD}><tr>
            <th className="px-4 py-3">{label}</th>{withAbc && <th>ABC</th>}<th>Paid</th><th>Free</th><th>Net Sales</th><th>Share</th>{showCosts && <><th>GP</th><th>GP %</th></>}<th>Returns</th>
          </tr></thead>
          <tbody className="text-center divide-y divide-slate-50">
            {rows.length === 0 && <NoData isTable colSpan={9} />}
            {rows.slice(0, limit).map(r => (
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
    </Panel>
  );
}
