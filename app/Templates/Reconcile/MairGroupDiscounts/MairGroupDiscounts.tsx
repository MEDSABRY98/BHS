'use client';

// Mair Group Discounts: pick the month's sales pivot, add the month's discounts, and see how each discount is spread
// over the cities (by the sales of its scope), or the share of an item in the sales by city. Nothing is saved.

import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import UploadZone from '../../Shared/UploadZone';
import KpiRow from '../../Shared/KpiRow';
import { readFirstSheet } from '../../Shared/readSheet';
import {
  SCOPE_LABEL,
  analyzeShare,
  classTotals,
  distributeDiscount,
  itemName,
  parsePivot,
  sum,
  type Discount,
  type FoodClass,
  type Pivot,
  type Scope,
} from './mairGroupDiscountsLogic';

const card = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm';
const input = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#C4A052]';
const money = (n: number) => (n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pct = (n: number) => (n || 0).toFixed(2) + '%';
type Tab = 'add' | 'view' | 'share';
const SCOPES: Scope[] = ['all', 'food', 'nonfood', 'foodnonfood', 'specific'];

function Bars({ labels, values, tone = 'bg-[#C4A052]' }: { labels: string[]; values: number[]; tone?: string }) {
  return (
    <div className="mt-4 space-y-2">
      {labels.map((c, i) => (
        <div key={c + i} className="grid grid-cols-[140px_1fr_70px] items-center gap-3 text-sm">
          <span className="truncate font-bold text-slate-700">{c}</span>
          <span className="h-3 overflow-hidden rounded-full bg-slate-100">
            <span className={`block h-full rounded-full ${tone}`} style={{ width: `${Math.max(0, Math.min(100, values[i]))}%` }} />
          </span>
          <span dir="ltr" className="text-right font-bold text-slate-500">
            {pct(values[i])}
          </span>
        </div>
      ))}
    </div>
  );
}

/** picks items grouped by account, with a search box and a checkbox for a whole group */
function ItemPicker({ pivot, selected, onChange }: { pivot: Pivot; selected: Set<number>; onChange: (s: Set<number>) => void }) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const f = q.trim().toLowerCase();
    const map = new Map<string, number[]>();
    pivot.items.forEach((it, idx) => {
      if (f && !it.label.toLowerCase().includes(f)) return;
      const g = it.account || 'Other items';
      map.set(g, [...(map.get(g) || []), idx]);
    });
    return [...map.entries()];
  }, [pivot, q]);
  const toggle = (idxs: number[], on: boolean) => {
    const n = new Set(selected);
    idxs.forEach((i) => (on ? n.add(i) : n.delete(i)));
    onChange(n);
  };
  return (
    <div className="mt-3">
      <input className={input} placeholder="Search items..." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mt-2 max-h-[320px] overflow-auto rounded-xl border border-slate-200">
        {groups.map(([g, idxs]) => (
          <div key={g}>
            <label className="flex items-center gap-2 bg-slate-50 px-3 py-2 text-sm font-black text-slate-800">
              <input type="checkbox" checked={idxs.every((i) => selected.has(i))} onChange={(e) => toggle(idxs, e.target.checked)} />
              {g}
            </label>
            {idxs.map((i) => (
              <label key={i} className="flex items-center gap-2 px-6 py-1.5 text-sm text-slate-700">
                <input type="checkbox" checked={selected.has(i)} onChange={(e) => toggle([i], e.target.checked)} />
                <span className="flex-1 truncate">{itemName(pivot.items[i])}</span>
                <span dir="ltr" className="text-xs text-slate-400">
                  {money(pivot.items[i].total)}
                </span>
              </label>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MairGroupDiscounts() {
  const [tab, setTab] = useState<Tab>('add');
  const [error, setError] = useState('');

  // the pivot of the discounts tabs (it can change the classification), and the one of the share tab
  const [fileName, setFileName] = useState<string | null>(null);
  const [pivot, setPivot] = useState<Pivot | null>(null);
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [nextId, setNextId] = useState(1);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [specific, setSpecific] = useState<Set<number>>(new Set());
  const [viewId, setViewId] = useState<number | null>(null);

  const [shareFile, setShareFile] = useState<string | null>(null);
  const [sharePivot, setSharePivot] = useState<Pivot | null>(null);
  const [shareChosen, setShareChosen] = useState<Set<number>>(new Set());
  const [shareRun, setShareRun] = useState<number[] | null>(null);

  const load = async (file: File) => {
    setError('');
    setFileName(file.name);
    try {
      setPivot(parsePivot(await readFirstSheet(file) as any[][]));
      setDiscounts([]);
      setSpecific(new Set());
      setViewId(null);
    } catch (e: any) {
      setPivot(null);
      setError(e?.message || 'Could not read the file');
    }
  };

  const loadShare = async (file: File) => {
    setError('');
    setShareFile(file.name);
    try {
      setSharePivot(parsePivot(await readFirstSheet(file) as any[][]));
      setShareChosen(new Set());
      setShareRun(null);
    } catch (e: any) {
      setSharePivot(null);
      setError(e?.message || 'Could not read the file');
    }
  };

  const setClass = (idx: number, cls: FoodClass) => setPivot((p) => (p ? { ...p, items: p.items.map((it, i) => (i === idx ? { ...it, foodClass: cls } : it)) } : p));

  const addDiscount = () => {
    const value = Number(amount);
    if (!value || value <= 0) return setError('Enter a discount value greater than zero');
    if (scope === 'specific' && specific.size === 0) return setError('Choose at least one item for the specific scope');
    setError('');
    setDiscounts((d) => [...d, { id: nextId, name: name.trim() || `Discount #${nextId}`, amount: value, scope, itemIdx: scope === 'specific' ? [...specific] : [] }]);
    setNextId((n) => n + 1);
    setName('');
    setAmount('');
    setSpecific(new Set());
  };

  const cls = useMemo(() => (pivot ? classTotals(pivot) : null), [pivot]);
  const viewed = discounts.find((d) => d.id === viewId) ?? discounts[0] ?? null;
  const dist = pivot && viewed ? distributeDiscount(viewed, pivot) : null;
  const share = sharePivot && shareRun ? analyzeShare(sharePivot, shareRun.map((i) => sharePivot.items[i])) : null;

  const tabBtn = (t: Tab, label: string) => (
    <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-xl px-4 py-2 text-sm font-bold transition-colors ${tab === t ? 'bg-[#182E56] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
      {label}
    </button>
  );
  const scopeText = (d: Discount) => SCOPE_LABEL[d.scope] + (d.scope === 'specific' ? ` (${d.itemIdx.length} items)` : '');

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {tabBtn('add', '1 — Add discounts')}
        {tabBtn('view', '2 — Discount distribution')}
        {tabBtn('share', '3 — Item share')}
      </div>
      {error && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          {error}
        </p>
      )}

      {tab === 'add' && (
        <>
          <section className={card}>
            <h2 className="mb-1 text-base font-black text-slate-900">1. Upload the month&apos;s sales</h2>
            <p className="mb-3 text-xs text-slate-400">Pivot Analytic Items from Odoo (cities × items). The same data is used as the weights to spread each discount by its scope.</p>
            <UploadZone accept=".xlsx,.xls" title="Drop the Excel file here or click to choose" fileName={fileName} onFile={load} />
          </section>

          {pivot && cls && (
            <>
              <section className={card}>
                <h2 className="mb-1 text-base font-black text-slate-900">2. Food / non-food classification</h2>
                <p className="mb-3 text-xs text-slate-400">Taken from the account name or the item path. If an item is classified wrongly, change it below.</p>
                <KpiRow
                  items={[
                    { label: 'Food total', value: money(sum(cls.food)) },
                    { label: 'Non-food total', value: money(sum(cls.nonfood)) },
                    { label: 'Unclassified', value: money(sum(cls.other)) },
                  ]}
                />
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-bold text-slate-700">Show / edit the classification of every item</summary>
                  <div className="mt-2 max-h-[320px] overflow-auto">
                    {pivot.items.map((it, idx) => (
                      <div key={idx} className="flex items-center gap-3 border-b border-slate-100 py-1.5 text-sm">
                        <span className="flex-1 truncate text-slate-700">{itemName(it)}</span>
                        <span dir="ltr" className="text-xs text-slate-400">
                          {money(it.total)}
                        </span>
                        <select value={it.foodClass} onChange={(e) => setClass(idx, e.target.value as FoodClass)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs">
                          <option value="Food">Food</option>
                          <option value="Non-Food">Non-food</option>
                          <option value="Other">Unclassified</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </details>
              </section>

              <section className={card}>
                <h2 className="mb-3 text-base font-black text-slate-900">3. Add a discount</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-bold text-slate-700">
                    Discount name / description
                    <input className={`${input} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Floor cleaners discount - February" />
                  </label>
                  <label className="text-sm font-bold text-slate-700">
                    Discount value (for all cities)
                    <input type="number" step="0.01" dir="ltr" className={`${input} mt-1`} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
                  </label>
                </div>
                <p className="mb-2 mt-4 text-sm font-bold text-slate-700">Scope (the items the discount works on)</p>
                <div className="flex flex-wrap gap-2">
                  {SCOPES.map((s) => (
                    <button key={s} type="button" onClick={() => setScope(s)} className={`rounded-xl border px-3 py-1.5 text-sm font-bold ${scope === s ? 'border-[#C4A052] bg-[#C4A052]/15 text-slate-900' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                      {SCOPE_LABEL[s]}
                    </button>
                  ))}
                </div>
                {scope === 'specific' && (
                  <>
                    <ItemPicker pivot={pivot} selected={specific} onChange={setSpecific} />
                    <p className="mt-2 text-xs text-slate-400">
                      {specific.size ? `${specific.size} items selected — their sales: ${money([...specific].reduce((a, i) => a + pivot.items[i].total, 0))}` : 'No items selected yet'}
                    </p>
                  </>
                )}
                <button type="button" onClick={addDiscount} className="mt-4 rounded-xl bg-[#C4A052] px-4 py-2 text-sm font-bold text-[#0a0f1d] hover:brightness-95">
                  + Add the discount to the list
                </button>
              </section>

              <section className={card}>
                <h2 className="mb-3 text-base font-black text-slate-900">4. The month&apos;s discounts</h2>
                {discounts.length === 0 ? (
                  <p className="text-sm text-slate-400">No discounts added yet</p>
                ) : (
                  <table className="w-full text-center">
                    <thead>
                      <tr>
                        <th>Discount</th>
                        <th>Scope</th>
                        <th>Value</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {discounts.map((d) => (
                        <tr key={d.id}>
                          <td>{d.name}</td>
                          <td>{scopeText(d)}</td>
                          <td dir="ltr">{money(d.amount)}</td>
                          <td>
                            <button type="button" title="Delete" onClick={() => setDiscounts((l) => l.filter((x) => x.id !== d.id))} className="text-slate-400 hover:text-red-600">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      <tr className="font-black">
                        <td>Total</td>
                        <td />
                        <td dir="ltr">{money(discounts.reduce((a, d) => a + d.amount, 0))}</td>
                        <td />
                      </tr>
                    </tbody>
                  </table>
                )}
              </section>
            </>
          )}
        </>
      )}

      {tab === 'view' &&
        (!pivot || discounts.length === 0 ? (
          <p className="p-10 text-center text-sm font-bold text-slate-400">Upload the sales data and add at least one discount in the first tab to see the distribution here.</p>
        ) : (
          viewed &&
          dist && (
            <>
              <section className={card}>
                <label className="text-sm font-bold text-slate-700">
                  Discount
                  <select className={`${input} mt-1`} value={viewed.id} onChange={(e) => setViewId(Number(e.target.value))}>
                    {discounts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} — {scopeText(d)} — {money(d.amount)}
                      </option>
                    ))}
                  </select>
                </label>
              </section>
              <section className={card}>
                <h2 className="mb-3 text-base font-black text-slate-900">Distribution of &quot;{viewed.name}&quot; over the cities</h2>
                <KpiRow items={[{ label: 'Scope', value: scopeText(viewed) }, { label: 'Discount value', value: money(viewed.amount) }, { label: 'Spread over', value: `${pivot.cities.length} cities` }]} />
                <table className="mt-4 w-full text-center">
                  <thead>
                    <tr>
                      <th>City</th>
                      <th>Discount given to the city</th>
                      <th>% of the total discount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pivot.cities.map((c, i) => (
                      <tr key={c + i}>
                        <td>{c}</td>
                        <td dir="ltr">{money(dist.alloc[i])}</td>
                        <td dir="ltr">{pct((dist.alloc[i] / viewed.amount) * 100)}</td>
                      </tr>
                    ))}
                    <tr className="font-black">
                      <td>Total</td>
                      <td dir="ltr">{money(viewed.amount)}</td>
                      <td>100%</td>
                    </tr>
                  </tbody>
                </table>
                <Bars labels={pivot.cities} values={dist.alloc.map((a) => (a / viewed.amount) * 100)} />
                <p className="mt-3 text-xs text-slate-400">
                  {dist.usedFallback ? 'There are no sales in the scope of this discount, so it was spread equally over the cities.' : 'The discount is spread over the cities by the sales of its scope in each city, from the uploaded sales file.'}
                </p>
              </section>
            </>
          )
        ))}

      {tab === 'share' && (
        <>
          <section className={card}>
            <h2 className="mb-1 text-base font-black text-slate-900">1. Upload the sales file</h2>
            <p className="mb-3 text-xs text-slate-400">Pivot Analytic Items from Odoo. Choose an item or a group and see its share of the total and how it is spread over the cities compared with the other items.</p>
            <UploadZone accept=".xlsx,.xls" title="Drop the Excel file here or click to choose" fileName={shareFile} onFile={loadShare} />
          </section>
          {sharePivot && (
            <section className={card}>
              <h2 className="mb-1 text-base font-black text-slate-900">2. Choose the items to isolate (optional)</h2>
              <p className="mb-2 text-xs text-slate-400">With nothing chosen you get the spread of the total sales over the cities.</p>
              <ItemPicker pivot={sharePivot} selected={shareChosen} onChange={setShareChosen} />
              <button type="button" onClick={() => setShareRun([...shareChosen])} className="mt-4 rounded-xl bg-[#182E56] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a0f1d]">
                {shareChosen.size ? 'Analyze the share' : 'Analyze the total sales'}
              </button>
            </section>
          )}
          {sharePivot && shareRun && shareRun.length === 0 && (
            <section className={card}>
              <h2 className="mb-3 text-base font-black text-slate-900">Result — total sales over the cities</h2>
              {(() => {
                const total = sum(sharePivot.grandTotals);
                return (
                  <>
                    <KpiRow items={[{ label: 'Total sales (all cities)', value: money(total) }]} />
                    <table className="mt-4 w-full text-center">
                      <thead>
                        <tr>
                          <th>City</th>
                          <th>Sales</th>
                          <th>% of the total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sharePivot.cities.map((c, i) => (
                          <tr key={c + i}>
                            <td>{c}</td>
                            <td dir="ltr">{money(sharePivot.grandTotals[i])}</td>
                            <td dir="ltr">{pct((sharePivot.grandTotals[i] / total) * 100)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <Bars labels={sharePivot.cities} values={sharePivot.grandTotals.map((v) => (v / total) * 100)} />
                  </>
                );
              })()}
            </section>
          )}
          {sharePivot && share && shareRun && shareRun.length > 0 && (
            <>
              <section className={card}>
                <h2 className="mb-3 text-base font-black text-slate-900">Result — {share.label}</h2>
                <KpiRow items={[{ label: 'Total sales (all cities)', value: money(share.grandTotal) }, { label: 'Sales of the chosen items', value: money(share.targetTotal) }, { label: 'Their share of the total', value: pct(share.targetPct) }]} />
                <div className="mt-4 flex h-8 overflow-hidden rounded-full text-xs font-black text-white">
                  <span className="flex items-center justify-center bg-slate-400" style={{ width: `${share.restPct}%` }}>
                    {pct(share.restPct)}
                  </span>
                  <span className="flex items-center justify-center bg-[#C4A052]" style={{ width: `${share.targetPct}%` }}>
                    {pct(share.targetPct)}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  <span className="font-bold text-slate-500">■</span> other items &nbsp; <span className="font-bold text-[#C4A052]">■</span> {share.label}
                </p>
              </section>
              <section className={card}>
                <h2 className="mb-3 text-base font-black text-slate-900">First — the other items over the cities</h2>
                <table className="w-full text-center">
                  <thead>
                    <tr>
                      <th>City</th>
                      <th>Sales of the other items</th>
                      <th>% of the other items</th>
                      <th>% of the grand total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sharePivot.cities.map((c, i) => (
                      <tr key={c + i}>
                        <td>{c}</td>
                        <td dir="ltr">{money(share.restPerCity[i])}</td>
                        <td dir="ltr">{pct((share.restPerCity[i] / share.restTotal) * 100)}</td>
                        <td dir="ltr">{pct((share.restPerCity[i] / share.grandTotal) * 100)}</td>
                      </tr>
                    ))}
                    <tr className="font-black">
                      <td>Total</td>
                      <td dir="ltr">{money(share.restTotal)}</td>
                      <td>100%</td>
                      <td dir="ltr">{pct(share.restPct)}</td>
                    </tr>
                  </tbody>
                </table>
                <Bars labels={sharePivot.cities} values={share.restPerCity.map((v) => (v / share.restTotal) * 100)} tone="bg-slate-400" />
              </section>
              <section className={card}>
                <h2 className="mb-3 text-base font-black text-slate-900">Second — {share.label} over the cities</h2>
                <table className="w-full text-center">
                  <thead>
                    <tr>
                      <th>City</th>
                      <th>Sales of the items</th>
                      <th>% of the items&apos; total</th>
                      <th>% of the grand total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sharePivot.cities.map((c, i) => (
                      <tr key={c + i}>
                        <td>{c}</td>
                        <td dir="ltr">{money(share.targetPerCity[i])}</td>
                        <td dir="ltr">{share.targetTotal ? pct((share.targetPerCity[i] / share.targetTotal) * 100) : '0%'}</td>
                        <td dir="ltr">{pct((share.targetPerCity[i] / share.grandTotal) * 100)}</td>
                      </tr>
                    ))}
                    <tr className="font-black">
                      <td>Total</td>
                      <td dir="ltr">{money(share.targetTotal)}</td>
                      <td>100%</td>
                      <td dir="ltr">{pct(share.targetPct)}</td>
                    </tr>
                  </tbody>
                </table>
                <Bars labels={sharePivot.cities} values={share.targetPerCity.map((v) => (share.targetTotal ? (v / share.targetTotal) * 100 : 0))} />
                <p className="mt-3 text-xs text-slate-500">
                  The spread of the chosen items over the cities differs from the other items: the biggest difference is in <b>{share.biggestGap.city}</b>, where its share of &quot;{share.label}&quot; is much {share.biggestGap.higher ? 'higher' : 'lower'} than its share of the other items ({share.biggestGap.points.toFixed(1)} percentage points).
                </p>
              </section>
            </>
          )}
        </>
      )}
    </>
  );
}
