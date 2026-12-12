'use client';

// GRV Without Receiving · Analysis: everything saved in the archive (the same forms the user sees there),
// one row per GRV line → KPIs, monthly trend, customers, salespeople, branches, biggest forms and a salesperson × customer map.
// Clicking a customer / salesperson / branch filters the whole page by it.

import { useMemo, useState } from 'react';
import { Bar, BarChart, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts';
import { ArrowDownUp, Building2, CalendarRange, Crown, FileStack, PackageX, Search, TrendingDown, TrendingUp, UserRound, Users, Wallet, X } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import NiceSelect from '@/app/Reports/Scheduled/Components/NiceSelect';
import { formatAmount, formatDate, round2 } from '../Shared/FormsUtils';
import type { FormRecord } from '../Shared/FormsArchiveTypes';
import type { GrvWithoutReceiving } from './GrvWithoutReceivingTypes';

const NAVY = '#182E56';
const GOLD = '#C4A052';
const PALETTE = ['#182E56', '#C4A052', '#2F6FB2', '#D9822B', '#3E9C7A', '#8E5CC4', '#C2475A', '#5B7083', '#B9A06A', '#7FA7D9'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Line = {
  date: string; // GRV date yyyy-mm-dd
  month: string; // yyyy-mm
  amount: number;
  customer: string;
  salesperson: string;
  branch: string;
  claimId: string;
  claimRef: string;
  claimDate: string;
};

type SortKey = 'name' | 'count' | 'total' | 'avg';

/** same name typed in different ways → one group (case / extra spaces ignored); the first spelling is shown */
const keyOf = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const tidy = (s: string) => String(s || '').trim().replace(/\s+/g, ' ') || '—';
const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-');
  return y && m ? `${MONTHS[Number(m) - 1]} ${y.slice(2)}` : ym;
};
const shortAmount = (n: number) => (Math.abs(n) >= 1_000_000 ? `${round2(n / 1_000_000)}M` : Math.abs(n) >= 1000 ? `${Math.round(n / 100) / 10}K` : String(Math.round(n)));
const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

function addMonths(ym: string, delta: number) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** every month between two yyyy-mm (inclusive), so empty months show as 0 in the trend */
function monthRange(from: string, to: string) {
  const out: string[] = [];
  for (let m = from; m <= to && out.length < 120; m = addMonths(m, 1)) out.push(m);
  return out;
}

function group(lines: Line[], pick: (l: Line) => string) {
  const map = new Map<string, { name: string; total: number; count: number; claims: Set<string>; last: string }>();
  for (const l of lines) {
    const name = pick(l);
    const k = keyOf(name);
    const g = map.get(k) || { name, total: 0, count: 0, claims: new Set<string>(), last: '' };
    g.total += l.amount;
    g.count += 1;
    g.claims.add(l.claimId);
    if (l.date > g.last) g.last = l.date;
    map.set(k, g);
  }
  return Array.from(map.values())
    .map((g) => ({ name: g.name, total: round2(g.total), count: g.count, claims: g.claims.size, avg: round2(g.total / Math.max(1, g.count)), last: g.last }))
    .sort((a, b) => b.total - a.total);
}

export default function GrvWithoutReceivingAnalysis({ records }: { records: FormRecord<GrvWithoutReceiving>[] }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [salesperson, setSalesperson] = useState('');
  const [branch, setBranch] = useState('');
  const [customer, setCustomer] = useState('');
  const [search, setSearch] = useState('');
  const [tableView, setTableView] = useState<'customers' | 'salespersons' | 'branches'>('customers');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'total', dir: -1 });

  // every invoice line of every saved claim
  const allLines = useMemo<Line[]>(() => {
    const out: Line[] = [];
    for (const r of records) {
      const d = r.DATA || ({} as GrvWithoutReceiving);
      for (const l of Array.isArray(d.LINES) ? d.LINES : []) {
        const date = String(l.DATE || d.DATE || r.DOC_DATE || '').slice(0, 10);
        if (!date) continue;
        out.push({
          date,
          month: date.slice(0, 7),
          amount: round2(Number(l.VALUE) || 0),
          customer: tidy(d.CUSTOMER_NAME),
          salesperson: tidy(d.SALESPERSON_NAME),
          branch: tidy(l.BRANCH_NAME || l.BRANCH_NO),
          claimId: r.ID,
          claimRef: r.REF_NO,
          claimDate: String(d.DATE || r.DOC_DATE || '').slice(0, 10),
        });
      }
    }
    return out;
  }, [records]);

  // From / To (by invoice date); empty = no limit
  const range = useMemo(() => (from && to && from > to ? { from: to, to: from } : { from, to }), [from, to]);

  const inRange = (l: Line) => (!range.from || l.date >= range.from) && (!range.to || l.date <= range.to);

  const lines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allLines.filter(
      (l) =>
        inRange(l) &&
        (!salesperson || keyOf(l.salesperson) === salesperson) &&
        (!customer || keyOf(l.customer) === customer) &&
        (!branch || keyOf(l.branch) === branch) &&
        (!q || l.customer.toLowerCase().includes(q) || l.salesperson.toLowerCase().includes(q) || l.branch.toLowerCase().includes(q) || l.claimRef.toLowerCase().includes(q)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allLines, range.from, range.to, salesperson, customer, branch, search]);

  // dropdown lists (from the lines of the chosen period)
  const options = useMemo(() => {
    const base = allLines.filter(inRange);
    const list = (pick: (l: Line) => string) => group(base, pick).map((g) => ({ value: keyOf(g.name), label: g.name })).sort((a, b) => a.label.localeCompare(b.label));
    return { salespersons: list((l) => l.salesperson), customers: list((l) => l.customer) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allLines, range.from, range.to]);

  const total = round2(lines.reduce((s, l) => s + l.amount, 0));
  const claimCount = new Set(lines.map((l) => l.claimId)).size;
  const byCustomer = useMemo(() => group(lines, (l) => l.customer), [lines]);
  const bySalesperson = useMemo(() => group(lines, (l) => l.salesperson), [lines]);
  const byBranch = useMemo(() => group(lines, (l) => l.branch), [lines]);
  // the biggest claims (their lines inside the filters)
  const bigClaims = useMemo(() => {
    const map = new Map<string, { ref: string; salesperson: string; date: string; total: number; count: number }>();
    for (const l of lines) {
      const c = map.get(l.claimId) || { ref: l.claimRef, salesperson: l.salesperson, date: l.claimDate, total: 0, count: 0 };
      c.total += l.amount;
      c.count += 1;
      map.set(l.claimId, c);
    }
    return Array.from(map.values())
      .map((c) => ({ ...c, total: round2(c.total) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [lines]);

  // monthly trend (+ change vs the month before)
  const trend = useMemo(() => {
    if (!lines.length) return [];
    const months = lines.map((l) => l.month).sort();
    const sums = new Map<string, { total: number; count: number }>();
    for (const l of lines) {
      const m = sums.get(l.month) || { total: 0, count: 0 };
      m.total += l.amount;
      m.count += 1;
      sums.set(l.month, m);
    }
    return monthRange(months[0], months[months.length - 1]).map((m) => ({ month: m, label: monthLabel(m), total: round2(sums.get(m)?.total || 0), count: sums.get(m)?.count || 0 }));
  }, [lines]);

  const lastTwo = trend.slice(-2);
  const momChange = lastTwo.length === 2 && lastTwo[0].total > 0 ? pct(lastTwo[1].total - lastTwo[0].total, lastTwo[0].total) : null;
  const peak = trend.reduce<{ label: string; total: number } | null>((best, m) => (!best || m.total > best.total ? m : best), null);
  const monthsWithData = trend.filter((m) => m.total > 0).length;

  // donut: top 7 customers + Other
  const donut = useMemo(() => {
    const top = byCustomer.slice(0, 7).map((a) => ({ name: a.name, value: a.total }));
    const rest = round2(byCustomer.slice(7).reduce((s, a) => s + a.total, 0));
    return rest > 0 ? [...top, { name: 'Other', value: rest }] : top;
  }, [byCustomer]);

  const tableRows = useMemo(() => {
    const src = tableView === 'customers' ? byCustomer : tableView === 'branches' ? byBranch : bySalesperson;
    return [...src].sort((a, b) => {
      const k = sort.key;
      const va = a[k] as string | number;
      const vb = b[k] as string | number;
      return (typeof va === 'string' ? va.localeCompare(String(vb)) : (va as number) - (vb as number)) * sort.dir;
    });
  }, [tableView, byCustomer, bySalesperson, byBranch, sort]);

  const anyFilter = from || to || salesperson || customer || branch || search.trim();
  const clearFilters = () => {
    setFrom('');
    setTo('');
    setSalesperson('');
    setCustomer('');
    setBranch('');
    setSearch('');
  };

  const drill = (view: typeof tableView, name: string) => {
    const k = keyOf(name);
    if (view === 'customers') setCustomer((v) => (v === k ? '' : k));
    else if (view === 'branches') setBranch((v) => (v === k ? '' : k));
    else setSalesperson((v) => (v === k ? '' : k));
  };

  if (!allLines.length) return <NoData title="NO FORMS YET" message="Save a GRV Without Receiving form and its analysis shows here" />;

  const topCustomer = byCustomer[0];
  const topSalesperson = bySalesperson[0];

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-4">
        <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr_1fr_1.7fr] gap-2 items-center">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} dir="auto" placeholder="Search customer, salesperson, branch or ref…" className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
          </div>
          <NiceSelect value={salesperson} onChange={setSalesperson} searchPlaceholder="Search salesperson..." options={[{ value: '', label: 'All Salespeople' }, ...options.salespersons]} />
          <NiceSelect value={customer} onChange={setCustomer} searchPlaceholder="Search customer..." options={[{ value: '', label: 'All Customers' }, ...options.customers]} />
          <div className="flex items-center gap-2">
            <label className="relative flex-1 min-w-0">
              <span className="absolute -top-2 left-3 px-1 bg-white text-[9px] font-black uppercase tracking-[0.15em] text-slate-400">From</span>
              <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="w-full min-w-[9.5rem] h-11 px-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
            </label>
            <label className="relative flex-1 min-w-0">
              <span className="absolute -top-2 left-3 px-1 bg-white text-[9px] font-black uppercase tracking-[0.15em] text-slate-400">To</span>
              <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="w-full min-w-[9.5rem] h-11 px-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
            </label>
            {anyFilter && (
              <button type="button" onClick={clearFilters} className="h-11 w-11 shrink-0 rounded-xl text-red-600 hover:bg-red-50 flex items-center justify-center" title="Clear Filters">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {!lines.length ? (
        <NoData title="NO MATCHING GRVs" message="Nothing matches these filters" />
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3">
            <Kpi icon={Wallet} label="Total GRV Value" value={`AED ${formatAmount(total)}`} dark />
            <Kpi icon={PackageX} label="Forms" value={claimCount.toLocaleString()} sub={`${lines.length.toLocaleString()} GRVs`} />
            <Kpi icon={FileStack} label="Avg per Form" value={`AED ${formatAmount(total / Math.max(1, claimCount))}`} sub={`AED ${formatAmount(total / Math.max(1, lines.length))} per GRV`} />
            <Kpi icon={CalendarRange} label="Avg per Month" value={`AED ${formatAmount(total / Math.max(1, monthsWithData))}`} sub={peak ? `Peak: ${peak.label} · ${shortAmount(peak.total)}` : undefined} />
            <Kpi icon={Building2} label="Top Customer" value={topCustomer?.name || '—'} sub={topCustomer ? `${pct(topCustomer.total, total).toFixed(1)}% · AED ${formatAmount(topCustomer.total)}` : undefined} />
            <Kpi icon={Crown} label="Top Salesperson" value={topSalesperson?.name || '—'} sub={topSalesperson ? `${pct(topSalesperson.total, total).toFixed(1)}% · AED ${formatAmount(topSalesperson.total)}` : undefined} />
          </div>

          {/* Trend + donut */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <Card
              title="Monthly Trend"
              subtitle="By GRV date · bars = value, line = GRVs"
              className="xl:col-span-2"
              right={
                momChange !== null && (
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black ${momChange > 0 ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700'}`} title="Last month vs the month before">
                    {momChange > 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                    {momChange > 0 ? '+' : ''}
                    {momChange.toFixed(1)}% MoM
                  </span>
                )
              }
            >
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trend} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="grvBar" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={NAVY} stopOpacity={0.95} />
                        <stop offset="100%" stopColor={NAVY} stopOpacity={0.55} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="#EEF1F6" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fontWeight: 700, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="amt" tickFormatter={shortAmount} tick={{ fontSize: 11, fontWeight: 700, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={48} />
                    <YAxis yAxisId="cnt" orientation="right" allowDecimals={false} tick={{ fontSize: 11, fontWeight: 700, fill: '#C4A052' }} axisLine={false} tickLine={false} width={32} />
                    <Tooltip content={<TrendTip />} cursor={{ fill: 'rgba(24,46,86,0.05)' }} />
                    <Bar yAxisId="amt" dataKey="total" fill="url(#grvBar)" radius={[8, 8, 0, 0]} maxBarSize={44} />
                    <Line yAxisId="cnt" type="monotone" dataKey="count" stroke={GOLD} strokeWidth={2.5} dot={{ r: 3, fill: GOLD }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card title="By Customer" subtitle="Share of the total">
              <div className="h-[200px] relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donut}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={62}
                      outerRadius={92}
                      paddingAngle={2}
                      stroke="none"
                      onClick={(d: any) => {
                        const name = d?.payload?.name ?? d?.name;
                        if (name && name !== 'Other') drill('customers', name);
                      }}
                      className="cursor-pointer"
                    >
                      {donut.map((d, i) => (
                        <Cell key={d.name} fill={d.name === 'Other' ? '#CBD5E1' : PALETTE[i % PALETTE.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<AmountTip total={total} />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Customers</span>
                  <span className="text-2xl font-black text-slate-900">{byCustomer.length}</span>
                </div>
              </div>
              <div className="mt-3 space-y-1.5">
                {donut.map((d, i) => (
                  <button
                    key={d.name}
                    type="button"
                    onClick={() => d.name !== 'Other' && drill('customers', d.name)}
                    className={`w-full flex items-center gap-2 text-left rounded-lg px-2 py-1 ${d.name !== 'Other' ? 'hover:bg-slate-50' : 'cursor-default'} ${customer && keyOf(d.name) === customer ? 'bg-[#C4A052]/10' : ''}`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: d.name === 'Other' ? '#CBD5E1' : PALETTE[i % PALETTE.length] }} />
                    <span className="flex-1 min-w-0 truncate text-xs font-bold text-slate-700" dir="auto">{d.name}</span>
                    <span className="text-[11px] font-black text-slate-400">{pct(d.value, total).toFixed(1)}%</span>
                  </button>
                ))}
              </div>
            </Card>
          </div>

          {/* Salespeople + biggest claims */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <RankChart title="Top Salespeople" subtitle="Click a bar to filter by the salesperson" data={bySalesperson.slice(0, 10)} color={NAVY} active={salesperson} onPick={(n) => drill('salespersons', n)} total={total} />
            <Card title="Biggest Forms" subtitle="The forms with the highest value">
              <div className="space-y-2">
                {bigClaims.map((c, i) => (
                  <div key={c.ref + i} className="flex items-center gap-3 rounded-2xl border border-slate-100 px-3 py-2.5 hover:bg-slate-50/70">
                    <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-black shrink-0 ${i === 0 ? 'bg-[#C4A052] text-white' : 'bg-slate-100 text-slate-500'}`}>{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-black text-slate-800 truncate" dir="auto">{c.salesperson}</p>
                      <p className="text-[11px] font-semibold text-slate-400">
                        {c.ref} · {formatDate(c.date)} · {c.count} GRV{c.count === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-black text-slate-900">AED {formatAmount(c.total)}</p>
                      <div className="mt-1 h-1.5 w-24 rounded-full bg-slate-100 overflow-hidden ml-auto">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(4, pct(c.total, bigClaims[0]?.total || 1))}%`, background: `linear-gradient(90deg, ${NAVY}, ${GOLD})` }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Detail table */}
          <Card
            title="Breakdown"
            subtitle="Click a row to filter the page by it"
            right={
              <div className="flex items-center gap-1 p-1 bg-slate-50 rounded-xl">
                {(
                  [
                    ['customers', 'Customers', Building2],
                    ['salespersons', 'Salespeople', UserRound],
                    ['branches', 'Branches', Users],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTableView(id)}
                    className={`h-8 px-3 rounded-lg text-xs font-black flex items-center gap-1.5 ${tableView === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-slate-700'}`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {label}
                  </button>
                ))}
              </div>
            }
          >
            <div className="overflow-x-auto -mx-5 -mb-5">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-black text-[11px] font-black uppercase tracking-[0.15em] text-white text-center border-b-2 border-[#C4A052]">
                    <SortTh label={tableView === 'customers' ? 'Customer' : tableView === 'branches' ? 'Branch' : 'Salesperson'} k="name" sort={sort} setSort={setSort} />
                    <SortTh label="GRVs" k="count" sort={sort} setSort={setSort} />
                    <th className="py-3.5 px-3">Forms</th>
                    <SortTh label="Total (AED)" k="total" sort={sort} setSort={setSort} />
                    <SortTh label="Avg / GRV" k="avg" sort={sort} setSort={setSort} />
                    <th className="py-3.5 px-3 w-[22%]">Share</th>
                    <th className="py-3.5 px-3">Last GRV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {tableRows.map((r) => {
                    const share = pct(r.total, total);
                    const active = (tableView === 'customers' ? customer : tableView === 'branches' ? branch : salesperson) === keyOf(r.name);
                    return (
                      <tr key={r.name} onClick={() => drill(tableView, r.name)} className={`text-center cursor-pointer ${active ? 'bg-[#C4A052]/10' : 'hover:bg-slate-50/70'}`}>
                        <td className="py-3 px-3 font-bold text-slate-800 text-center" dir="auto">{r.name}</td>
                        <td className="py-3 px-3 font-semibold text-slate-500">{r.count.toLocaleString()}</td>
                        <td className="py-3 px-3 font-semibold text-slate-500">{r.claims.toLocaleString()}</td>
                        <td className="py-3 px-3 font-black text-slate-900">{formatAmount(r.total)}</td>
                        <td className="py-3 px-3 font-semibold text-slate-500">{formatAmount(r.avg)}</td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div className="h-full rounded-full" style={{ width: `${Math.max(2, share)}%`, background: `linear-gradient(90deg, ${NAVY}, ${GOLD})` }} />
                            </div>
                            <span className="w-12 text-center text-[11px] font-black text-slate-500">{share.toFixed(1)}%</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-semibold text-slate-500">{formatDate(r.last)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-[#182E56] text-white text-center">
                    <td className="py-3 px-3 text-center text-[10px] font-black uppercase tracking-[0.18em] text-[#C4A052]">Total · {tableRows.length}</td>
                    <td className="py-3 px-3 font-black">{lines.length.toLocaleString()}</td>
                    <td className="py-3 px-3 font-black">{claimCount.toLocaleString()}</td>
                    <td className="py-3 px-3 font-black">{formatAmount(total)}</td>
                    <td className="py-3 px-3 font-black">{formatAmount(total / Math.max(1, lines.length))}</td>
                    <td className="py-3 px-3" />
                    <td className="py-3 px-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

// ── pieces ──────────────────────────────────────────────────────────────

function Card({ title, subtitle, right, className = '', children }: { title: string; subtitle?: string; right?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <div className={`bg-white rounded-3xl border border-slate-100 shadow-sm p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-black text-slate-900 tracking-tight">{title}</h3>
          {subtitle && <p className="text-[11px] font-semibold text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, sub, dark }: { icon: any; label: string; value: string; sub?: string; dark?: boolean }) {
  return (
    <div className={`rounded-3xl p-4 border shadow-sm min-w-0 ${dark ? 'bg-[#182E56] border-[#182E56] text-white' : 'bg-white border-slate-100'}`}>
      <div className="flex items-center gap-2">
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${dark ? 'bg-white/10 text-[#C4A052]' : 'bg-[#C4A052]/10 text-[#B8860B]'}`}>
          <Icon className="w-4 h-4" />
        </span>
        <span className={`text-[10px] font-black uppercase tracking-[0.15em] ${dark ? 'text-[#C4A052]' : 'text-slate-400'}`}>{label}</span>
      </div>
      <p className={`mt-3 text-lg font-black truncate ${dark ? 'text-white' : 'text-slate-900'}`} dir="auto" title={value}>
        {value}
      </p>
      {sub && <p className={`text-[11px] font-semibold truncate ${dark ? 'text-white/60' : 'text-slate-400'}`} title={sub}>{sub}</p>}
    </div>
  );
}

function RankChart({ title, subtitle, data, color, active, onPick, total }: { title: string; subtitle: string; data: { name: string; total: number; count: number }[]; color: string; active: string; onPick: (name: string) => void; total: number }) {
  return (
    <Card title={title} subtitle={subtitle}>
      <div style={{ height: Math.max(160, data.length * 34 + 20) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, left: 0, bottom: 0 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11, fontWeight: 800, fill: '#334155' }} axisLine={false} tickLine={false} />
            <Tooltip content={<AmountTip total={total} />} cursor={{ fill: 'rgba(24,46,86,0.04)' }} />
            <Bar
              dataKey="total"
              radius={[0, 8, 8, 0]}
              maxBarSize={22}
              className="cursor-pointer"
              onClick={(d: any) => {
                const name = d?.payload?.name ?? d?.name;
                if (name) onPick(name);
              }}
              label={{ position: 'right', formatter: (v: any) => shortAmount(Number(v) || 0), fontSize: 11, fontWeight: 800, fill: '#64748B' }}
            >
              {data.map((d) => (
                <Cell key={d.name} fill={color} fillOpacity={!active || keyOf(d.name) === active ? 1 : 0.25} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function SortTh({ label, k, sort, setSort }: { label: string; k: SortKey; sort: { key: SortKey; dir: 1 | -1 }; setSort: (s: { key: SortKey; dir: 1 | -1 }) => void }) {
  const on = sort.key === k;
  return (
    <th className="py-3.5 px-3 text-center">
      <button type="button" onClick={() => setSort({ key: k, dir: on ? ((sort.dir * -1) as 1 | -1) : k === 'name' ? 1 : -1 })} className={`inline-flex items-center justify-center gap-1 uppercase ${on ? 'text-[#C4A052]' : ''}`}>
        {label} <ArrowDownUp className="w-3 h-3 opacity-70" />
      </button>
    </th>
  );
}

function TrendTip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;
  return (
    <div className="bg-white border border-slate-100 shadow-xl rounded-xl px-3 py-2">
      <p className="text-[11px] font-black text-slate-400 uppercase tracking-wider">{p.label}</p>
      <p className="text-sm font-black text-slate-900">AED {formatAmount(p.total)}</p>
      <p className="text-[11px] font-bold text-[#B8860B]">{p.count} GRV{p.count === 1 ? '' : 's'}</p>
    </div>
  );
}

function AmountTip({ active, payload, total }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  const name = p?.payload?.name ?? p?.name;
  const value = Number(p?.value) || 0;
  return (
    <div className="bg-white border border-slate-100 shadow-xl rounded-xl px-3 py-2">
      <p className="text-[11px] font-black text-slate-500" dir="auto">{name}</p>
      <p className="text-sm font-black text-slate-900">AED {formatAmount(value)}</p>
      <p className="text-[11px] font-bold text-slate-400">{pct(value, total).toFixed(1)}% of total</p>
    </div>
  );
}
