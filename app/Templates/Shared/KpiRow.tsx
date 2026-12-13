// The row of number cards on top of a tool's result: the cards share the full width of the row (or `columns` per row).

export default function KpiRow({ items, columns }: { items: { label: string; value: string }[]; columns?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:[grid-template-columns:repeat(var(--kpi-count),minmax(0,1fr))]" style={{ '--kpi-count': columns ?? items.length } as React.CSSProperties}>
      {items.map((k) => (
        <div key={k.label} className="rounded-2xl border border-slate-100 bg-white p-4 text-center shadow-sm">
          <b dir="ltr" className="block text-xl font-black tabular-nums text-[#182E56]">
            {k.value}
          </b>
          <span className="mt-1 block text-xs font-bold text-slate-500">{k.label}</span>
        </div>
      ))}
    </div>
  );
}
