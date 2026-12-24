'use client';

// Aging of Suppliers — PDF (landscape, navy/gold like the forms).

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';

export interface AgingPdfRow {
  id: string;
  name: string;
  balance: number;
  notDue: number;
  b1: number;
  b2: number;
  b3: number;
  b4: number;
  b5: number;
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
  red: [185, 28, 28] as RGB,
  green: [4, 120, 87] as RGB,
};
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const money = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;

export async function generateAgingPdf(rows: AgingPdfRow[], dateLabel: string, company = 'AL MARAI AL ARABIA TRADING SPC LLC') {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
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

  const W = 297;
  const M = 12;
  const sum = (k: keyof AgingPdfRow) => round2(rows.reduce((s, r) => s + (Number(r[k]) || 0), 0));
  const tot = { balance: sum('balance'), notDue: sum('notDue'), b1: sum('b1'), b2: sum('b2'), b3: sum('b3'), b4: sum('b4'), b5: sum('b5') };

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
  doc.setFontSize(12.5);
  doc.text(company.slice(0, 40), M + 19, 18, { charSpace: 0.3 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...C.grey);
  doc.text('Suppliers Analysis  ·  Aging of Suppliers', M + 19, 23.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...C.navy);
  doc.text('AGING OF SUPPLIERS', W - M, 19, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.grey);
  doc.text(`As of ${dateLabel}  ·  ${rows.length} suppliers`, W - M, 24.5, { align: 'right' });

  const cols = ['b1', 'b2', 'b3', 'b4', 'b5'] as const;
  const options: any = {
    startY: 32,
    margin: { left: M, right: M, top: 18, bottom: 14 },
    head: [['SUPPLIER NAME', 'TOTAL BALANCE', 'NOT DUE', '1-30 DAYS', '31-60 DAYS', '61-90 DAYS', '91-120 DAYS', '> 120 DAYS']],
    body: rows.map((r) => [r.name, money(r.balance), money(r.notDue), ...cols.map((k) => money(r[k]))]),
    foot: [['', money(tot.balance), money(tot.notDue), money(tot.b1), money(tot.b2), money(tot.b3), money(tot.b4), money(tot.b5)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 8.2, halign: 'center', valign: 'middle', cellPadding: 2.2, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 7.4, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 8.6, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 70 }, 1: { fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if (data.section === 'body') {
        data.cell.styles.fillColor = data.row.index % 2 === 1 ? C.soft : C.white;
        if (data.column.index === 0 && ARABIC.test(String(data.cell.raw || ''))) data.cell.styles.font = 'Amiri';
        if (data.column.index >= 1) {
          const n = Number(String(data.cell.raw).replace(/,/g, ''));
          if (n < 0) data.cell.styles.textColor = C.red;
          else if (n > 0) data.cell.styles.textColor = C.green;
          else data.cell.styles.textColor = C.grey;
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
    doc.text(`Page ${i} of ${pages}`, W - M, 203, { align: 'right' });
  }
  saveTrackedPdf(doc, `Aging_Of_Suppliers_${new Date().toISOString().split('T')[0]}.pdf`);
}
