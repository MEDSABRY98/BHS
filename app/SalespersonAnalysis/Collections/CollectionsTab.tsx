'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { Banknote, CreditCard, Users, Percent, X } from 'lucide-react';
import { UseSalespersonData } from '../Context/SalespersonDataContext';
import { Change, ComputeCollections, DaysSince } from '../Utils/SalespersonAggregations';
import { FmtDay, GOLD, INK, KpiCard, Money, Panel, SLATE, ShortMoney, SimpleTable, Whole } from '../Utils/Cards';
import { TagViewTable, TagViewToggle, type TagView } from '../Utils/TagViews';
import { CustomerLink, CustomerPopup } from '../Utils/CustomerPopup';

export default function CollectionsTab() {
  const { data } = UseSalespersonData();
  const c = useMemo(() => (data ? ComputeCollections(data) : null), [data]);
  const [section, setSection] = useState<'monthly' | 'list' | 'sales' | 'customers'>('monthly');
  const sections = [
    { id: 'monthly' as const, label: 'Monthly Collections' },
    { id: 'list' as const, label: 'Collections List' },
    { id: 'sales' as const, label: 'Sales vs Collections' },
    { id: 'customers' as const, label: 'Customers' },
  ];
  const [payment, setPayment] = useState<(typeof c extends null ? never : NonNullable<typeof c>['payments'][number]) | null>(null);
  const [view, setView] = useState<'customers' | 'unpaid'>('customers');
  // Default / No Tags / Tags Only (bhs_CUSTOMERS "CUSTOMER TAG")
  const [tagView, setTagView] = useState<TagView>('DEFAULT');
  const [popup, setPopup] = useState<string | null>(null);
  const tagsOf = useCallback((name: string) => data?.tagsByCustomer?.[name] || [], [data]);
  const nameOf = useCallback((r: { name: string }) => r.name, []);

  if (!data || !c) return null;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <KpiCard
          label="Net Collected"
          value={Money(c.cur.net)}
          icon={<Banknote className="w-5 h-5" />}
          accent="gold"
          change={Change(c.cur.net, c.prev.net)}
          previous={Money(c.prev.net)}
        />
        <KpiCard
          label="Payments"
          value={Whole(c.cur.payments)}
          icon={<CreditCard className="w-5 h-5" />}
          accent="ink"
          change={Change(c.cur.payments, c.prev.payments)}
          previous={Whole(c.prev.payments)}
          hint={`Avg payment ${Money(c.cur.avgPayment)}`}
        />
        <KpiCard
          label="Paying Customers"
          value={Whole(c.cur.customers)}
          icon={<Users className="w-5 h-5" />}
          accent="green"
          change={Change(c.cur.customers, c.prev.customers)}
          previous={Whole(c.prev.customers)}
        />
        <KpiCard
          label="Collection Rate"
          value={c.collectionRate === null ? '-' : `${c.collectionRate.toFixed(1)}%`}
          icon={<Percent className="w-5 h-5" />}
          accent="slate"
          hint="Net collected ÷ net sales in the period"
        />
      </div>

      {/* the sections below, one at a time */}
      <div className="flex gap-1 p-1 rounded-xl bg-slate-100">
        {sections.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setSection(x.id)}
            className={`flex-1 min-w-0 py-2.5 px-2 rounded-lg text-xs font-bold uppercase tracking-wider text-center truncate ${section === x.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
          >
            {x.label}
          </button>
        ))}
      </div>

      {section === 'monthly' ? (
        <Panel title="Monthly Collections" subtitle="This period vs same months last year">
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.monthly} margin={{ top: 10, right: 10, left: 0, bottom: 0 }} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={ShortMoney} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={55} />
                <Tooltip formatter={(v: any) => Money(Number(v))} cursor={{ fill: '#F8FAFC' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="current" name="This period" fill={GOLD} radius={[6, 6, 0, 0]} />
                <Bar dataKey="previous" name="Last year" fill={SLATE} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      ) : null}

      {section === 'list' ? (
        <Panel title="Collections List">
          <SimpleTable
            rows={c.payments}
            onRowClick={setPayment}
            columns={[
              { header: 'Date', cell: (r) => FmtDay(r.date) },
              { header: 'Customer', cell: (r) => <span className="font-bold text-slate-900">{r.customer}</span> },
              { header: 'Number', cell: (r) => <span className="font-mono block max-w-[110px] mx-auto truncate">{r.number || '-'}</span> },
              { header: 'Type', cell: (r) => r.type },
              { header: 'Amount', cell: (r) => <span className={`font-mono font-bold ${r.amount < 0 ? 'text-red-600' : ''}`}>{Money(r.amount)}</span> },
              { header: 'Days Since Previous', cell: (r) => (r.daysSincePrev == null ? '-' : Whole(r.daysSincePrev)) },
            ]}
          />
        </Panel>
      ) : null}

      {section === 'sales' ? (
        <Panel title="Sales vs Collections" subtitle="Net sales and net collected per month">
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={c.monthly} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={ShortMoney} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={55} />
                <Tooltip formatter={(v: any) => Money(Number(v))} cursor={{ fill: '#F8FAFC' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="sales" name="Net Sales" fill={INK} radius={[6, 6, 0, 0]} />
                <Line type="monotone" dataKey="current" name="Collected" stroke={GOLD} strokeWidth={3} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      ) : null}

      {section === 'customers' ? (
      <Panel
        title={view === 'customers' ? 'Collections per Customer' : 'Customers Who Did Not Pay'}
        subtitle={
          view === 'customers'
            ? 'Net collected in the period'
            : 'Balance and no payment in the period'
        }
        right={
          <div className="flex flex-wrap items-center justify-end gap-2">
          <TagViewToggle view={tagView} onChange={setTagView} />
          <div className="flex bg-slate-100 rounded-xl p-1 gap-1">
            {(
              [
                ['customers', `Customers (${c.customers.length})`],
                ['unpaid', `Did Not Pay (${c.unpaid.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setView(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${view === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {label}
              </button>
            ))}
          </div>
          </div>
        }
      >
        {view === 'customers' ? (
          <TagViewTable
            view={tagView}
            rows={c.customers}
            nameOf={nameOf}
            tagsOf={tagsOf}
            onOpenTag={setPopup}
            columns={[
              { header: '#', cell: (_, i) => <span className="text-slate-400">{i + 1}</span> },
              { header: 'Customer', cell: (r) => <CustomerLink name={r.name} onOpen={setPopup} /> },
              { header: 'City', cell: (r) => r.city },
              { header: 'Net Collection', cell: (r) => <span className="font-mono font-bold">{Money(r.net)}</span> },
              { header: 'Payments', cell: (r) => Whole(r.payments) },
              { header: 'Last Payment', cell: (r) => FmtDay(r.last) },
            ]}
            totals={(list) => ['', 'TOTAL', '', Money(list.reduce((s, r) => s + r.net, 0)), Whole(list.reduce((s, r) => s + r.payments, 0)), '']}
          />
        ) : (
          <TagViewTable
            view={tagView}
            rows={c.unpaid}
            nameOf={nameOf}
            tagsOf={tagsOf}
            onOpenTag={setPopup}
            empty="Every customer with a balance paid in this period"
            columns={[
              { header: '#', cell: (_, i) => <span className="text-slate-400">{i + 1}</span> },
              { header: 'Customer', cell: (r) => <CustomerLink name={r.name} onOpen={setPopup} /> },
              { header: 'City', cell: (r) => r.city },
              { header: 'Balance', cell: (r) => <span className="font-mono font-bold">{Money(r.balance)}</span> },
              {
                header: 'Last Payment',
                cell: (r) => (r.lastPayment ? FmtDay(r.lastPayment) : <span className="text-red-600 font-semibold">Never</span>),
              },
              {
                header: 'Days Since',
                cell: (r) => {
                  const days = DaysSince(r.lastPayment);
                  if (days === null) return '-';
                  return <span className={days > 90 ? 'text-red-600 font-bold' : days > 30 ? 'text-amber-600 font-semibold' : ''}>{Whole(days)}</span>;
                },
              },
            ]}
            totals={(list) => ['', 'TOTAL', '', Money(list.reduce((s, r) => s + r.balance, 0)), '', '']}
          />
        )}
      </Panel>
      ) : null}
      <CustomerPopup name={popup} onClose={() => setPopup(null)} mode="debit" />
      {payment ? (
        <div className="fixed inset-0 z-[80] bg-slate-900/40 flex items-center justify-center p-4" onClick={() => setPayment(null)}>
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h4 className="font-black text-slate-900 break-words min-w-0">{payment.customer}</h4>
              <button type="button" onClick={() => setPayment(null)} className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-slate-400 font-semibold">Date</dt>
              <dd className="font-bold text-slate-900">{FmtDay(payment.date)}</dd>
              <dt className="text-slate-400 font-semibold">Number</dt>
              <dd className="font-mono font-bold text-slate-900 break-all">{payment.number || '-'}</dd>
              <dt className="text-slate-400 font-semibold">Type</dt>
              <dd className="font-bold text-slate-900">{payment.type}</dd>
              <dt className="text-slate-400 font-semibold">Amount</dt>
              <dd className={`font-mono font-bold ${payment.amount < 0 ? 'text-red-600' : 'text-slate-900'}`}>{Money(payment.amount)}</dd>
              <dt className="text-slate-400 font-semibold">Days Since Previous</dt>
              <dd className="font-bold text-slate-900">{payment.daysSincePrev == null ? '-' : Whole(payment.daysSincePrev)}</dd>
            </dl>
          </div>
        </div>
      ) : null}
    </div>
  );
}
