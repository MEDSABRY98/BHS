'use client';

// Price Changes PDF: the table of the tab you are on (All / Increased / Decreased, search applied), grouped by category.
// All = increase and decrease columns, Increased = increase columns only, Decreased = decrease columns only.

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { COMPANY_NAME } from '../../Forms/Shared/FormsUtils';
import { FormatPurchasePrice } from '../Utils/PriceFormat';

export interface PriceChangePdfRow {
  category: string; // already "Uncategorized" when empty
  barcode: string;
  productName: string;
  previousPrice: number;
  previousDate: string;
  previousSupplier: string;
  latestPrice: number;
  latestDate: string;
  latestSupplier: string;
  variance: number;
  pct: number;
}

type RGB = [number, number, number];
const C = {
  navy: [24, 46, 86] as RGB,
  accent: [196, 160, 82] as RGB,
  soft: [247, 248, 252] as RGB,
  border: [229, 233, 241] as RGB,
  ink: [30, 41, 59] as RGB,
  grey: [120, 128, 144] as RGB,
  white: [255, 255, 255] as RGB,
  red: [210, 60, 60] as RGB,
  green: [16, 150, 110] as RGB,
};
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const hasArabic = (s: string) => ARABIC.test(s || '');

export async function generatePriceChangesPdf(rows: PriceChangePdfRow[], opts: { fromDate: string; toDate: string; mode: 'all' | 'increased' | 'decreased' }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc);
  if (rows.some((r) => hasArabic(r.productName) || hasArabic(r.category) || hasArabic(r.previousSupplier) || hasArabic(r.latestSupplier))) {
    try {
      await addArabicFont(doc);
    } catch {
      // continue without the Arabic font
    }
  }
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const W = 297;
  const M = 14;
  const CW = W - M * 2;
  const showUp = opts.mode !== 'decreased';
  const showDown = opts.mode !== 'increased';
  const modeLabel = opts.mode === 'increased' ? 'Increased' : opts.mode === 'decreased' ? 'Decreased' : 'All changes';
  const colCount = 7 + (showUp ? 2 : 0) + (showDown ? 2 : 0);

  doc.setProperties({ title: `Price Changes ${opts.fromDate} to ${opts.toDate}`, author: COMPANY_NAME });

  // header
  doc.setFillColor(...C.navy);
  doc.rect(0, 0, W, 4, 'F');
  doc.setFillColor(...C.accent);
  doc.rect(0, 4, W, 0.5, 'F');
  doc.setFillColor(...C.navy);
  doc.roundedRect(M, 11, 13, 13, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...C.accent);
  doc.text('AM', M + 6.5, 19, { align: 'center' });
  doc.setTextColor(...C.navy);
  doc.setFontSize(11.5);
  doc.text(COMPANY_NAME, M + 17, 16.5, { charSpace: 0.3 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.grey);
  doc.text('Purchase Price Tracking', M + 17, 21.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...C.navy);
  const title = 'PRICE CHANGES';
  doc.text(title, W - M - (doc.getTextWidth(title) + (title.length - 1)), 17, { charSpace: 1 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.grey);
  doc.text(`${modeLabel}  ·  ${opts.fromDate} to ${opts.toDate}  ·  ${rows.length} ${rows.length === 1 ? 'product' : 'products'}`, W - M, 22.5, { align: 'right' });

  const y = 30;

  const head = ['#', 'BARCODE', 'PRODUCT NAME', 'OLD PRICE', 'OLD SUPPLIER', 'NEW PRICE', 'NEW SUPPLIER'];
  if (showUp) head.push('INCREASE', '%');
  if (showDown) head.push('DECREASE', '%');

  const body: any[] = [];
  let n = 0;
  let lastCat: string | null = null;
  for (const r of rows) {
    if (r.category !== lastCat) {
      lastCat = r.category;
      const count = rows.filter((x) => x.category === r.category).length;
      body.push([{ content: `${r.category}   ·   ${count} ${count === 1 ? 'product' : 'products'}`, colSpan: colCount, styles: { halign: 'left', fillColor: C.soft, textColor: C.navy, fontStyle: 'bold', fontSize: 8, cellPadding: { top: 3.2, bottom: 3.2, left: 3, right: 3 } } }]);
    }
    n += 1;
    const line: string[] = [String(n), r.barcode, r.productName, `${FormatPurchasePrice(r.previousPrice)}\n${r.previousDate}`, r.previousSupplier, `${FormatPurchasePrice(r.latestPrice)}\n${r.latestDate}`, r.latestSupplier];
    if (showUp) line.push(r.variance > 0 ? FormatPurchasePrice(r.variance) : '-', r.variance > 0 ? `${r.pct.toFixed(1)}%` : '-');
    if (showDown) line.push(r.variance < 0 ? FormatPurchasePrice(Math.abs(r.variance)) : '-', r.variance < 0 ? `${Math.abs(r.pct).toFixed(1)}%` : '-');
    body.push(line);
  }

  const upCol = 7;
  const downCol = showUp ? 9 : 7;
  const columnStyles: any = { 0: { cellWidth: 10, textColor: C.grey }, 1: { cellWidth: 34 }, 2: { halign: 'left' }, 3: { cellWidth: 24 }, 4: { cellWidth: 32 }, 5: { cellWidth: 24 }, 6: { cellWidth: 32 } };
  const numW = opts.mode === 'all' ? 20 : 28;
  const pctW = opts.mode === 'all' ? 14 : 20;
  if (showUp) { columnStyles[upCol] = { cellWidth: numW }; columnStyles[upCol + 1] = { cellWidth: pctW }; }
  if (showDown) { columnStyles[downCol] = { cellWidth: numW }; columnStyles[downCol + 1] = { cellWidth: pctW }; }

  const options: any = {
    startY: y,
    margin: { left: M, right: M, bottom: 14 },
    head: [head],
    body,
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 8.5, halign: 'center', valign: 'middle', cellPadding: 2.6, lineColor: C.border, lineWidth: { top: 0, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak', textColor: C.ink },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 7.5, lineWidth: 0, cellPadding: 3 },
    columnStyles,
    didParseCell: (data: any) => {
      if (data.section === 'body' && data.cell.colSpan !== colCount) {
        const c = data.column.index;
        const isUp = showUp && (c === upCol || c === upCol + 1);
        const isDown = showDown && (c === downCol || c === downCol + 1);
        if (isUp && data.cell.raw !== '-') { data.cell.styles.textColor = C.red; data.cell.styles.fontStyle = 'bold'; }
        if (isDown && data.cell.raw !== '-') { data.cell.styles.textColor = C.green; data.cell.styles.fontStyle = 'bold'; }
        if ((isUp || isDown) && data.cell.raw === '-') data.cell.styles.textColor = [200, 205, 215];
        if (c === 5) data.cell.styles.fontStyle = 'bold';
      }
      if (data.section === 'body' && hasArabic(String(data.cell.text?.join(' ') || ''))) {
        data.cell.styles.font = 'Amiri';
        data.cell.styles.fontStyle = 'normal';
      }
    },
  };
  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(options);
  else autoTable(doc, options);

  const pages = doc.getNumberOfPages();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.grey);
    doc.text(`Page ${i} of ${pages}`, W - M, h - 6, { align: 'right' });
  }
  const fileName = `Price_Changes_${modeLabel.split(' ')[0]}_${opts.fromDate}_to_${opts.toDate}.pdf`;
  saveTrackedPdf(doc, fileName);
  return fileName;
}
