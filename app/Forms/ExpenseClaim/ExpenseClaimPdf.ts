'use client';

// Expense Claim PDF: navy/gold header, date + employee strip, the invoices grouped by account (subtotal per account) and the grand total.

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { COMPANY_NAME, formatAmount, formatDate, formatLongDate } from '../Shared/FormsUtils';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';
import { groupByAccount, linesTotal, type ExpenseClaim } from './ExpenseClaimTypes';

type RGB = [number, number, number];
const C = {
  navy: [24, 46, 86] as RGB,
  accent: [196, 160, 82] as RGB,
  soft: [245, 247, 251] as RGB,
  gold: [250, 244, 230] as RGB,
  border: [222, 227, 236] as RGB,
  ink: [17, 24, 39] as RGB,
  grey: [110, 117, 130] as RGB,
  white: [255, 255, 255] as RGB,
};
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const hasArabic = (s: string) => ARABIC.test(s || '');

export async function generateExpenseClaimPdf(form: ExpenseClaim) {
  // who signs (Data Base → Signatories DB); cancelled = no PDF, nobody = no signature part
  const signers = await pickSignatures('expense-claim', { title: 'Expense Claim' });
  if (!signers) return null;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc); // Arabic + English + brackets in the right order
  if (hasArabic(form.EMPLOYEE_NAME) || form.LINES.some((l) => hasArabic(l.BENEFICIARY || '') || hasArabic(l.ACCOUNT))) {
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
  doc.setProperties({ title: `Expense Claim — ${form.EMPLOYEE_NAME}`, author: COMPANY_NAME });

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
  doc.text('Forms  ·  Expense Claim', M + 19, 24.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...C.navy);
  const t1 = 'EXPENSE';
  const t2 = 'CLAIM';
  doc.text(t1, W - M - (doc.getTextWidth(t1) + (t1.length - 1)), 18.5, { charSpace: 1 });
  doc.text(t2, W - M - (doc.getTextWidth(t2) + (t2.length - 1)), 25, { charSpace: 1 });

  // date + employee strip
  const y = 36;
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
    doc.setFontSize(11);
    doc.setTextColor(...C.ink);
    doc.text(value, x, y + 12);
  };
  cell('CLAIM DATE', formatLongDate(form.DATE), M + 6);
  cell('EMPLOYEE', form.EMPLOYEE_NAME, M + 62, hasArabic(form.EMPLOYEE_NAME));

  // table: one block per account (heading row, its invoices, subtotal)
  const groups = groupByAccount(form.LINES);
  const total = linesTotal(form.LINES);
  // the Beneficiary column only for old claims that still have one
  const withBen = form.LINES.some((l) => String(l.BENEFICIARY || '').trim());
  const cols = withBen ? 4 : 3;
  const body: any[] = [];
  groups.forEach((g) => {
    body.push([{ content: g.account || '-', colSpan: cols, styles: { halign: 'left', fontStyle: 'bold', fillColor: C.gold, textColor: C.navy, fontSize: 9.5, cellPadding: { top: 3.2, bottom: 3.2, left: 4, right: 3 }, _acct: true } }]);
    g.lines.forEach((l, i) => body.push(withBen ? [String(i + 1), formatDate(l.INVOICE_DATE), l.BENEFICIARY || '-', formatAmount(l.AMOUNT)] : [String(i + 1), formatDate(l.INVOICE_DATE), formatAmount(l.AMOUNT)]));
    body.push([{ content: `Subtotal · ${g.account || '-'}`, colSpan: cols - 1, styles: { halign: 'right', fontStyle: 'bold', fillColor: C.soft, textColor: C.navy, _sub: true } }, { content: formatAmount(g.total), styles: { fontStyle: 'bold', fillColor: C.soft, textColor: C.navy, _sub: true } }]);
  });

  const options: any = {
    startY: y + 15 + 7,
    margin: { left: M, right: M, bottom: 16 },
    head: [withBen ? ['#', 'INVOICE DATE', 'BENEFICIARY', 'INVOICE AMOUNT (AED)'] : ['#', 'INVOICE DATE', 'INVOICE AMOUNT (AED)']],
    body,
    foot: [[{ content: 'TOTAL CLAIM', colSpan: cols - 1, styles: { halign: 'right' } }, formatAmount(total)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9.5, halign: 'center', valign: 'middle', cellPadding: 3, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 10, lineWidth: 0 },
    columnStyles: withBen
      ? { 0: { cellWidth: 12, textColor: C.grey }, 1: { cellWidth: 32 }, 3: { cellWidth: 46, fontStyle: 'bold' } }
      : { 0: { cellWidth: 12, textColor: C.grey }, 2: { cellWidth: 60, fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if ((data.section === 'body' || data.section === 'foot') && hasArabic(String(data.cell.text?.join(' ') || ''))) {
        data.cell.styles.font = 'Amiri';
        data.cell.styles.fontStyle = 'normal';
      }
    },
  };
  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(options);
  else autoTable(doc, options);

  // ── Note section (after the table) ──
  let afterY: number = (doc as any).lastAutoTable?.finalY ?? y + 40;
  const noteText = (form.NOTE || '').trim();
  if (noteText) {
    const noteArabic = hasArabic(noteText);
    const pageH = doc.internal.pageSize.getHeight();
    doc.setFont(noteArabic ? 'Amiri' : 'helvetica', 'normal');
    doc.setFontSize(10.5);
    const lines = doc.splitTextToSize(noteText, CW - 12) as string[];
    const boxH = 12 + lines.length * 5.2;
    let top = afterY + 8;
    if (top + boxH > pageH - 16) { doc.addPage(); top = M; }
    doc.setFillColor(...C.soft);
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(M, top, CW, boxH, 2.5, 2.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...C.grey);
    doc.text('NOTE', M + 6, top + 6);
    doc.setFont(noteArabic ? 'Amiri' : 'helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(...C.navy);
    lines.forEach((ln, i) => {
      if (noteArabic) doc.text(ln, M + CW - 6, top + 12 + i * 5.2, { align: 'right' });
      else doc.text(ln, M + 6, top + 12 + i * 5.2);
    });
    afterY = top + boxH;
  }

  // ── Signatures: the people chosen when exporting (bottom of the last page) ──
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
  const fileName = `Expense_Claim_${form.EMPLOYEE_NAME.replace(/[^\p{L}\p{N}]+/gu, '_')}_${form.DATE}.pdf`;
  saveTrackedPdf(doc, fileName);
  return fileName;
}
