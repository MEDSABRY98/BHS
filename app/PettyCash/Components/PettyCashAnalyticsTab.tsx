'use client';

// Analytics (admin): the whole petty cash at a glance — totals, this year against last year, status mix, accounts, beneficiaries, employees.
// Two pickable lists next to the title narrow it down: the employees, and the claims (claim number + date). Nothing is saved.

import { useMemo, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, FileText, Users } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import MultiSelect, { type MultiOption } from '@/app/Reports/Scheduled/Components/MultiSelect';
import { formatAmount, formatDate, round2, uaeDateOf, uaeToday, type PettyCash } from '../Utils/PettyCashTypes';

// ── look ────────────────────────────────────────────────────────────────
const CARD = 'bg-white rounded-2xl border border-slate-200/70 shadow-[0_4px_20px_-6px_rgba(15,23,42,0.08)]';
const GOLD = '#B8892A'; // this year / the leading mark (3:1 on white)
const GOLD_SOFT = '#E6D3A3';
const INK = '#0f172a';
const MUTED = '#cbd5e1'; // last year / context
const ALERT = '#dc2626';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TH = 'px-3 py-2.5 text-[11px] font-black uppercase tracking-wider text-center whitespace-nowrap bg-black text-white border-b-2 border-[#C9A84C]';
const TD = 'px-3 py-2.5 text-center tabular-nums';

const compact = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(Math.abs(n) >= 100000 ? 0 : 1)}k` : String(Math.round(n)));
const pctOf = (a: number, b: number) => (b ? (a / b) * 100 : 0);
const pct = (a: number, b: number) => `${pctOf(a, b).toFixed(1)}%`;

interface Row {
  claim: string;
  claimDate: string;
  employee: string;
  status: PettyCash['STATUS'];
  invoiceDate: string;
  account: string;
  beneficiary: string;
  amount: number;
  hasInvoice: boolean;
}

const sum = (rs: Row[]) => round2(rs.reduce((s, r) => s + r.amount, 0));
function group<T>(rows: Row[], keyOf: (r: Row) => string, make: (k: string, rs: Row[]) => T): T[] {
  const m = new Map<string, Row[]>();
  for (const r of rows) {
    const k = keyOf(r);
    m.set(k, [...(m.get(k) || []), r]);
  }
  return [...m.entries()].map(([k, rs]) => make(k, rs));
}
const dayNo = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 864e5);

// ── small pieces ────────────────────────────────────────────────────────
function Delta({ now, before, dark }: { now: number; before: number; dark?: boolean }) {
  if (!before) return null;
  const d = ((now - before) / before) * 100;
  const up = d >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-xs font-black ${dark ? 'bg-white/10 text-[#E6D3A3]' : 'bg-slate-100 text-slate-700'}`}>
      <Icon className="w-3.5 h-3.5" />
      {up ? '+' : ''}
      {d.toFixed(1)}%
    </span>
  );
}

function ChartCard({ title, right, height = 'h-64', children }: { title: string; right?: ReactNode; height?: string; children: ReactNode }) {
  return (
    <div className={`${CARD} p-5`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="text-sm font-black text-slate-800">{title}</div>
        {right}
      </div>
      <div className={height}>{children}</div>
    </div>
  );
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500">
      <span className="w-2.5 h-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}

function ChartTip({ active, payload, label, suffix }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-slate-900 text-white px-3 py-2 shadow-xl text-xs space-y-1">
      <div className="font-black text-[#E6D3A3]">{label}</div>
      {payload
        .filter((p: any) => p.value !== null && p.value !== undefined)
        .map((p: any) => (
          <div key={p.dataKey} className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-sm" style={{ background: p.color || p.fill }} />
            <span className="text-slate-300">{p.name}</span>
            <span className="ml-auto pl-4 font-black tabular-nums">{suffix ? `${p.value}${suffix}` : formatAmount(p.value)}</span>
          </div>
        ))}
    </div>
  );
}

/** a ranked list: name, bar, figure — the bar is the share of the biggest row */
function RankList({ title, rows, total }: { title: string; rows: { name: string; total: number; rows: number }[]; total: number }) {
  const top = rows.slice(0, 8);
  const rest = rows.slice(8);
  const list = rest.length ? [...top, { name: `Others (${rest.length})`, total: round2(rest.reduce((s, r) => s + r.total, 0)), rows: rest.reduce((s, r) => s + r.rows, 0), other: true }] : top;
  const max = Math.max(...list.map((r) => r.total), 1);
  return (
    <div className={`${CARD} p-5`}>
      <div className="mb-4 text-sm font-black text-slate-800">{title}</div>
      <div className="space-y-3">
        {list.map((r, i) => (
          <div key={r.name}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-bold text-slate-800 truncate" dir="auto" title={r.name}>
                <span className="text-slate-300 font-black mr-2 tabular-nums">{(r as any).other ? '' : i + 1}</span>
                {r.name}
              </span>
              <span className="shrink-0 tabular-nums">
                <span className="font-black text-slate-900">{formatAmount(r.total)}</span>
                <span className="ml-2 text-xs font-bold text-slate-400">{pct(r.total, total)}</span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${(r.total / max) * 100}%`, background: (r as any).other ? MUTED : i === 0 ? GOLD : GOLD_SOFT }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** one whole split in two: a thin segmented bar with its figures under it */
function Split({ title, a, b, aLabel, bLabel, aColor, bColor, bAlert }: { title: string; a: number; b: number; aLabel: string; bLabel: string; aColor: string; bColor: string; bAlert?: boolean }) {
  const t = a + b;
  return (
    <div>
      <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">{title}</div>
      <div className="flex gap-0.5 h-2.5 rounded-full overflow-hidden bg-slate-100">
        <div style={{ width: `${pctOf(a, t)}%`, background: aColor }} />
        <div style={{ width: `${pctOf(b, t)}%`, background: bColor }} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {[
          { l: aLabel, v: a, c: aColor, alert: false },
          { l: bLabel, v: b, c: bColor, alert: !!bAlert },
        ].map((x) => (
          <div key={x.l}>
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              {x.alert ? <AlertTriangle className="w-3.5 h-3.5" style={{ color: x.c }} /> : <span className="w-2.5 h-2.5 rounded-sm" style={{ background: x.c }} />}
              {x.l}
            </div>
            <div className="mt-0.5 text-base font-black text-slate-900 tabular-nums">
              {formatAmount(x.v)} <span className="text-xs font-bold text-slate-400">{pct(x.v, t)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── the tab ─────────────────────────────────────────────────────────────
export default function PettyCashAnalyticsTab({ items }: { items: PettyCash[] }) {
  const [employees, setEmployees] = useState<string[]>([]);
  const [claims, setClaims] = useState<string[]>([]);

  const employeeOptions = useMemo<MultiOption[]>(() => {
    const m = new Map<string, { n: number; total: number }>();
    for (const p of items) {
      const k = p.EMPLOYEE_NAME || '—';
      const r = m.get(k) || { n: 0, total: 0 };
      r.n++;
      r.total += Number(p.TOTAL_AMOUNT) || 0;
      m.set(k, r);
    }
    return [...m.entries()]
      .map(([k, r]) => ({ value: k, label: k, hint: `${r.n} claims · AED ${formatAmount(r.total)}` }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
  }, [items]);

  // the claims offered follow the employees picked
  const claimOptions = useMemo<MultiOption[]>(
    () =>
      items
        .filter((p) => !employees.length || employees.includes(p.EMPLOYEE_NAME || '—'))
        .slice()
        .sort((a, b) => (a.CREATED_AT < b.CREATED_AT ? 1 : -1))
        .map((p) => ({ value: p.ID, label: `${p.ID} · ${formatDate(uaeDateOf(p.CREATED_AT))}`, hint: `${p.EMPLOYEE_NAME} · AED ${formatAmount(p.TOTAL_AMOUNT)}` })),
    [items, employees],
  );

  const shown = useMemo(() => items.filter((p) => (!employees.length || employees.includes(p.EMPLOYEE_NAME || '—')) && (!claims.length || claims.includes(p.ID))), [items, employees, claims]);

  const rows = useMemo<Row[]>(
    () =>
      shown.flatMap((p) =>
        (p.LINES || []).map((l) => ({
          claim: p.ID,
          claimDate: uaeDateOf(p.CREATED_AT),
          employee: p.EMPLOYEE_NAME || '—',
          status: p.STATUS,
          invoiceDate: String(l.INVOICE_DATE || '').slice(0, 10),
          account: (l.ACCOUNT || '').trim() || 'No account',
          beneficiary: (l.BENEFICIARY || '').trim() || 'No beneficiary',
          amount: Number(l.AMOUNT) || 0,
          hasInvoice: !!l.HAS_INVOICE,
        })),
      ),
    [shown],
  );

  const today = uaeToday();
  const year = Number(today.slice(0, 4));
  const yearNow = String(year);
  const yearPrev = String(year - 1);

  const s = useMemo(() => {
    const total = sum(rows);
    const claimSet = group(rows, (r) => r.claim, (k, rs) => ({ no: k, total: sum(rs) }));
    const closed = sum(rows.filter((r) => r.status !== 'OPEN'));
    const noInv = rows.filter((r) => !r.hasInvoice);
    const lags = rows.filter((r) => r.invoiceDate && r.claimDate).map((r) => Math.max(0, dayNo(r.claimDate) - dayNo(r.invoiceDate)));
    const biggest = claimSet.slice().sort((a, b) => b.total - a.total)[0];
    const sameDayPrev = `${year - 1}${today.slice(4)}`;
    const ytd = sum(rows.filter((r) => r.claimDate >= `${year}-01-01` && r.claimDate <= today));
    const ytdPrev = sum(rows.filter((r) => r.claimDate >= `${year - 1}-01-01` && r.claimDate <= sameDayPrev));
    return {
      total,
      claims: claimSet.length,
      closed,
      open: round2(total - closed),
      noInvRows: noInv.length,
      noInvAmount: sum(noInv),
      avgClaim: claimSet.length ? total / claimSet.length : 0,
      avgRow: rows.length ? total / rows.length : 0,
      openClaims: new Set(rows.filter((r) => r.status === 'OPEN').map((r) => r.claim)).size,
      avgLag: lags.length ? lags.reduce((a, b) => a + b, 0) / lags.length : 0,
      lags,
      biggest,
      ytd,
      ytdPrev,
    };
  }, [rows, year, today]);

  // Jan → Dec, this year against the year before
  const compareYears = (dateOf: (r: Row) => string) =>
    MONTHS.map((name, i) => {
      const mm = String(i + 1).padStart(2, '0');
      return {
        name,
        [yearPrev]: sum(rows.filter((r) => dateOf(r).slice(0, 7) === `${year - 1}-${mm}`)),
        [yearNow]: sum(rows.filter((r) => dateOf(r).slice(0, 7) === `${year}-${mm}`)),
      };
    });
  const perClaimMonth = useMemo(() => compareYears((r) => r.claimDate), [rows, year]); // eslint-disable-line react-hooks/exhaustive-deps
  const perInvoiceMonth = useMemo(() => compareYears((r) => r.invoiceDate), [rows, year]); // eslint-disable-line react-hooks/exhaustive-deps

  const cumulative = useMemo(() => {
    const nowM = Number(today.slice(5, 7));
    let a = 0;
    let b = 0;
    return perClaimMonth.map((m, i) => {
      a += Number((m as any)[yearPrev]) || 0;
      b += Number((m as any)[yearNow]) || 0;
      return { name: m.name, [yearPrev]: round2(a), [yearNow]: i + 1 <= nowM ? round2(b) : null };
    });
  }, [perClaimMonth, yearNow, yearPrev, today]);

  const delay = useMemo(() => {
    const buckets = [
      { name: '0–7 d', test: (d: number) => d <= 7 },
      { name: '8–14 d', test: (d: number) => d > 7 && d <= 14 },
      { name: '15–30 d', test: (d: number) => d > 14 && d <= 30 },
      { name: '31–60 d', test: (d: number) => d > 30 && d <= 60 },
      { name: '60+ d', test: (d: number) => d > 60 },
    ];
    return buckets.map((b) => ({ name: b.name, Rows: s.lags.filter(b.test).length }));
  }, [s.lags]);

  const byAccount = useMemo(() => group(rows, (r) => r.account, (k, rs) => ({ name: k, rows: rs.length, total: sum(rs) })).sort((a, b) => b.total - a.total), [rows]);
  const byBeneficiary = useMemo(() => group(rows, (r) => r.beneficiary, (k, rs) => ({ name: k, rows: rs.length, total: sum(rs) })).sort((a, b) => b.total - a.total), [rows]);
  const byEmployee = useMemo(
    () =>
      group(rows, (r) => r.employee, (k, rs) => ({ name: k, claims: new Set(rs.map((r) => r.claim)).size, rows: rs.length, total: sum(rs), noInvoice: rs.filter((r) => !r.hasInvoice).length })).sort(
        (a, b) => b.total - a.total,
      ),
    [rows],
  );
  const peak = useMemo(() => group(rows, (r) => r.claimDate.slice(0, 7), (k, rs) => ({ k, total: sum(rs) })).filter((m) => m.k).sort((a, b) => b.total - a.total)[0], [rows]);

  const topOf = (list: { name: string; total: number }[]) => list[0];
  const insights = [
    { label: 'Top Employee', name: topOf(byEmployee)?.name, total: topOf(byEmployee)?.total },
    { label: 'Top Account', name: topOf(byAccount)?.name, total: topOf(byAccount)?.total },
    { label: 'Top Beneficiary', name: topOf(byBeneficiary)?.name, total: topOf(byBeneficiary)?.total },
    { label: 'Peak Month', name: peak ? `${MONTHS[Number(peak.k.slice(5, 7)) - 1]} ${peak.k.slice(0, 4)}` : '', total: peak?.total },
  ];

  const yearLegend = (
    <div className="flex items-center gap-4">
      <Swatch color={MUTED} label={yearPrev} />
      <Swatch color={GOLD} label={yearNow} />
    </div>
  );
  const monthChart = (data: any[]) => (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="22%" barGap={2}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f6" />
        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(15,23,42,0.04)' }} />
        <Bar dataKey={yearPrev} name={yearPrev} fill={MUTED} radius={[4, 4, 0, 0]} maxBarSize={16} />
        <Bar dataKey={yearNow} name={yearNow} fill={GOLD} radius={[4, 4, 0, 0]} maxBarSize={16} />
      </BarChart>
    </ResponsiveContainer>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Analytics</h1>
        <div className="w-56 shrink-0">
          <MultiSelect
            matchWidth
            value={employees}
            options={employeeOptions}
            onChange={(v) => {
              setEmployees(v);
              setClaims([]);
            }}
            allLabel="All employees"
            allHint="Every employee"
            noun="employees"
            emptyText="All employees"
            searchPlaceholder="Search employees..."
            icon={<Users className="w-4 h-4" />}
          />
        </div>
        <div className="w-56 shrink-0">
          <MultiSelect
            matchWidth
            value={claims}
            options={claimOptions}
            onChange={setClaims}
            allLabel="All claims"
            allHint="Every claim"
            noun="claims"
            emptyText="All claims"
            searchPlaceholder="Search claim number or date..."
            icon={<FileText className="w-4 h-4" />}
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <NoData title="No petty cash rows" />
      ) : (
        <>
          {/* hero */}
          <div className="relative overflow-hidden rounded-3xl bg-[#0a0f1d] text-white p-6 sm:p-8">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#B8892A] via-[#E6D3A3] to-[#B8892A]" />
            <div className="flex flex-col xl:flex-row xl:items-end gap-8">
              <div className="shrink-0">
                <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[#E6D3A3]">Total Spend</div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-sm font-black text-slate-400">AED</span>
                  <span className="text-5xl font-black tabular-nums tracking-tight leading-none">{formatAmount(s.total)}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
                  {[`${s.claims} claims`, `${rows.length} rows`, `${byEmployee.length} employees`].map((t) => (
                    <span key={t} className="px-2.5 py-1 rounded-full bg-white/10 text-slate-200">{t}</span>
                  ))}
                </div>
              </div>
              <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-x-5 gap-y-6 xl:border-l xl:border-white/10 xl:pl-8">
                {[
                  { l: `YTD ${yearNow}`, v: formatAmount(s.ytd), x: <Delta now={s.ytd} before={s.ytdPrev} dark /> },
                  { l: 'Avg per Claim', v: formatAmount(s.avgClaim) },
                  { l: 'Largest Claim', v: formatAmount(s.biggest?.total || 0), x: <span className="text-xs font-bold text-[#E6D3A3]">{s.biggest?.no}</span> },
                  { l: 'Avg per Row', v: formatAmount(s.avgRow) },
                  { l: 'Avg Days to Claim', v: s.avgLag.toFixed(1) },
                  { l: 'No Invoice', v: String(s.noInvRows), x: <span className="text-xs font-bold text-slate-400">{pct(s.noInvRows, rows.length)}</span> },
                ].map((t) => (
                  <div key={t.l} className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 whitespace-nowrap">{t.l}</div>
                    <div className="mt-1.5 text-lg font-black tabular-nums whitespace-nowrap">{t.v}</div>
                    <div className="mt-1.5 h-6 flex items-center">{t.x}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* leaders */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {insights.map((i) => (
              <div key={i.label} className={`${CARD} px-4 py-3.5 border-l-4 border-l-[#B8892A]`}>
                <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">{i.label}</div>
                <div className="mt-1.5 text-base font-black text-slate-900 truncate" dir="auto" title={i.name}>{i.name || '—'}</div>
                <div className="mt-0.5 text-xs font-bold text-slate-500 tabular-nums">
                  AED {formatAmount(i.total || 0)} <span className="text-slate-400">· {pct(i.total || 0, s.total)}</span>
                </div>
              </div>
            ))}
          </div>

          {/* the three trends, one under the other */}
          <div className="space-y-4">
            <ChartCard title="Cumulative Spend · claim date" right={yearLegend} height="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={cumulative} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f6" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={44} />
                  <Tooltip content={<ChartTip />} />
                  <Line type="monotone" dataKey={yearPrev} name={yearPrev} stroke={MUTED} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                  <Line type="monotone" dataKey={yearNow} name={yearNow} stroke={GOLD} strokeWidth={2.5} dot={{ r: 3, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} connectNulls={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
            <ChartCard title="Spend per Month · claim date" right={yearLegend}>{monthChart(perClaimMonth)}</ChartCard>
            <ChartCard title="Spend per Month · invoice date" right={yearLegend}>{monthChart(perInvoiceMonth)}</ChartCard>
          </div>

          {/* two by two */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={`${CARD} p-5 space-y-6`}>
              <Split title="Open vs Closed" a={s.closed} b={s.open} aLabel="Closed" bLabel="Open" aColor={INK} bColor={GOLD} />
              <Split title="Invoices" a={round2(s.total - s.noInvAmount)} b={s.noInvAmount} aLabel="With invoice" bLabel="No invoice" aColor={INK} bColor={ALERT} bAlert />
            </div>
            <ChartCard title="Days from Invoice to Claim" height="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={delay} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%">
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f6" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={32} />
                  <Tooltip content={<ChartTip suffix=" rows" />} cursor={{ fill: 'rgba(15,23,42,0.04)' }} />
                  <Bar dataKey="Rows" name="Rows" radius={[4, 4, 0, 0]} maxBarSize={28}>
                    {delay.map((_, i) => (
                      <Cell key={i} fill={i >= 3 ? GOLD : GOLD_SOFT} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <RankList title="Accounts" rows={byAccount} total={s.total} />
            <RankList title="Beneficiaries" rows={byBeneficiary} total={s.total} />
          </div>

          <div className="space-y-2">
              <h3 className="text-sm font-black text-slate-800">Employees</h3>
              <div className={`${CARD} overflow-hidden`}>
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      {['Employee', 'Claims', 'Rows', 'Total (AED)', 'Avg per Claim', 'No Invoice', 'Share'].map((h) => (
                        <th key={h} className={TH}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {byEmployee.map((e) => (
                      <tr key={e.name} className="hover:bg-slate-50">
                        <td className={`${TD} font-bold text-slate-800`}>{e.name}</td>
                        <td className={TD}>{e.claims}</td>
                        <td className={TD}>{e.rows}</td>
                        <td className={`${TD} font-black`}>{formatAmount(e.total)}</td>
                        <td className={TD}>{formatAmount(e.claims ? e.total / e.claims : 0)}</td>
                        <td className={`${TD} ${e.noInvoice ? 'font-black text-red-600' : 'text-slate-300'}`}>{e.noInvoice}</td>
                        <td className={TD}>
                          <div className="flex items-center gap-2 justify-center">
                            <div className="w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <div className="h-full rounded-full" style={{ width: `${pctOf(e.total, s.total)}%`, background: GOLD }} />
                            </div>
                            <span className="w-12 text-xs font-bold text-slate-500">{pct(e.total, s.total)}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
          </div>
        </>
      )}
    </div>
  );
}
