'use client';

// Monthly Accrual PDF: navy/gold header, the month, the accrued expenses table and the total.

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { COMPANY_NAME, formatAmount } from '../Shared/FormsUtils';
import { monthLabel, rowsTotal, type MonthlyAccrual } from './MonthlyAccrualTypes';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';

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
const hasArabic = (s: string) => ARABIC.test(s || '');

export async function generateMonthlyAccrualPdf(form: MonthlyAccrual) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  if (form.ROWS.some((r) => hasArabic(r.CATEGORY) || hasArabic(r.EXPENSE))) {
    try {
      await addArabicFont(doc);
    } catch {
      // continue without the Arabic font
    }
  }
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const W = 210;
  const M = 16;
  const CW = W - M * 2;
  doc.setProperties({ title: `Monthly Accrual — ${monthLabel(form.MONTH)}`, author: COMPANY_NAME });

  doc.setFillColor(...C.navy);
  doc.rect(0, 0, W, 5, 'F');
  doc.setFillColor(...C.accent);
  doc.rect(0, 5, W, 0.6, 'F');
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
  doc.text('Forms  ·  Monthly Accrual', M + 19, 24.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...C.navy);
  const t1 = 'MONTHLY';
  const t2 = 'ACCRUAL';
  doc.text(t1, W - M - (doc.getTextWidth(t1) + (t1.length - 1)), 18.5, { charSpace: 1 });
  doc.text(t2, W - M - (doc.getTextWidth(t2) + (t2.length - 1)), 25, { charSpace: 1 });

  // month strip
  const y = 36;
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.setFillColor(...C.soft);
  doc.roundedRect(M, y, CW, 15, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...C.grey);
  doc.text('MONTH', M + 6, y + 6, { charSpace: 0.55 });
  doc.setFontSize(11);
  doc.setTextColor(...C.ink);
  doc.text(monthLabel(form.MONTH), M + 6, y + 12);

  const total = rowsTotal(form.ROWS);
  const options: any = {
    startY: y + 15 + 7,
    margin: { left: M, right: M, bottom: 16 },
    head: [['#', 'CATEGORY', 'EXPENSE', 'AMOUNT (AED)']],
    body: form.ROWS.map((r, i) => [String(i + 1), r.CATEGORY || '-', r.EXPENSE || '-', formatAmount(r.AMOUNT)]),
    foot: [['', '', 'TOTAL', formatAmount(total)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9.5, halign: 'center', valign: 'middle', cellPadding: 3, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 10, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 12, textColor: C.grey }, 3: { cellWidth: 40, fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if (data.section === 'body') {
        data.cell.styles.fillColor = data.row.index % 2 === 1 ? C.soft : C.white;
        if (hasArabic(String(data.cell.raw || ''))) data.cell.styles.font = 'Amiri';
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
    doc.text(`Page ${i} of ${pages}`, W - M, h - 7, { align: 'right' });
  }
  saveTrackedPdf(doc, `Monthly_Accrual_${form.MONTH}.pdf`);
}
