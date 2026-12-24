'use client';

// Suppliers Analysis → Months: the suppliers table of one month as a PDF (portrait, navy/gold like the forms).

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';

export interface MonthsPdfRow {
  id: string;
  name: string;
  amount: number;
}

type RGB = [number, number, number];
const C = {
  navy: [24, 46, 86] as RGB,
  accent: [196, 160, 82] as RGB,
  soft: [245, 247, 251] as RGB,
  border: [222, 227, 236] as RGB,
  grey: [110, 117, 130] as RGB,
  white: [255, 255, 255] as RGB,
  red: [185, 28, 28] as RGB,
  green: [4, 120, 87] as RGB,
};
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const money = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;

export async function generateMonthsPdf(rows: MonthsPdfRow[], monthLabel: string, company = 'AL MARAI AL ARABIA TRADING SPC LLC') {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  if (rows.some((r) => ARABIC.test(r.name))) {
    try {
      await addArabicFont(doc);
    } catch {
      // continue without the Arabic font
    }
  }
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const W = 210;
  const M = 12;
  const total = round2(rows.reduce((s, r) => s + r.amount, 0));

  const hairline = () => {
    doc.setFillColor(...C.navy);
    doc.rect(0, 0, W, 5, 'F');
    doc.setFillColor(...C.accent);
    doc.rect(0, 5, W, 0.6, 'F');
  };
  hairline();
  doc.setFillColor(...C.navy);
  doc.roundedRect(M, 12, 15, 15, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...C.accent);
  doc.text('AM', M + 7.5, 21.3, { align: 'center' });
  doc.setTextColor(...C.navy);
  doc.setFontSize(11);
  doc.text(company.slice(0, 40), M + 19, 18, { charSpace: 0.2 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...C.grey);
  doc.text('Suppliers Analysis  ·  Months', M + 19, 23.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...C.navy);
  doc.text(monthLabel.toUpperCase(), W - M, 19, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.grey);
  doc.text(`${rows.length} suppliers  ·  Open amount ${money(total)}`, W - M, 24.5, { align: 'right' });

  const options: any = {
    startY: 32,
    margin: { left: M, right: M, top: 18, bottom: 14 },
    head: [['#', 'SUPPLIER', 'OPEN AMOUNT']],
    body: rows.map((r, i) => [String(i + 1), r.name, money(r.amount)]),
    foot: [['', 'TOTAL', money(total)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 8.6, halign: 'center', valign: 'middle', cellPadding: 2.2, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 7.8, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 9, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 14 }, 2: { cellWidth: 48, fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if (data.section === 'body') {
        data.cell.styles.fillColor = data.row.index % 2 === 1 ? C.soft : C.white;
        if (data.column.index === 1 && ARABIC.test(String(data.cell.raw || ''))) data.cell.styles.font = 'Amiri';
        if (data.column.index === 2) {
          const n = Number(String(data.cell.raw).replace(/,/g, ''));
          data.cell.styles.textColor = n > 0 ? C.red : n < 0 ? C.green : C.grey;
        }
      }
    },
    didDrawPage: (d: any) => {
      if (d.pageNumber > 1) hairline();
    },
  };
  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(options);
  else autoTable(doc, options);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.grey);
    doc.text(`Page ${i} of ${pages}`, W - M, 290, { align: 'right' });
  }
  saveTrackedPdf(doc, `Suppliers_${monthLabel.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`);
}
