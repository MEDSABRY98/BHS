'use client';

import { useMemo, useState } from 'react';
import { Filter } from 'lucide-react';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import { exportStyledExcelTable as exportInventoryCountingExcelTable } from '@/app/Components/Export/ExcelExport';
import { useICSession, useICTabRefresh } from '../Sessions/ICSessionContext';
import SessionBar, { ExcelIconButton, ModernSelect, StatBox, formatQty } from '../Sessions/SessionBar';
import { LotCell, PagerBar, usePaged } from '../Sessions/ICTableParts';

type Filter = 'all' | 'diff' | 'not_counted';

/** Expected (stock when the count opened) vs counted, per lot. */
export default function TotalCountTab() {
  useICTabRefresh('total_count');
  const { data, loading, error, refresh } = useICSession();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const lots = data?.lots ?? [];
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lots.filter((r) => {
      if (filter === 'diff' && r.variance === 0) return false;
      if (filter === 'not_counted' && !(r.counted === 0 && r.expected !== 0)) return false;
      if (!q) return true;
      return [r.productName, r.barcode, r.productId, r.lotNumber].some((v) => v.toLowerCase().includes(q));
    });
  }, [lots, search, filter]);

  const totals = useMemo(
    () => ({
      diffs: lots.filter((r) => r.variance !== 0).length,
      notCounted: lots.filter((r) => r.counted === 0 && r.expected !== 0).length,
      counted: lots.filter((r) => r.counted !== 0).length,
      net: lots.reduce((s, r) => s + r.variance, 0),
    }),
    [lots],
  );
  const paged = usePaged(rows, `${search}|${filter}|${data?.session.id ?? ''}`);

  const tableTotals = useMemo(() => {
    let expected = 0;
    let counted = 0;
    for (const r of rows) {
      expected += r.expected;
      counted += r.counted;
    }
    return {
      expected,
      counted,
      variance: counted - expected,
    };
  }, [rows]);

  const exportExcel = () =>
    exportInventoryCountingExcelTable(
      ['Product ID', 'Barcode', 'Product Name', 'Lot Number', 'Expiry Date', 'Expected', 'Counted', 'Variance'],
      rows.map((r) => [r.productId, r.barcode, r.productName, r.lotNumber, r.expiryDate, r.expected, r.counted, r.variance]),
      `Total_Count_${data?.session.name || 'Session'}.xlsx`,
      { sheetName: 'Total Count', numericColumns: ['Expected', 'Counted', 'Variance'], numericDecimalPlaces: 0, highlightNegativeInColumns: ['Variance'] },
    );

  return (
    <div className="space-y-5">
      <SessionBar
        search={search}
        onSearch={setSearch}
        beforeSearch={
          <ModernSelect
            className="w-full xl:w-56 shrink-0"
            icon={Filter}
            value={filter}
            onChange={(v) => setFilter(v as Filter)}
            options={[
              { value: 'all', label: `All (${lots.length.toLocaleString()})` },
              { value: 'diff', label: `Differences (${totals.diffs.toLocaleString()})` },
              { value: 'not_counted', label: `Not Counted (${totals.notCounted.toLocaleString()})` },
            ]}
          />
        }
      >
        <ExcelIconButton onClick={() => void exportExcel()} disabled={!rows.length} />
      </SessionBar>

      {loading && !data ? (
        <TabLoader />
      ) : error ? (
        <TabFetchError message={error} onRetry={() => void refresh()} />
      ) : !data ? (
        <NoData title="No open count" message="Start a count from the BHS mobile app. Closed counts are in the Archive tab." />
      ) : (
        <>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          <StatBox label="Lots Counted" value={`${totals.counted.toLocaleString()} / ${lots.length.toLocaleString()}`} tone="indigo" />
          <StatBox label="Differences" value={totals.diffs.toLocaleString()} tone={totals.diffs ? 'amber' : 'green'} />
          <StatBox label="Not Counted" value={totals.notCounted.toLocaleString()} tone={totals.notCounted ? 'red' : 'green'} />
          <StatBox label="Net Variance" value={`${totals.net > 0 ? '+' : ''}${formatQty(totals.net)}`} tone={totals.net === 0 ? 'green' : totals.net < 0 ? 'red' : 'amber'} />
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-sm text-center">
            <thead>
              <tr className="text-xs font-bold text-white uppercase tracking-[0.1em] bg-slate-900">
                <th className="text-center px-5 py-4 whitespace-nowrap">Product ID</th>
                <th className="text-center px-4 py-4">Barcode</th>
                <th className="text-center px-4 py-4">Product Name</th>
                <th className="text-center px-4 py-4">Lot</th>
                <th className="text-center px-4 py-4">Expected</th>
                <th className="text-center px-4 py-4">Counted</th>
                <th className="text-center px-5 py-4">Variance</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <NoData isTable colSpan={7} title="Nothing to show" message="No lots match this filter." />
              ) : (
                paged.pageRows.map((r) => (
                  <tr key={r.lotId} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-mono font-semibold text-slate-500 whitespace-nowrap">{r.productId || '-'}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-500 whitespace-nowrap">{r.barcode || '-'}</td>
                    <td className="px-4 py-3 font-bold text-slate-800">{r.productName}</td>
                    <td className="px-4 py-3"><LotCell lot={r.lotNumber} expiry={r.expiryDate} /></td>
                    <td className="px-4 py-3 text-center font-bold text-slate-700">{formatQty(r.expected)}</td>
                    <td className="px-4 py-3 text-center font-bold text-[#B8860B]">{formatQty(r.counted)}</td>
                    <td
                      className={`px-5 py-3 text-center font-black ${
                        r.variance === 0 ? 'text-emerald-600' : r.variance < 0 ? 'text-red-600' : 'text-amber-600'
                      }`}
                    >
                      {r.variance > 0 ? '+' : ''}
                      {formatQty(r.variance)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="bg-slate-100/90 border-t-2 border-slate-300 font-black text-sm">
                <tr>
                  <td colSpan={4} className="px-5 py-3.5"></td>
                  <td className="px-4 py-3.5 text-center font-bold text-slate-800">{formatQty(tableTotals.expected)}</td>
                  <td className="px-4 py-3.5 text-center font-black text-[#B8860B]">{formatQty(tableTotals.counted)}</td>
                  <td
                    className={`px-5 py-3.5 text-center font-black ${
                      tableTotals.variance === 0 ? 'text-emerald-600' : tableTotals.variance < 0 ? 'text-red-600' : 'text-amber-600'
                    }`}
                  >
                    {tableTotals.variance > 0 ? '+' : ''}
                    {formatQty(tableTotals.variance)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          </div>
          <PagerBar {...paged} noun="lots" />
        </div>
        </>
      )}
    </div>
  );
}
