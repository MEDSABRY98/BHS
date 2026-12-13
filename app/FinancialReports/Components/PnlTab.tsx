'use client';

// P&L tab: the Income Statement of the month you pick (lines, AED, % of net sales). Click a line to see its accounts.

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, ChevronDown, ChevronRight, FileSpreadsheet } from 'lucide-react';
import RowChartModal from './RowChartModal';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import NiceSelect from '@/app/Reports/Scheduled/Components/NiceSelect';
import { getPnlData } from '../Service/FinancialReportsService';
import { buildStatement, hasBalance } from '../Utils/IncomeStatement';
import { exportPnlExcel } from '../Utils/PnlExport';
import type { MappingData } from '../Utils/FinancialReportsTypes';

const fmt = (n: number) => {
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? `(${s})` : s;
};
const fmtPct = (n: number) => {
  const s = `${Math.abs(n * 100).toFixed(1)}%`;
  return n < 0 ? `(${s})` : s;
};

export default function PnlTab({ reloadKey }: { reloadKey: number }) {
  const [data, setData] = useState<MappingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [monthId, setMonthId] = useState<number | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [chartRow, setChartRow] = useState<number | null>(null); // index of the row whose chart is open

  const load = useCallback(async () => {
    try {
      const d = await getPnlData();
      setData(d);
      setMonthId((cur) => (cur !== null && d.months.some((m) => m.id === cur) ? cur : d.months[d.months.length - 1]?.id ?? null));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the data');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const statement = useMemo(() => (data && monthId !== null ? buildStatement(data.accounts, monthId, data.sections) : null), [data, monthId]);

  // every month's statement, for the line charts
  const statements = useMemo(() => (data ? data.months.map((m) => ({ month: m, st: buildStatement(data.accounts, m.id, data.sections) })) : []), [data]);

  const accountsOf = (line: string) => {
    if (!data || monthId === null) return [];
    return data.accounts
      .filter((a) => a.line === line && a.amounts[monthId] !== undefined && hasBalance(a.amounts[monthId]))
      .sort((a, b) => a.order - b.order || a.account.localeCompare(b.account));
  };

  const toggle = (line: string) =>
    setOpen((cur) => {
      const n = new Set(cur);
      if (n.has(line)) n.delete(line);
      else n.add(line);
      return n;
    });

  if (error && !data) return <TabFetchError message={error} onRetry={() => void load()} />;
  if (!data) return <TabLoader />;
  if (data.months.length === 0) return <NoData title="NO MONTHS" message="Add a month card and upload its accounts first." />;

  const monthName = data.months.find((m) => m.id === monthId)?.name || '';
  const hasData = monthId !== null && data.accounts.some((a) => a.amounts[monthId] !== undefined);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">P&amp;L</h1>
        <div className="flex items-center gap-3">
          <div className="w-[240px]">
            <NiceSelect
              value={monthId === null ? '' : String(monthId)}
              options={data.months.map((m) => ({ value: String(m.id), label: m.name }))}
              onChange={(v) => setMonthId(Number(v))}
            />
          </div>
          <button
            type="button"
            disabled={!statement || !hasData}
            onClick={() => statement && monthId !== null && void exportPnlExcel(statement, data.accounts, monthId, monthName)}
            className="h-10 w-10 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group disabled:opacity-40"
            title="Export to Excel (closed + with accounts)"
          >
            <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />
          </button>
        </div>
      </div>

      {statement && hasData && statement.unmappedAccounts > 0 && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {statement.unmappedAccounts} account{statement.unmappedAccounts > 1 ? 's are' : ' is'} not mapped yet and not included. Map {statement.unmappedAccounts > 1 ? 'them' : 'it'} in the Mapping tab.
        </div>
      )}

      {statement && !hasData && <NoData title="NO DATA FOUND" message={`${monthName} has no accounts yet.`} />}

      {statement && hasData && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 text-center">
            <div className="text-lg font-black text-slate-900">Income Statement - {monthName}</div>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-black text-[#D4AF37] text-xs uppercase tracking-wider">
                <th className="px-5 py-3.5 text-center font-bold">Financial Item</th>
                <th className="px-5 py-3.5 text-center font-bold w-52">{monthName} (AED)</th>
                <th className="px-5 py-3.5 text-center font-bold w-40">% of Net Sales</th>
              </tr>
            </thead>
            <tbody>
              {statement.rows.map((r, ri) => ({ r, ri })).filter(({ r }) => r.kind === 'total' || hasBalance(r.amount)).map(({ r, ri }) => {
                const isTotal = r.kind === 'total';
                const accounts = r.kind === 'line' && open.has(r.key) ? accountsOf(r.line!) : [];
                const expandable = r.kind === 'line' && accountsOf(r.line!).length > 0;
                return (
                  <Fragment key={r.key}>
                    <tr
                      className={`border-t border-slate-100 ${isTotal ? 'bg-slate-100 font-black text-slate-900' : 'text-slate-800'} ${expandable ? 'cursor-pointer hover:bg-slate-50' : ''}`}
                      onClick={expandable ? () => toggle(r.key) : undefined}
                    >
                      <td className="px-5 py-3 text-center">
                        <span className="inline-flex items-center justify-center gap-1.5">
                          {expandable && (open.has(r.key) ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />)}
                          {r.label}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setChartRow(ri);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#B8932F] hover:bg-amber-50 transition-colors"
                            title={`Chart: ${r.label}`}
                          >
                            <BarChart3 className="w-4 h-4" />
                          </button>
                        </span>
                      </td>
                      <td className={`px-5 py-3 text-center tabular-nums ${r.amount < 0 ? 'text-red-600' : ''}`}>{fmt(r.amount)}</td>
                      <td className={`px-5 py-3 text-center tabular-nums ${r.pct < 0 ? 'text-red-600' : ''}`}>{fmtPct(r.pct)}</td>
                    </tr>
                    {accounts.map((a) => (
                      <tr key={a.account} className="bg-slate-50/70 text-slate-500 text-[13px] border-t border-slate-100">
                        <td className="px-5 py-2 text-center">{a.account}</td>
                        <td className="px-5 py-2 text-center tabular-nums">{fmt(a.amounts[monthId!] || 0)}</td>
                        <td className="px-5 py-2 text-center tabular-nums">{statement.netSales ? fmtPct((a.amounts[monthId!] || 0) / statement.netSales) : ''}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {chartRow !== null && statement && (
        <RowChartModal
          label={statement.rows[chartRow].label}
          expense={data.sections.find((x) => x.key === statement.rows[chartRow].line)?.sign === 'expense'}
          points={statements.map(({ month, st }) => ({ name: month.name, aed: st.rows[chartRow].amount, pct: st.rows[chartRow].pct * 100 }))}
          onClose={() => setChartRow(null)}
        />
      )}
    </div>
  );
}
