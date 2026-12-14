'use client';

// GRV Without Receiving PDF: navy/gold header, date + reconcile period + customer + salesperson strip,
// the GRVs table (date, branch no., branch name, reference, value), the total and the chosen signatures.

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { COMPANY_NAME, formatAmount, formatDate } from '../Shared/FormsUtils';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';
import { linesTotal, periodText, sortByDate, type GrvWithoutReceiving } from './GrvWithoutReceivingTypes';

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

export async function generateGrvWithoutReceivingPdf(form: GrvWithoutReceiving) {
  // who signs (Data Base → Signatories DB); cancelled = no PDF, nobody = no signature part
  const signers = await pickSignatures('grv-without-receiving', {
    title: 'GRV Without Receiving',
    suggested: [{ title: 'Salesperson', name: form.SALESPERSON_NAME }],
  });
  if (!signers) return null;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc); // Arabic + English + brackets in the right order
  const texts = [periodText(form), form.CUSTOMER_NAME, form.SALESPERSON_NAME, ...form.LINES.flatMap((l) => [l.BRANCH_NO, l.BRANCH_NAME || '', l.REFERENCE])];
  if (texts.some(hasArabic)) {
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
  doc.setProperties({ title: `GRV Without Receiving — ${form.CUSTOMER_NAME}`, author: COMPANY_NAME });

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
  doc.text('Forms  ·  GRV Without Receiving', M + 19, 24.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...C.navy);
  const t1 = 'GRV WITHOUT';
  const t2 = 'RECEIVING';
  doc.text(t1, W - M - (doc.getTextWidth(t1) + (t1.length - 1)), 18.5, { charSpace: 1 });
  doc.text(t2, W - M - (doc.getTextWidth(t2) + (t2.length - 1)), 25, { charSpace: 1 });

  // date + reconcile period + customer + salesperson strip
  const y = 36;
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.setFillColor(...C.soft);
  doc.roundedRect(M, y, CW, 15, 2.5, 2.5, 'FD');
  const cell = (label: string, value: string, x: number, maxW: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...C.grey);
    doc.text(label, x, y + 6, { charSpace: 0.55 });
    const arabic = hasArabic(value);
    doc.setFont(arabic ? 'Amiri' : 'helvetica', arabic ? 'normal' : 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...C.ink);
    const fitted = (doc.splitTextToSize(value || '-', maxW) as string[])[0] || '-';
    doc.text(fitted, x, y + 12);
  };
  cell('DATE', formatDate(form.DATE), M + 6, 24);
  cell('RECONCILE PERIOD', periodText(form) || '-', M + 33, 46);
  cell('CUSTOMER', form.CUSTOMER_NAME, M + 83, 52);
  cell('SALESPERSON', form.SALESPERSON_NAME, M + 139, CW - 139 - 4);

  const total = linesTotal(form.LINES);
  const options: any = {
    startY: y + 15 + 7,
    margin: { left: M, right: M, bottom: 16 },
    head: [['#', 'DATE', 'BRANCH NO.', 'BRANCH NAME', 'REFERENCE', 'VALUE (AED)']],
    body: sortByDate(form.LINES).map((l, i) => [String(i + 1), formatDate(l.DATE), l.BRANCH_NO || '-', l.BRANCH_NAME || '-', l.REFERENCE || '-', formatAmount(l.VALUE)]),
    foot: [[{ content: '', colSpan: 5 }, formatAmount(total)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9.5, halign: 'center', valign: 'middle', cellPadding: 3, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 10, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 10, textColor: C.grey }, 1: { cellWidth: 26 }, 2: { cellWidth: 24 }, 5: { cellWidth: 34, fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if (data.section === 'body') data.cell.styles.fillColor = data.row.index % 2 === 1 ? C.soft : C.white;
      if ((data.section === 'body' || data.section === 'foot') && hasArabic(String(data.cell.text?.join(' ') || ''))) {
        data.cell.styles.font = 'Amiri';
        data.cell.styles.fontStyle = 'normal';
      }
    },
  };
  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(options);
  else autoTable(doc, options);

  // ── Signatures: the people chosen when exporting (bottom of the last page) ──
  const afterY: number = (doc as any).lastAutoTable?.finalY ?? y + 40;
  drawSignatures(doc, signers, { y: afterY, margin: M, bottom: true, footer: 16 });

  const pages = doc.getNumberOfPages();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.grey);
    doc.text(`Page ${i} of ${pages}`, W - M, h - 7, { align: 'right' });
  }
  const fileName = `GRV_Without_Receiving_${form.CUSTOMER_NAME.replace(/[^\p{L}\p{N}]+/gu, '_')}_${form.DATE}.pdf`;
  saveTrackedPdf(doc, fileName);
  return fileName;
}
