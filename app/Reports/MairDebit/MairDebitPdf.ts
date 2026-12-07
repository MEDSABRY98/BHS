'use client';

// Mair Group debit PDF (landscape): 1) customers with an open balance, 2) aging pages (invoice age or payment term), 3) analysis (+ the meat invoices).
// Same visual identity as Suppliers Payables (gold / black, Amiri for Arabic names).

import { addArabicFont } from '@/app/Components/Pdf/shared';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';
import { saveTrackedPdf } from '@/app/AdminControl/Code/Audit/TrackedDownload';
import { BASIS_LABEL, GROUP_NAME, VARIANTS, type MairReport } from './MairDebitData';

type RGB = [number, number, number];
const C = {
  gold: [184, 134, 11] as RGB,
  goldLight: [244, 233, 216] as RGB,
  black: [26, 26, 26] as RGB,
  gray: [107, 107, 107] as RGB,
  light: [245, 245, 245] as RGB,
  white: [255, 255, 255] as RGB,
  border: [217, 217, 217] as RGB,
  red: [185, 28, 28] as RGB,
};
const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number, d: number) => (Math.abs(d) > 0.01 ? `${((n / d) * 100).toFixed(1)}%` : '—');
const shortDate = (iso: string) => {
  const [y, m, d] = (iso || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso || '—';
};

export async function generateMairDebitPdf(r: MairReport) {
  const jsPDF = (await import('jspdf')).default;
  const at: any = await import('jspdf-autotable');
  const autoTable = at.default || at;
  const table = (doc: any, options: any) => (typeof doc.autoTable === 'function' ? doc.autoTable(options) : autoTable(doc, options));

  const v = VARIANTS[r.variant];
  const doc: any = new jsPDF('l', 'mm', 'a4');
  doc.setProperties({ title: v.title });
  await addArabicFont(doc);
  enableArabicBidi(doc);
  const margin = 10;
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const cw = W - margin * 2;
  const base = { font: 'helvetica', fontSize: 8.5, valign: 'middle', halign: 'center', cellPadding: 2.4, lineColor: C.border, lineWidth: { top: 0.3, bottom: 0.3, left: 0, right: 0 } };
  const zebra = (d: any) => {
    if (d.section === 'body') d.cell.styles.fillColor = d.row.index % 2 === 1 ? C.light : C.white;
  };
  const lastY = () => doc.lastAutoTable?.finalY ?? 0;

  /** page header: gold rule, title, report line */
  const header = (title: string, sub: string) => {
    let y = 12;
    doc.setDrawColor(...C.gold);
    doc.setLineWidth(0.7);
    doc.line(margin, y, margin + cw, y);
    y += 9;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(...C.black);
    doc.text(title, margin, y);
    doc.setFontSize(10);
    doc.setTextColor(...C.gold);
    doc.text('ALMARAI ALARABIA TRADING', W - margin, y, { align: 'right' });
    y += 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...C.gray);
    doc.text(sub, margin, y);
    return y + 4;
  };

  const kpis = (y: number, items: [string, string][]) => {
    doc.setFillColor(...C.goldLight);
    doc.rect(margin, y, cw, 17, 'F');
    const step = cw / items.length;
    items.forEach(([label, value], i) => {
      const x = margin + 5 + i * step;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...C.gray);
      doc.text(label, x, y + 6);
      doc.setFontSize(10.5);
      doc.setTextColor(...C.black);
      doc.text(value, x, y + 13);
    });
    return y + 22;
  };

  const sub = `${GROUP_NAME} · ${v.scope} · Aging as of ${shortDate(r.asOf)} by ${BASIS_LABEL[r.basis].toLowerCase()}`;
  const overduePct = pct(r.overdue, r.total);

  // ── 1. customers with an open balance ───────────────────────
  let y = header(`${GROUP_NAME.toUpperCase()} · DEBIT STATEMENT · ${v.short}`, sub);
  y = kpis(y, [
    ['CUSTOMERS WITH OPEN BALANCE', String(r.customers.length)],
    ['OPEN ITEMS', String(r.items)],
    ['TOTAL OPEN (AED)', fmt(r.total)],
    ['OVERDUE (AED)', `${fmt(r.overdue)}  (${overduePct})`],
    [r.variant === 'al-ain' ? 'MEAT INVOICES INCLUDED (AED)' : 'MEAT INVOICES EXCLUDED (AED)', fmt(r.meatTotal)],
  ]);
  const body = r.customers.map((c, i) => [String(i + 1), c.name, c.city || '—', c.term > 0 ? `${c.term} days` : '—', String(c.items), fmt(c.balance), fmt(c.overdue), pct(c.balance, r.total)]);
  table(doc, {
    startY: y,
    margin: { left: margin, right: margin, top: 14, bottom: 16 },
    head: [['#', 'CUSTOMER', 'CITY', 'PAYMENT TERM', 'OPEN ITEMS', 'OPEN BALANCE (AED)', 'OVERDUE (AED)', '% OF TOTAL']],
    body: body.length ? body : [['', 'No open balance', '', '', '', '', '', '']],
    foot: [['', 'TOTAL', '', '', String(r.items), fmt(r.total), fmt(r.overdue), '100%']],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: base,
    headStyles: { fillColor: C.black, textColor: C.white, fontStyle: 'bold', lineWidth: 0 },
    footStyles: { fillColor: C.black, textColor: C.gold, fontStyle: 'bold', fontSize: 9.5, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 10 }, 1: { font: 'Amiri', halign: 'left' }, 5: { fontStyle: 'bold' } },
    didParseCell: (d: any) => {
      zebra(d);
      if (d.section === 'body' && d.column.index === 6 && Number(String(d.cell.raw).replace(/,/g, '')) > 0.01) d.cell.styles.textColor = C.red;
    },
  });

  // ── 2. aging ────────────────────────────────────────────────
  doc.addPage();
  y = header(`DEBT AGING · ${v.short}`, sub);
  const bl = r.bucketLabels;
  const unit = r.basis === 'invoice' ? 'days' : 'days past due';
  const agingBody = r.customers.map((c, i) => [String(i + 1), c.name, ...c.buckets.map((b) => (Math.abs(b) > 0.01 ? fmt(b) : '—')), fmt(c.balance)]);
  const nb = bl.length;
  table(doc, {
    startY: y,
    margin: { left: margin, right: margin, top: 14, bottom: 16 },
    head: [['#', 'CUSTOMER', ...bl.map((b) => (b === 'Not due' ? 'NOT DUE' : `${b.toUpperCase()} ${/\d/.test(b) ? 'D' : ''}`.trim())), 'TOTAL (AED)']],
    body: agingBody.length ? agingBody : [['', 'No open balance', ...bl.map(() => ''), '']],
    foot: [['', 'TOTAL', ...r.bucketTotals.map(fmt), fmt(r.total)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { ...base, fontSize: 8 },
    headStyles: { fillColor: C.black, textColor: C.white, fontStyle: 'bold', lineWidth: 0 },
    footStyles: { fillColor: C.black, textColor: C.gold, fontStyle: 'bold', fontSize: 9, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 10 }, 1: { font: 'Amiri', halign: 'left' }, [nb + 2]: { fontStyle: 'bold' } },
    didParseCell: (d: any) => {
      zebra(d);
      // the oldest buckets in red
      if (d.section === 'body' && d.column.index >= nb + 2 - 2 && d.column.index < nb + 2 && d.cell.raw !== '—') d.cell.styles.textColor = C.red;
    },
  });

  // distribution bars
  let by = lastY() + 10;
  if (by > H - 60) {
    doc.addPage();
    by = header(`DEBT AGING · ${v.short}`, sub);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...C.black);
  doc.text(`Distribution by ${BASIS_LABEL[r.basis].toLowerCase().replace(/ \(.*\)/, '')} (${unit})`, margin, by);
  by += 4;
  const maxAbs = Math.max(...r.bucketTotals.map((t) => Math.abs(t)), 1);
  const barMax = cw - 70;
  r.bucketTotals.forEach((t, i) => {
    const yy = by + i * 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...C.gray);
    doc.text(bl[i], margin, yy + 4.6);
    const w = (Math.abs(t) / maxAbs) * barMax;
    doc.setFillColor(...(i >= nb - 2 ? C.red : C.gold));
    doc.rect(margin + 22, yy, Math.max(w, 0.6), 5.6, 'F');
    doc.setTextColor(...C.black);
    doc.text(`${fmt(t)}  (${pct(t, r.total)})`, margin + 24 + w, yy + 4.6);
  });

  // ── 3. analysis ─────────────────────────────────────────────
  doc.addPage();
  y = header(`ANALYSIS · ${v.short}`, sub);
  const top = r.customers.slice(0, 10);
  const top5 = r.customers.slice(0, 5).reduce((s, c) => s + c.balance, 0);
  const oldest = r.bucketTotals[nb - 1];
  y = kpis(y, [
    ['AVERAGE AGE OF INVOICES', `${r.avgAgeDays} days`],
    ['OVERDUE SHARE', overduePct],
    ['TOP 5 CUSTOMERS SHARE', pct(top5, r.total)],
    [`OVER 120 ${r.basis === 'term' ? 'DAYS PAST DUE' : 'DAYS'} (AED)`, `${fmt(oldest)}  (${pct(oldest, r.total)})`],
    ['AVERAGE BALANCE PER CUSTOMER', fmt(r.customers.length ? r.total / r.customers.length : 0)],
  ]);
  let cum = 0;
  table(doc, {
    startY: y,
    margin: { left: margin, right: margin, top: 14, bottom: 16 },
    head: [['#', 'TOP CUSTOMERS', 'OPEN BALANCE (AED)', '% OF TOTAL', 'CUMULATIVE %', 'OVERDUE (AED)', 'MEAT (AED)']],
    body: top.length
      ? top.map((c, i) => {
          cum += c.balance;
          return [String(i + 1), c.name, fmt(c.balance), pct(c.balance, r.total), pct(cum, r.total), fmt(c.overdue), Math.abs(c.meat) > 0.01 ? fmt(c.meat) : '—'];
        })
      : [['', 'No open balance', '', '', '', '', '']],
    theme: 'plain',
    styles: base,
    headStyles: { fillColor: C.black, textColor: C.white, fontStyle: 'bold', lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 10 }, 1: { font: 'Amiri', halign: 'left' }, 2: { fontStyle: 'bold' } },
    didParseCell: zebra,
  });

  // meat invoices
  y = lastY() + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...C.black);
  const meatTitle =
    r.variant === 'al-ain'
      ? `Meat invoices included in this report (${r.meatLines.length}) — dated from 01/09/2026, not in the Sales module`
      : `Meat invoices left out of this report (${r.meatLines.length}) — they are in the Al Ain report`;
  doc.text(meatTitle, margin, y);
  table(doc, {
    startY: y + 3,
    margin: { left: margin, right: margin, top: 14, bottom: 16 },
    head: [['INVOICE', 'DATE', 'CUSTOMER', 'OPEN AMOUNT (AED)']],
    body: r.meatLines.length ? r.meatLines.map((l) => [l.number, shortDate(l.date), l.customerName, fmt(l.open)]) : [['No meat invoices', '', '', '']],
    foot: [['TOTAL', '', '', fmt(r.meatTotal)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: base,
    headStyles: { fillColor: C.black, textColor: C.white, fontStyle: 'bold', lineWidth: 0 },
    footStyles: { fillColor: C.black, textColor: C.gold, fontStyle: 'bold', lineWidth: 0 },
    columnStyles: { 2: { font: 'Amiri', halign: 'left' }, 3: { fontStyle: 'bold' } },
    didParseCell: zebra,
  });

  // footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.gray);
    doc.text(`Page ${i} of ${pages}`, W - margin, H - 8, { align: 'right' });
    doc.text(`${v.title} · printed ${shortDate(new Date().toISOString().slice(0, 10))}`, margin, H - 8);
  }

  saveTrackedPdf(doc, `Mair_Group_Debit_${v.short.replace(' ', '_')}_${r.asOf}.pdf`);
}
