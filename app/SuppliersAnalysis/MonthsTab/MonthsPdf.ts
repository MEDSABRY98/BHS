'use client';

// Open amount of one month, per supplier — PDF (portrait, navy/gold like the forms).

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { saveTrackedPdf } from '@/app/AdminControl/Code/Audit/TrackedDownload';

export interface MonthRow {
  name: string;
  amount: number;
}

type RGB = [number, number, number];
const C = {
  navy: [24, 46, 86] as RGB,
  accent: [196, 160, 82] as RGB,
  soft: [245, 247, 251] as RGB,
  border: [222, 227, 236] as RGB,
  ink: [17, 24, 39] as RGB,
  grey: [110, 117, 130] as RGB,
  white: [255, 255, 255] as RGB,
};
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const money = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function generateMonthPdf(monthName: string, monthKey: string, rows: MonthRow[], company = 'AL MARAI AL ARABIA TRADING SPC LLC') {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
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
  const M = 14;
  const total = Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100;

  const hairline = () => {
    doc.setFillColor(...C.navy);
    doc.rect(0, 0, W, 5, 'F');
    doc.setFillColor(...C.accent);
    doc.rect(0, 5, W, 0.6, 'F');
  };
  hairline();
  doc.setFillColor(...C.navy);
  doc.roundedRect(M, 13, 15, 15, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...C.accent);
  doc.text('AM', M + 7.5, 22.3, { align: 'center' });
  doc.setTextColor(...C.navy);
  doc.setFontSize(12.5);
  doc.text(company.slice(0, 40), M + 19, 19, { charSpace: 0.3 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...C.grey);
  doc.text('Suppliers Analysis  ·  Monthly Open Amount', M + 19, 24.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...C.navy);
  doc.text(monthName.toUpperCase(), W - M, 21, { align: 'right' });

  // total strip
  const y = 36;
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.setFillColor(...C.soft);
  doc.roundedRect(M, y, W - M * 2, 15, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...C.grey);
  doc.text('SUPPLIERS', M + 6, y + 6, { charSpace: 0.55 });
  doc.text('TOTAL OPEN AMOUNT', M + 70, y + 6, { charSpace: 0.55 });
  doc.setFontSize(11);
  doc.setTextColor(...C.ink);
  doc.text(String(rows.length), M + 6, y + 12);
  doc.text(money(total), M + 70, y + 12);

  const options: any = {
    startY: y + 15 + 7,
    margin: { left: M, right: M, top: 20, bottom: 16 },
    head: [['#', 'SUPPLIER', 'OPEN AMOUNT']],
    body: rows.map((r, i) => [String(i + 1), r.name, money(r.amount)]),
    foot: [[{ content: 'TOTAL', colSpan: 2, styles: { halign: 'right' } }, money(total)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9.5, halign: 'center', valign: 'middle', cellPadding: 2.8, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 10, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 14, textColor: C.grey }, 2: { cellWidth: 52, fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if (data.section === 'body') {
        data.cell.styles.fillColor = data.row.index % 2 === 1 ? C.soft : C.white;
        if (data.column.index === 1 && ARABIC.test(String(data.cell.raw || ''))) data.cell.styles.font = 'Amiri';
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
  saveTrackedPdf(doc, `Suppliers_Open_Amount_${monthKey}.pdf`);
}
