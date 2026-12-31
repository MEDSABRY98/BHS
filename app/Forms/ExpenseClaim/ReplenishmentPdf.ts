'use client';

// Petty Cash Replenishment PDF: the chosen expense claims (reference + amount) paid to one employee instead of as separate claims.

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/Shared';
import { enableArabicBidi } from '@/app/Components/Pdf/Bidi';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { COMPANY_NAME, amountToWords, formatAmount, formatDate, formatLongDate, uaeToday } from '../Shared/FormsUtils';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';
import type { FormRecord } from '../Shared/FormsArchiveTypes';
import { linesTotal, type ExpenseClaim } from './ExpenseClaimTypes';
import { drawPdfHeader } from '@/app/Components/Pdf/PdfHeader';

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
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const hasArabic = (s: string) => ARABIC.test(s || '');

export async function generateReplenishmentPdf(records: FormRecord<ExpenseClaim>[], employee: string) {
  const signers = await pickSignatures('expense-claim', { title: 'Petty Cash Replenishment' });
  if (!signers) return null;

  const claims = [...records].sort((a, b) => a.REF_NO.localeCompare(b.REF_NO, undefined, { numeric: true }));
  const amountOf = (r: FormRecord<ExpenseClaim>) => (r.AMOUNT !== null ? Number(r.AMOUNT) || 0 : linesTotal(r.DATA?.LINES || []));
  const total = linesTotal(claims.map((r) => ({ AMOUNT: amountOf(r) })));

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc);
  if (hasArabic(employee) || claims.some((r) => hasArabic(r.DATA?.EMPLOYEE_NAME || ''))) {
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
  doc.setProperties({ title: `Petty Cash Replenishment — ${employee}`, author: COMPANY_NAME });

  drawPdfHeader(doc, 'Petty Cash Replenishment');

  // paid to (wide) + date
  const y = 36;
  const box = (x: number, w: number, label: string, value: string, dark = false) => {
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.3);
    doc.setFillColor(...(dark ? C.navy : C.soft));
    doc.roundedRect(x, y, w, 17, 2.5, 2.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...(dark ? C.accent : C.grey));
    doc.text(label, x + w / 2, y + 6, { align: 'center' });
    const arabic = hasArabic(value);
    doc.setFont(arabic ? 'Amiri' : 'helvetica', arabic ? 'normal' : 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...(dark ? C.white : C.ink));
    doc.text(value, x + w / 2, y + 12.8, { align: 'center', maxWidth: w - 6 });
  };
  const third = (CW - 8) / 3;
  box(M, third, 'DATE', formatLongDate(uaeToday()));
  box(M + third + 4, third, 'PAY TO', employee);
  box(M + (third + 4) * 2, third, 'AMOUNT (AED)', formatAmount(total), true);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...C.ink);
  const text = doc.splitTextToSize(
    'Please settle the expense claims listed below as a petty cash replenishment to the employee named above, instead of paying them as separate expense claims.',
    CW,
  ) as string[];
  doc.text(text, M, y + 26);

  const options: any = {
    startY: y + 26 + text.length * 5 + 3,
    margin: { left: M, right: M, bottom: 16 },
    head: [['#', 'CLAIM REFERENCE', 'CLAIM DATE', 'CLAIMED BY', 'AMOUNT (AED)']],
    body: claims.map((r, i) => [String(i + 1), r.REF_NO, formatDate(r.DOC_DATE || r.DATA?.DATE), r.DATA?.EMPLOYEE_NAME || '-', formatAmount(amountOf(r))]),
    foot: [[{ content: 'TOTAL', colSpan: 4, styles: { halign: 'right' } }, formatAmount(total)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9.5, halign: 'center', valign: 'middle', cellPadding: 3, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 10.5, lineWidth: 0 },
    tableWidth: CW,
    columnStyles: { 0: { cellWidth: 12, textColor: C.grey }, 1: { cellWidth: 40, fontStyle: 'bold' }, 2: { cellWidth: 30 }, 4: { cellWidth: 38, fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if (data.section === 'body' && hasArabic(String(data.cell.text?.join(' ') || ''))) {
        data.cell.styles.font = 'Amiri';
        data.cell.styles.fontStyle = 'normal';
      }
    },
  };
  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(options);
  else autoTable(doc, options);

  let afterY: number = (doc as any).lastAutoTable?.finalY ?? y + 60;
  const words = doc.splitTextToSize(amountToWords(total), CW) as string[];
  if (afterY + 10 + words.length * 5 > 281) {
    doc.addPage();
    afterY = M;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...C.navy);
  doc.text(words, M, afterY + 8);
  afterY += 8 + words.length * 5;

  drawSignatures(doc, signers, { y: afterY, margin: M, bottom: false, footer: 16 });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.grey);
    doc.text(`Page ${i} of ${pages}`, W - M, 290, { align: 'right' });
  }
  const fileName = `Petty_Cash_Replenishment_${employee.replace(/[^\p{L}\p{N}]+/gu, '_')}_${uaeToday()}.pdf`;
  saveTrackedPdf(doc, fileName);
  return fileName;
}
