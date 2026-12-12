'use client';

// Inventory Adjustment PDF: navy/gold header, form no. + date + number-of-items strip, the table (barcode, product name,
// system qty, actual qty, difference, reason), the totals and the chosen signatures.

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { COMPANY_NAME, formatDate } from '../Shared/FormsUtils';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';
import { diffTotals, formatDiff, formatQty, lineDiff, type InventoryAdjustment } from './InventoryAdjustmentTypes';

type RGB = [number, number, number];
const C = {
  navy: [24, 46, 86] as RGB,
  accent: [196, 160, 82] as RGB,
  soft: [245, 247, 251] as RGB,
  border: [222, 227, 236] as RGB,
  ink: [17, 24, 39] as RGB,
  grey: [110, 117, 130] as RGB,
  white: [255, 255, 255] as RGB,
  green: [21, 128, 61] as RGB,
  red: [185, 28, 28] as RGB,
};
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const hasArabic = (s: string) => ARABIC.test(s || '');

export async function generateInventoryAdjustmentPdf(form: InventoryAdjustment, refNo?: string) {
  // who signs (Data Base → Signatories DB); cancelled = no PDF, nobody = no signature part
  const signers = await pickSignatures('inventory-adjustment', { title: 'Inventory Adjustment' });
  if (!signers) return null;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc); // Arabic + English + brackets in the right order
  if (form.LINES.some((l) => hasArabic(l.PRODUCT_NAME) || hasArabic(l.REASON))) {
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
  const CW = W - M * 2;
  doc.setProperties({ title: `Inventory Adjustment — ${formatDate(form.DATE)}`, author: COMPANY_NAME });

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
  doc.text('Forms  ·  Inventory Adjustment', M + 19, 24.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...C.navy);
  const t1 = 'INVENTORY';
  const t2 = 'ADJUSTMENT';
  doc.text(t1, W - M - (doc.getTextWidth(t1) + (t1.length - 1)), 18.5, { charSpace: 1 });
  doc.text(t2, W - M - (doc.getTextWidth(t2) + (t2.length - 1)), 25, { charSpace: 1 });

  // form no. + date + items strip
  const y = 36;
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.setFillColor(...C.soft);
  doc.roundedRect(M, y, CW, 15, 2.5, 2.5, 'FD');
  const cell = (label: string, value: string, x: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...C.grey);
    doc.text(label, x, y + 6, { charSpace: 0.55 });
    doc.setFontSize(9.5);
    doc.setTextColor(...C.ink);
    doc.text(value, x, y + 12);
  };
  const ref = String(refNo || '').trim();
  cell('FORM NO.', ref || '-', M + 6);
  cell('DATE', formatDate(form.DATE), M + 66);
  cell('ITEMS', String(form.LINES.length), M + 126);

  const totals = diffTotals(form.LINES);
  const options: any = {
    startY: y + 15 + 7,
    margin: { left: M, right: M, bottom: 16 },
    head: [['#', 'BARCODE', 'PRODUCT NAME', 'SYSTEM QTY', 'ACTUAL QTY', 'DIFFERENCE']],
    // each product: its row, then its reason as a full-width row under it
    body: form.LINES.flatMap((l, i) => [
      [String(i + 1), l.BARCODE || '-', l.PRODUCT_NAME || '-', formatQty(l.SYSTEM_QTY), formatQty(l.ACTUAL_QTY), formatDiff(lineDiff(l))],
      [{ content: `Reason:  ${l.REASON || '-'}`, colSpan: 6, styles: { halign: 'left', fontSize: 8.5, textColor: C.ink, fontStyle: 'normal', cellPadding: { top: 1.6, bottom: 2.6, left: 6, right: 3 } } }],
    ]),
    foot: [[{ content: 'TOTAL', colSpan: 3, styles: { halign: 'right' } }, formatQty(totals.system), formatQty(totals.actual), formatDiff(totals.diff)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 8.5, halign: 'center', valign: 'middle', cellPadding: 2.6, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 7.5, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 9, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 8, textColor: C.grey }, 1: { cellWidth: 34, fontSize: 8 }, 3: { cellWidth: 24 }, 4: { cellWidth: 24 }, 5: { cellWidth: 26, fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if (data.section === 'body') {
        const item = Math.floor(data.row.index / 2); // 2 rows per product: the data row and its reason row
        data.cell.styles.fillColor = item % 2 === 1 ? C.soft : C.white;
        if (data.row.index % 2 === 0) {
          // no border between a product and its reason
          data.cell.styles.lineWidth = { top: 0.2, bottom: 0, left: 0, right: 0 };
          if (data.column.index === 5) {
            const d = lineDiff(form.LINES[item]);
            data.cell.styles.textColor = d > 0 ? C.green : d < 0 ? C.red : C.grey;
          }
        }
      }
      if ((data.section === 'body' || data.section === 'foot') && hasArabic(String(data.cell.text?.join(' ') || ''))) {
        data.cell.styles.font = 'Amiri';
        data.cell.styles.fontStyle = 'normal';
      }
    },
  };
  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(options);
  else autoTable(doc, options);

  // ── Signatures: the people chosen when exporting, right after the table ──
  const afterY: number = (doc as any).lastAutoTable?.finalY ?? y + 40;
  drawSignatures(doc, signers, { y: afterY, margin: M, bottom: false, footer: 16 });

  const pages = doc.getNumberOfPages();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.grey);
    doc.text(`Page ${i} of ${pages}`, W - M, h - 7, { align: 'right' });
  }
  const fileName = `Inventory_Adjustment_${form.DATE}.pdf`;
  saveTrackedPdf(doc, fileName);
  return fileName;
}
