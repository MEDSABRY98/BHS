import NoData from '@/app/Components/DataState/NoDataTab';
import { SharedTabProps } from '../Types';

// Months that still carry an open balance, built from the same open items as the Overdue tab
function OpenMonthCards({ invoices }: { invoices: SharedTabProps['filteredOverdueInvoices'] }) {
  const months = new Map<string, { date: Date; amount: number; count: number }>();
  invoices.forEach((inv) => {
    const date = inv.parsedDate || new Date(inv.date);
    if (!inv.date || isNaN(date.getTime())) return;
    const key = `${date.getFullYear()}-${date.getMonth()}`;
    const entry = months.get(key) || { date: new Date(date.getFullYear(), date.getMonth(), 1), amount: 0, count: 0 };
    entry.amount += inv.difference;
    entry.count += 1;
    months.set(key, entry);
  });

  const cards = Array.from(months.values())
    .filter((m) => Math.abs(m.amount) > 0.01)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
  if (cards.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <NoData />
      </div>
    );
  }

  const total = cards.reduce((sum, m) => sum + m.amount, 0);
  const totalDue = cards.reduce((sum, m) => sum + Math.max(m.amount, 0), 0);
  const now = new Date();
  const money = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });

  // Colour by the age of the month: this/last month, two to three months, older. A negative month is a credit.
  const toneOf = (date: Date, amount: number) => {
    if (amount < 0) return { bar: 'bg-sky-500', text: 'text-sky-700', soft: 'bg-sky-50' };
    const age = (now.getFullYear() - date.getFullYear()) * 12 + now.getMonth() - date.getMonth();
    if (age <= 1) return { bar: 'bg-emerald-500', text: 'text-emerald-700', soft: 'bg-emerald-50' };
    if (age <= 3) return { bar: 'bg-amber-500', text: 'text-amber-700', soft: 'bg-amber-50' };
    return { bar: 'bg-red-500', text: 'text-red-700', soft: 'bg-red-50' };
  };

  return (
    <div className="space-y-3" style={{ direction: 'ltr' }}>
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-black text-slate-900">Open Months ({cards.length})</h3>
        <span className="text-lg font-black text-slate-900 tabular-nums">{money(total)}</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {cards.map((m) => {
          const tone = toneOf(m.date, m.amount);
          const share = m.amount > 0 && totalDue > 0 ? (m.amount / totalDue) * 100 : 0;
          return (
            <div key={m.date.getTime()} className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow overflow-hidden text-center">
              <div className={`h-1.5 ${tone.bar}`} />
              <div className="p-4 space-y-2">
                <div className="text-sm font-bold text-slate-500">
                  {m.date.toLocaleString('en-US', { month: 'long' })} {m.date.getFullYear()}
                </div>
                <div className={`text-2xl font-black tabular-nums ${tone.text}`}>{money(m.amount)}</div>
                <div className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${tone.soft} ${tone.text}`}>
                  {m.count} {m.count === 1 ? 'item' : 'items'}
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${share}%` }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function MonthlyTab(props: SharedTabProps) {
  return <OpenMonthCards invoices={props.filteredOverdueInvoices} />;
}
