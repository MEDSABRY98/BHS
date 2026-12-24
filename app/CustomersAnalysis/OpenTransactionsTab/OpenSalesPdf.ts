'use client';

// PDF of the partially paid sales invoices (part of them was settled, the rest is still open):
// one page (or more, if long) per sales representative, a table of customer, date, invoice number, original value and what is still open.

import { addArabicFont } from '@/app/Components/Pdf/shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { buildOpenInvoiceRows } from '@/app/CustomersAnalysis/Utils/OpenInvoiceRows';
import type { InvoiceRow } from '@/types';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';

type RGB = [number, number, number];
const C = {
  ink: [15, 23, 42] as RGB,
  text: [51, 65, 85] as RGB,
  gray: [100, 116, 139] as RGB,
  line: [226, 232, 240] as RGB,
  head: [241, 245, 249] as RGB,
  white: [255, 255, 255] as RGB,
  gold: [184, 134, 11] as RGB,
};

const NO_REP = 'No Sales Rep';
const money = (n: number) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const fmtDate = (s: string) => {
  const d = new Date(s);
  if (isNaN(d.getTime())) return s || '-';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};
const isArabic = (s: string) => /[^\u0000-ÿ]/.test(s);
const isSalesInvoice = (num: string) => {
  const n = String(num || '').trim().toUpperCase();
  return n.startsWith('SAL') || n.startsWith('INV');
};
const todayIso = () => new Date().toISOString().slice(0, 10);

export interface OpenSalesRep {
  rep: string;
  customers: number;
  rows: { customer: string; date: string; ts: number; number: string; original: number; remaining: number }[];
  original: number;
  remaining: number;
}

/**
 * Partially paid sales invoices (SAL / INV, never returns): matched against payments but still with a balance left.
 * Grouped by the customer's sales representative; inside, by customer name, then invoice date.
 */
export function collectOpenSales(data: InvoiceRow[], upTo?: string): OpenSalesRep[] {
  // only invoices dated on or before the chosen day (yyyy-mm-dd)
  const limit = upTo ? new Date(`${upTo}T23:59:59.999`).getTime() : Infinity;
  const byCustomer = new Map<string, InvoiceRow[]>();
  const repOf = new Map<string, string>();
  for (const r of data) {
    const name = String(r.customerName || '').trim();
    if (!name) continue;
    if (!repOf.get(name) && r.salesRep && String(r.salesRep).trim()) repOf.set(name, String(r.salesRep).trim());
    if (!isSalesInvoice(r.number as string)) continue;
    (byCustomer.get(name) || byCustomer.set(name, []).get(name)!).push(r);
  }

  const byRep = new Map<string, OpenSalesRep>();
  byCustomer.forEach((invoices, customer) => {
    const open = buildOpenInvoiceRows(invoices, [customer]).filter((r) => {
      if (!r.matching || !(r.openAmount > 0.01) || !(r.debit - r.openAmount > 0.01)) return false;
      const t = new Date(r.date).getTime();
      return isNaN(t) ? !upTo : t <= limit;
    });
    if (open.length === 0) return;
    const rep = repOf.get(customer) || NO_REP;
    let g = byRep.get(rep);
    if (!g) {
      g = { rep, customers: 0, rows: [], original: 0, remaining: 0 };
      byRep.set(rep, g);
    }
    g.customers += 1;
    for (const r of open) {
      const ts = new Date(r.date).getTime();
      g.rows.push({ customer, date: r.date, ts: isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts, number: String(r.number || ''), original: r.debit, remaining: r.openAmount });
    }
  });

  return Array.from(byRep.values())
    .map((g) => {
      g.rows.sort((a, b) => a.customer.localeCompare(b.customer) || a.ts - b.ts || a.number.localeCompare(b.number, undefined, { numeric: true }));
      g.original = round2(g.rows.reduce((t, r) => t + r.original, 0));
      g.remaining = round2(g.rows.reduce((t, r) => t + r.remaining, 0));
      return g;
    })
    .sort((a, b) => (a.rep === NO_REP ? 1 : b.rep === NO_REP ? -1 : a.rep.localeCompare(b.rep)));
}

export async function exportOpenSalesPdf(reps: OpenSalesRep[], upTo?: string) {
  const jsPDF = (await import('jspdf')).default;
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;
  const run = (doc: any, opts: any) => (typeof doc.autoTable === 'function' ? doc.autoTable(opts) : autoTable(doc, opts));

  const doc = new jsPDF('p', 'mm', 'a4');
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  doc.setProperties({ title: 'Partially Paid Sales Invoices' });
  await addArabicFont(doc);

  const margin = 12;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - margin * 2;
  const font = (text: string, style: 'bold' | 'normal') => {
    if (isArabic(text)) doc.setFont('Amiri', 'normal');
    else doc.setFont('helvetica', style);
  };

  const pageStart: number[] = [];

  reps.forEach((g, idx) => {
    if (idx > 0) doc.addPage();
    pageStart.push(doc.getNumberOfPages());

    let y = 16;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...C.gray);
    doc.text('ALMARAI ALARABIA TRADING', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(upTo ? `Invoices up to ${fmtDate(upTo)}` : `As of ${fmtDate(todayIso())}`, margin + contentW, y, { align: 'right' });
    y += 9;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(...C.ink);
    doc.text('Partially Paid Sales Invoices', margin, y);
    y += 4;
    doc.setDrawColor(...C.ink);
    doc.setLineWidth(0.6);
    doc.line(margin, y, margin + contentW, y);
    y += 8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...C.gray);
    doc.text('Sales Representative', margin, y);
    doc.text(`${g.customers} customer${g.customers === 1 ? '' : 's'}  |  ${g.rows.length} invoice${g.rows.length === 1 ? '' : 's'}`, margin + contentW, y, { align: 'right' });
    y += 5.5;
    font(g.rep, 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...C.ink);
    doc.text(doc.splitTextToSize(g.rep, contentW - 60) as string[], margin, y);
    y += 9;

    run(doc, {
      startY: y,
      margin: { left: margin, right: margin, top: 18, bottom: 16 },
      head: [['Customer', 'Date', 'Invoice No.', 'Original Value', 'Remaining']],
      body: g.rows.map((r) => [r.customer, fmtDate(r.date), r.number || '-', money(r.original), money(r.remaining)]),
      foot: [['Total', '', '', money(g.original), money(g.remaining)]],
      showFoot: 'lastPage',
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        textColor: C.text,
        valign: 'middle',
        halign: 'center',
        cellPadding: { top: 2.4, bottom: 2.4, left: 2, right: 2 },
        lineColor: C.line,
        lineWidth: { top: 0, bottom: 0.2, left: 0, right: 0 },
        overflow: 'linebreak',
      },
      headStyles: { fillColor: C.head, textColor: C.gray, fontStyle: 'bold', fontSize: 7.5, halign: 'center', lineWidth: { top: 0, bottom: 0.2, left: 0, right: 0 } },
      footStyles: { fillColor: C.white, textColor: C.ink, fontStyle: 'bold', fontSize: 9, halign: 'center', lineColor: C.ink, lineWidth: { top: 0.5, bottom: 0, left: 0, right: 0 } },
      columnStyles: {
        0: { cellWidth: 'auto', textColor: C.ink, fontStyle: 'bold' },
        1: { cellWidth: 22 },
        2: { cellWidth: 36, fontSize: 8 },
        3: { cellWidth: 28 },
        4: { cellWidth: 28, fontStyle: 'bold', textColor: C.gold },
      },
      didParseCell: (d: any) => {
        // Arabic customer names need the Arabic font
        if (d.section === 'body' && d.column.index === 0 && isArabic(String(d.cell.raw || ''))) {
          d.cell.styles.font = 'Amiri';
          d.cell.styles.fontStyle = 'normal';
        }
      },
      // a long list continues on the next page: repeat the name there
      didDrawPage: (d: any) => {
        if (d.pageNumber === pageStart[idx]) return;
        font(g.rep, 'bold');
        doc.setFontSize(9);
        doc.setTextColor(...C.gray);
        doc.text(`${g.rep} (continued)`, margin, 12);
      },
    });
  });

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...C.gray);
    doc.text('Partially Paid Sales Invoices', margin, pageH - 8);
    doc.text(`Page ${i} of ${total}`, pageW - margin, pageH - 8, { align: 'right' });
  }

  saveTrackedPdf(doc, `Partially_Paid_Sales_Invoices_by_Sales_Rep_${upTo || todayIso()}.pdf`);
}
