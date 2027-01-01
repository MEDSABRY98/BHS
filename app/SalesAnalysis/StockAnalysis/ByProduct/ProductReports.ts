// Stock Report → Products: Excel / PDF of the product list, and of one product's customers with their prices.
import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';
import { addArabicFont } from '@/app/Components/Pdf/Shared';
import { enableArabicBidi } from '@/app/Components/Pdf/Bidi';
import { drawPdfHeader } from '@/app/Components/Pdf/PdfHeader';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';

const today = () => new Date().toISOString().split('T')[0];
const safe = (s: string) => String(s || '').replace(/[^a-zA-Z0-9\u0600-\u06FF]+/g, '_');
const fix = (n: number) => Number((Number(n) || 0).toFixed(2));

/** one product: its cost, price range and the customers (most price, last price, profit) */
export function productFigures(p: any) {
  const customers: any[] = p.customers || [];
  const cost = customers.reduce((m, c) => Math.max(m, Number(c.cost) || 0), 0);
  const min = Number.isFinite(p.priceRange?.min) ? p.priceRange.min : 0;
  const max = Number.isFinite(p.priceRange?.max) ? p.priceRange.max : 0;
  const rows = customers
    .map((c) => {
      const price = Number(c.mostPrice) || 0;
      const rowCost = Number(c.cost) || 0;
      const diff = price - rowCost;
      return { name: String(c.customerName || '-'), price, last: Number(c.lastPrice) || 0, cost: rowCost, diff, pct: price > 0 ? (diff / price) * 100 : 0 };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { cost, min, max, rows };
}

/** one table line per product: most sold price, latest price, and profit of the most sold price over cost */
export function productSummary(p: any) {
  const customers: any[] = p.customers || [];
  const counts = new Map<number, number>();
  let most = 0;
  let best = 0;
  for (const c of customers) {
    for (const n of c.pricesDistribution || []) {
      const v = fix(n);
      const times = (counts.get(v) || 0) + 1;
      counts.set(v, times);
      if (times > best) { best = times; most = v; }
    }
  }
  // customers come newest sale first, so the first one with a price holds the latest price
  const last = Number(customers.find((c) => Number(c.lastPrice) > 0)?.lastPrice) || 0;
  const cost = productFigures(p).cost;
  const diff = most - cost;
  return { count: customers.length, most, last, cost, diff, pct: most > 0 ? (diff / most) * 100 : 0 };
}

export async function exportProductListExcel(products: any[], showCosts: boolean) {
  const rows = products.map((p) => {
    const r = productSummary(p);
    return {
      Barcode: p.barcode || '-',
      Product: p.product || '-',
      Customers: r.count,
      'Most Price': fix(r.most),
      'Last Price': fix(r.last),
      ...(showCosts ? { Cost: fix(r.cost), Diff: fix(r.diff), '%': `${r.pct.toFixed(1)}%` } : {}),
    };
  });
  await exportStyledExcel(rows, `Stock_Report_Products_${today()}`, {
    sheetName: 'Products',
    numericColumns: ['Most Price', 'Last Price', ...(showCosts ? ['Cost', 'Diff'] : [])],
    highlightNegativeInColumns: showCosts ? ['Diff'] : [],
  });
}

export async function exportProductExcel(p: any, showCosts: boolean) {
  const rows = productFigures(p).rows.map((r, i) => ({
    '#': i + 1,
    Customer: r.name,
    'Most Price': fix(r.price),
    'Last Price': fix(r.last),
    ...(showCosts ? { Cost: fix(r.cost), Diff: fix(r.diff), 'Diff %': `${r.pct.toFixed(1)}%` } : {}),
  }));
  await exportStyledExcel(rows, `Product_${safe(p.product)}_${today()}`, {
    sheetName: 'Customers',
    numericColumns: ['Most Price', 'Last Price', ...(showCosts ? ['Cost', 'Diff'] : [])],
    highlightNegativeInColumns: showCosts ? ['Diff'] : [],
  });
}

export async function exportProductPdf(p: any, showCosts: boolean) {
  const jsPDF = (await import('jspdf')).default;
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const doc: any = new jsPDF('p', 'mm', 'a4');
  enableArabicBidi(doc);
  await addArabicFont(doc);

  const pageWidth = doc.internal.pageSize.getWidth();
  let y = drawPdfHeader(doc, 'Product Price Report') + 8;
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  const title = doc.splitTextToSize(String(p.product || '-'), pageWidth - 30) as string[];
  doc.text(title, pageWidth / 2, y, { align: 'center' });
  y += title.length * 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Barcode: ${p.barcode || '-'}   ·   Date: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`, pageWidth / 2, y, { align: 'center' });
  y += 4;

  const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  autoTable(doc, {
    startY: y,
    margin: { left: 10, right: 10 },
    head: [['#', 'Customer', 'Most Price', 'Last Price', ...(showCosts ? ['Cost', 'Diff', '%'] : [])]],
    body: productFigures(p).rows.map((r, i) => [String(i + 1), r.name, num(r.price), num(r.last), ...(showCosts ? [num(r.cost), num(r.diff), `${r.pct.toFixed(1)}%`] : [])]),
    theme: 'grid',
    headStyles: { fillColor: [0, 155, 77], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9, halign: 'center' },
    styles: { font: 'Amiri', fontSize: 8.5, cellPadding: 2, halign: 'center', valign: 'middle' },
    alternateRowStyles: { fillColor: [245, 245, 245] },
    columnStyles: { 0: { cellWidth: 10 } },
  });
  saveTrackedPdf(doc, `Product_${safe(p.product)}.pdf`);
}
