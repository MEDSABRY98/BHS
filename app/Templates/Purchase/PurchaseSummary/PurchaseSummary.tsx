'use client';

// Purchase Summary: pick a Purchase Details file (or an Odoo export) and read the totals, the months, the top suppliers
// and products, and the lines that need a look. The file is read in the browser and is not saved anywhere.

import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import UploadZone from '../../Shared/UploadZone';
import KpiRow from '../../Shared/KpiRow';
import { readFirstSheet } from '../../Shared/readSheet';
import { int, money } from '../../Shared/format';
import { parsePurchase, summarizePurchase, type PurchaseGroup, type PurchaseSummaryResult } from './purchaseSummaryLogic';

const label = (g: PurchaseGroup) => (g.name ? `${g.name} (${g.id})` : g.id);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
      <h2 className="mb-3 text-base font-black text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function ShareCell({ value, total }: { value: number; total: number }) {
  const p = total ? Math.max(0, Math.min(100, (value / total) * 100)) : 0;
  return (
    <td className="min-w-[110px]" style={{ background: `linear-gradient(to right, rgba(196,160,82,.25) ${p}%, transparent ${p}%)` }}>
      {p.toFixed(1)}%
    </td>
  );
}

export default function PurchaseSummary() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PurchaseSummaryResult | null>(null);
  const [copied, setCopied] = useState(false);

  const load = async (file: File) => {
    setError('');
    setResult(null);
    setCopied(false);
    setFileName(file.name);
    try {
      setResult(summarizePurchase(parsePurchase(await readFirstSheet(file))));
    } catch (e: any) {
      setError(e?.message || 'Could not read the file');
    }
  };

  const copy = async () => {
    if (!result) return;
    const text = [
      'Purchase Summary',
      `Period: ${result.from || '—'} to ${result.to || '—'}`,
      `Total value: ${money(result.total)}`,
      `Total quantity: ${int(result.qty)}`,
      `Invoices: ${result.invoices} | Lines: ${result.lines} | Suppliers: ${result.suppliers.length} | Products: ${result.products.length}`,
      '',
      'Top 5 suppliers:',
      ...result.suppliers.slice(0, 5).map((g, i) => `${i + 1}. ${g.name || g.id}: ${money(g.value)}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setError('Could not copy the summary');
    }
  };

  return (
    <>
      <UploadZone accept=".xlsx,.xls,.csv" title="Drop the Purchase Details file here or click to choose" fileName={fileName} onFile={load} />
      {error && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          {error}
        </p>
      )}

      {result && (
        <>
          <KpiRow
            items={[
              { label: 'Total value (price × qty)', value: money(result.total) },
              { label: 'Total quantity', value: int(result.qty) },
              { label: 'Invoices', value: int(result.invoices) },
              { label: 'Lines', value: int(result.lines) },
              { label: 'Suppliers', value: int(result.suppliers.length) },
              { label: 'Products', value: int(result.products.length) },
            ]}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-bold text-slate-500">
              Period: <bdi>{result.from || '—'}</bdi> to <bdi>{result.to || '—'}</bdi>
            </p>
            <button
              type="button"
              onClick={copy}
              className="flex items-center gap-2 rounded-xl bg-[#182E56] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#0a0f1d]"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy summary'}
            </button>
          </div>

          <Section title="Items to review">
            {result.warnings.length === 0 ? (
              <p className="text-sm text-slate-500">No issues found by the checks (zero price, missing data, negatives, invoice month).</p>
            ) : (
              <ul className="space-y-2 text-sm text-amber-800">
                {result.warnings.map((w) => (
                  <li key={w.title}>
                    <b>
                      {w.title} ({w.count}):
                    </b>{' '}
                    {w.items.map((r, i) => (
                      <span key={i}>
                        {i > 0 && ', '}Row {r.row}
                        {r.inv && (
                          <>
                            {' '}
                            <bdi>{r.inv}</bdi>
                          </>
                        )}
                      </span>
                    ))}
                    {w.count > w.items.length && ' …'}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="By month">
            <div className="overflow-x-auto">
              <table className="w-full text-center">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Invoices</th>
                    <th>Lines</th>
                    <th>Value</th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {result.months.map((g) => (
                    <tr key={g.id}>
                      <td dir="ltr">{g.id}</td>
                      <td>{g.invoices}</td>
                      <td>{g.lines}</td>
                      <td>{money(g.value)}</td>
                      <ShareCell value={g.value} total={result.total} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="Top 10 suppliers by value">
            <div className="overflow-x-auto">
              <table className="w-full text-center">
                <thead>
                  <tr>
                    <th>Supplier</th>
                    <th>Invoices</th>
                    <th>Value</th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {result.suppliers.slice(0, 10).map((g) => (
                    <tr key={g.id}>
                      <td>{label(g)}</td>
                      <td>{g.invoices}</td>
                      <td>{money(g.value)}</td>
                      <ShareCell value={g.value} total={result.total} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="Top 10 products by value">
            <div className="overflow-x-auto">
              <table className="w-full text-center">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Quantity</th>
                    <th>Value</th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {result.products.slice(0, 10).map((g) => (
                    <tr key={g.id}>
                      <td>{label(g)}</td>
                      <td>{int(g.qty)}</td>
                      <td>{money(g.value)}</td>
                      <ShareCell value={g.value} total={result.total} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}
    </>
  );
}
