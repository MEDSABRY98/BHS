'use client';

// Supplier Reconciliation PDF (portrait). Header, supplier + period and the three totals.
// Then the three tables one after the other: invoices only we have · invoices only the supplier has · invoices with a difference.

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';
import { saveTrackedPdf } from '@/app/AdminControl/Code/Audit/TrackedDownload';
import { COMPANY_NAME, formatAmount } from '../Shared/FormsUtils';
import { ONE_HEAD, PAIR_HEAD, oneRow, pairRow } from './SupplierReconcileExcel';
import type { ReconcileResult } from './SupplierReconcileEngine';

type RGB = [number, number, number];
const C = {
  navy: [24, 46, 86] as RGB,
  accent: [196, 160, 82] as RGB,
  soft: [245, 247, 251] as RGB,
  border: [222, 227, 236] as RGB,
  ink: [17, 24, 39] as RGB,
  grey: [110, 117, 130] as RGB,
  white: [255, 255, 255] as RGB,
  red: [185, 28, 28] as RGB,
  green: [4, 120, 87] as RGB,
};
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const hasArabic = (s: string) => ARABIC.test(s || '');
const fmt = (v: unknown) => (typeof v === 'number' ? formatAmount(v) : String(v ?? ''));

export async function generateReconcilePdf(r: ReconcileResult, supplier: string, files: { supplier: string; mine: string }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc);
  if (hasArabic(supplier)) {
    try {
      await addArabicFont(doc);
    } catch {
      // continue without the Arabic font
    }
  }
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;
  const table = (options: any) => (typeof (doc as any).autoTable === 'function' ? (doc as any).autoTable(options) : autoTable(doc, options));

  const W = 210;
  const H = 297;
  const M = 14;
  const CW = W - M * 2;
  doc.setProperties({ title: `Supplier Reconciliation${supplier ? ' — ' + supplier : ''}`, author: COMPANY_NAME });

  const hairline = () => {
    doc.setFillColor(...C.navy);
    doc.rect(0, 0, W, 5, 'F');
    doc.setFillColor(...C.accent);
    doc.rect(0, 5, W, 0.6, 'F');
  };

  // page 1 header
  hairline();
  doc.setFillColor(...C.navy);
  doc.roundedRect(M, 13, 15, 15, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...C.accent);
  doc.text('AM', M + 7.5, 22.3, { align: 'center' });
  doc.setTextColor(...C.navy);
  doc.setFontSize(12.5);
  doc.text(COMPANY_NAME, M + 19, 19, { charSpace: 0.3 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...C.grey);
  doc.text('Forms  ·  Supplier Reconciliation', M + 19, 24.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...C.navy);
  const t1 = 'SUPPLIER STATEMENT';
  const t2 = 'RECONCILIATION';
  doc.text(t1, W - M - (doc.getTextWidth(t1) + (t1.length - 1)), 18.5, { charSpace: 1 });
  doc.text(t2, W - M - (doc.getTextWidth(t2) + (t2.length - 1)), 25, { charSpace: 1 });

  // supplier + period strip
  let y = 36;
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.setFillColor(...C.soft);
  doc.roundedRect(M, y, CW, 15, 2.5, 2.5, 'FD');
  const cell = (label: string, value: string, x: number, arabic = false) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...C.grey);
    doc.text(label, x, y + 6, { charSpace: 0.55 });
    doc.setFont(arabic ? 'Amiri' : 'helvetica', arabic ? 'normal' : 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...C.ink);
    doc.text(value, x, y + 12);
  };
  cell('SUPPLIER', (supplier || '-').slice(0, 42), M + 6, hasArabic(supplier));
  cell('PERIOD', r.period, M + 124);
  y += 15 + 6;

  // three totals
  const cw = (CW - 8) / 3;
  const cards: [string, number, RGB][] = [
    ['SUPPLIER NET', r.totals.supplier, C.navy],
    ['OUR NET', r.totals.mine, C.navy],
    ['DIFFERENCE', r.totals.difference, Math.abs(r.totals.difference) < 0.01 ? C.green : C.red],
  ];
  cards.forEach(([label, v, col], i) => {
    const x = M + i * (cw + 4);
    doc.setFillColor(...C.white);
    doc.setDrawColor(...C.border);
    doc.roundedRect(x, y, cw, 18, 2.5, 2.5, 'FD');
    doc.setFillColor(...C.accent);
    doc.rect(x, y + 3, 1, 12, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...C.grey);
    doc.text(label, x + 5, y + 6.5, { charSpace: 0.55 });
    doc.setFontSize(13);
    doc.setTextColor(...col);
    doc.text(formatAmount(v), x + 5, y + 14);
  });
  y += 18 + 8;

  const base = {
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 8.5, halign: 'center', valign: 'middle', cellPadding: 2.4, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 7.6, lineWidth: 0 },
  };
  const zebra = (data: any) => {
    if (data.section === 'body') data.cell.styles.fillColor = data.row.index % 2 === 1 ? C.soft : C.white;
  };

  // the three tables one after the other (a new page only when the page is full)
  const sections: [string, string[], (string | number)[][]][] = [
    ['Invoices in our statement, not in the supplier’s', ONE_HEAD, r.onlyO.map(oneRow)],
    ['Invoices in the supplier statement, not in ours', ONE_HEAD, r.onlyS.map(oneRow)],
    ['Invoices with a difference', PAIR_HEAD, r.diffs.map(pairRow)],
  ];
  for (const [title, head, rows] of sections) {
    if (y > H - 50) {
      doc.addPage();
      hairline();
      y = 20;
    }
    doc.setFillColor(...C.accent);
    doc.rect(M, y - 3.8, 1.6, 5.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...C.navy);
    doc.text(`${title} (${rows.length})`, M + 4.5, y);
    y += 4;
    if (!rows.length) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...C.grey);
      doc.text('None', M + 4.5, y + 4);
      y += 14;
      continue;
    }
    const narrow = head.length === 3;
    table({
      ...base,
      startY: y,
      margin: { left: M, right: M, top: 20, bottom: 16 },
      head: [head.map((h) => h.toUpperCase())],
      body: rows.map((row) => row.map(fmt)),
      styles: { ...base.styles, fontSize: narrow ? 8.5 : 7.4, cellPadding: narrow ? 2.4 : 1.9 },
      columnStyles: narrow ? { 0: { cellWidth: 30 }, 1: { cellWidth: 100 } } : { 1: { cellWidth: 30 }, 4: { cellWidth: 34 } },
      didParseCell: zebra,
      didDrawPage: (d: any) => {
        if (d.pageNumber > 1) hairline();
      },
    });
    y = ((doc as any).lastAutoTable?.finalY ?? y) + 11;
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.grey);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 7, { align: 'right' });
  }
  const fileName = `Supplier_Reconciliation${supplier ? '_' + supplier.replace(/[^\p{L}\p{N}]+/gu, '_') : ''}.pdf`;
  saveTrackedPdf(doc, fileName);
  return fileName;
}
