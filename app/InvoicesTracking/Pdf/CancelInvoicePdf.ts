import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { printPdfInSameTab } from './DeliveryUtils';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';
import type { Signer } from '@/app/Components/Signatures/SignatureTypes';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';

export interface CancelInvoicePdfRow {
  invoiceId: string;
  customerName: string;
  amount: number;
  orderDate?: string;
  /** why this invoice is cancelled: printed in a line under the invoice */
  reason?: string;
}

export interface CancelInvoicePdfOptions {
  invoices: CancelInvoicePdfRow[];
  cancelDate?: string;
  notes?: string;
  printedBy?: string;
  formId?: string;
  action?: 'download' | 'print';
  /** chosen already (Entry tab asks before saving); when missing the signature window opens here */
  signers?: Signer[];
}

function formatDate(value?: string): string {
  if (!value) return new Date().toLocaleDateString('en-GB');
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-GB');
}

function formatAmount(amount: number): string {
  return `AED ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const ARABIC_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function hasArabic(text: string): boolean {
  return ARABIC_REGEX.test(text);
}

type RGB = [number, number, number];
const C = {
  navy: [15, 23, 42] as RGB,
  gold: [212, 175, 55] as RGB,
  red: [190, 30, 45] as RGB,
  redSoft: [254, 242, 242] as RGB,
  grey: [100, 116, 139] as RGB,
  line: [226, 232, 240] as RGB,
  soft: [248, 250, 252] as RGB,
  ink: [30, 41, 59] as RGB,
};

/** A text section with a coloured bar on its left (reason / notes). Returns the y under it. */
function drawNotesBox(
  doc: jsPDF,
  startY: number,
  margin: number,
  contentWidth: number,
  notes: string,
  title = 'Notes',
  titleAr = ' / ملاحظات',
  accent: RGB = C.grey,
): number {
  const padding = 5;
  const innerWidth = contentWidth - padding * 2 - 2;
  const trimmed = notes.trim();
  const notesAreArabic = hasArabic(trimmed);

  doc.setFont('Amiri', 'normal');
  doc.setFontSize(9.5);
  const noteLines = doc.splitTextToSize(trimmed, innerWidth) as string[];
  const lineHeight = notesAreArabic ? 5 : 4.6;
  const boxHeight = padding + 6 + noteLines.length * lineHeight + padding - 1;

  doc.setDrawColor(...C.line);
  doc.setLineWidth(0.3);
  doc.setFillColor(...C.soft);
  doc.roundedRect(margin, startY, contentWidth, boxHeight, 2, 2, 'FD');
  doc.setFillColor(...accent);
  doc.roundedRect(margin, startY, 1.8, boxHeight, 0.9, 0.9, 'F');

  let textY = startY + padding + 3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...accent);
  doc.text(title.toUpperCase(), margin + padding + 2, textY);
  // the Arabic title sits at the opposite edge, so the two never touch
  doc.setFont('Amiri', 'normal');
  doc.setFontSize(10);
  if (titleAr.trim()) doc.text(titleAr.replace(/^\s*\/\s*/, ''), margin + contentWidth - padding, textY, { align: 'right' });

  textY += 6;
  doc.setFont('Amiri', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...C.ink);

  if (notesAreArabic) {
    doc.text(noteLines, margin + contentWidth - padding, textY, { align: 'right', maxWidth: innerWidth });
  } else {
    doc.text(noteLines, margin + padding + 2, textY);
  }

  return startY + boxHeight;
}

/** Opens the signature window (who signs, in which order); "Prepared By" is offered with the form's maker. null = cancelled. */
export function pickCancelSignatures(preparedBy?: string): Promise<Signer[] | null> {
  return pickSignatures('invoice-cancel', {
    title: 'Invoice Cancellation',
    suggested: [{ title: 'Prepared By', name: preparedBy?.trim() || '' }],
  });
}

export async function generateCancelInvoicePDF({
  invoices,
  cancelDate,
  notes,
  printedBy,
  formId,
  action = 'download',
  signers: chosenSigners,
}: CancelInvoicePdfOptions): Promise<boolean> {
  if (invoices.length === 0) {
    throw new Error('No invoices to include in cancellation form.');
  }
  // who signs: chosen in the signature window (cancel = no PDF)
  const signers = chosenSigners ?? (await pickCancelSignatures(printedBy));
  if (!signers) return false;

  const doc = new jsPDF('p', 'mm', 'a4');
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  await addArabicFont(doc);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;

  doc.setProperties({
    title: `Invoice_Cancellation_${formId || invoices[0].invoiceId || 'Form'}`,
  });

  const totalAmount = invoices.reduce((sum, inv) => sum + (inv.amount || 0), 0);

  // each invoice is followed by a line with its own reason (same shading, so the two rows read as one)
  const tableData: any[][] = [];
  invoices.forEach((inv, index) => {
    const fill = index % 2 === 1 ? C.soft : ([255, 255, 255] as RGB);
    const reasonText = (inv.reason || '').trim();
    const main = (v: string) => ({ content: v, styles: { fillColor: fill, ...(reasonText ? { lineWidth: { top: 0, bottom: 0, left: 0, right: 0 } } : {}) } });
    tableData.push([main(String(index + 1)), main(inv.invoiceId || '-'), main(inv.customerName || '-'), main(formatAmount(inv.amount || 0))]);
    if (reasonText) {
      const ar = hasArabic(reasonText);
      tableData.push([
        { content: '', styles: { fillColor: fill } },
        { content: 'REASON', styles: { fillColor: fill, font: 'helvetica', fontStyle: 'bold', fontSize: 6.5, textColor: C.red, cellPadding: { top: 0.5, bottom: 3.2, left: 2, right: 2 } } },
        { content: reasonText, colSpan: 2, styles: { fillColor: fill, font: 'Amiri', fontStyle: 'normal', fontSize: 9, textColor: C.ink, halign: ar ? 'right' : 'left', cellPadding: { top: 0.5, bottom: 3.2, left: 3, right: 3 } } },
      ]);
    }
  });

  // Header band: dark with a red edge (cancellation)
  const bandH = 26;
  doc.setFillColor(...C.navy);
  doc.rect(0, 0, pageWidth, bandH, 'F');
  doc.setFillColor(...C.red);
  doc.rect(0, bandH, pageWidth, 1.6, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('INVOICE CANCELLATION', margin, 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.gold);
  doc.text('OFFICIAL FORM', margin, 19, { charSpace: 1.2 });

  // "CANCELLED" tag on the right
  const tagW = 34;
  const tagX = pageWidth - margin - tagW;
  doc.setFillColor(...C.red);
  doc.roundedRect(tagX, 8, tagW, 10, 5, 5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('CANCELLED', tagX + tagW / 2, 14.4, { align: 'center' });

  let y = bandH + 9;

  // Info cards: Form No. · Date · Invoices · Total value
  const cards: { label: string; value: string; color?: RGB }[] = [
    ...(formId ? [{ label: 'FORM NO.', value: formId }] : []),
    { label: 'CANCELLATION DATE', value: formatDate(cancelDate) },
    { label: 'INVOICES', value: String(invoices.length) },
    { label: 'TOTAL VALUE', value: formatAmount(totalAmount), color: C.red },
  ];
  const gap = 3;
  const cardW = (pageWidth - 2 * margin - gap * (cards.length - 1)) / cards.length;
  cards.forEach((c, i) => {
    const x = margin + i * (cardW + gap);
    doc.setFillColor(...(c.color ? C.redSoft : C.soft));
    doc.setDrawColor(...(c.color ? ([252, 205, 205] as RGB) : C.line));
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cardW, 15, 2.5, 2.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...C.grey);
    doc.text(c.label, x + 4, y + 5.2, { charSpace: 0.5 });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...(c.color || C.navy));
    doc.text(c.value, x + 4, y + 11.4);
  });

  y += 15 + 8;

  const tableOptions: any = {
    startY: y,
    head: [['#', 'INVOICE NO.', 'CUSTOMER NAME', 'AMOUNT']],
    body: tableData,
    foot: [['', '', 'TOTAL', formatAmount(totalAmount)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      halign: 'center',
      valign: 'middle',
      cellPadding: 3.6,
      textColor: C.ink,
      lineColor: C.line,
      lineWidth: { top: 0, bottom: 0.2, left: 0, right: 0 },
    },
    headStyles: {
      fillColor: C.navy,
      textColor: C.gold,
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 4,
      lineWidth: 0,
    },
    footStyles: {
      fillColor: C.redSoft,
      textColor: C.red,
      fontStyle: 'bold',
      fontSize: 10,
      cellPadding: 4,
      lineWidth: 0,
    },
    columnStyles: {
      0: { cellWidth: 12, textColor: C.grey },
      1: { cellWidth: 40, fontStyle: 'bold' },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 42, fontStyle: 'bold' },
    },
    margin: { left: margin, right: margin, bottom: 18 },
  };

  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(tableOptions);
  else if (typeof autoTable === 'function') autoTable(doc, tableOptions);

  const finalY = (doc as any).lastAutoTable?.finalY || y + 40;
  const contentWidth = pageWidth - margin * 2;
  let sectionY = finalY + 9;

  if (notes?.trim()) {
    sectionY = drawNotesBox(doc, sectionY, margin, contentWidth, notes) + 6;
  }

  // signatures sit at the bottom of the page (a new page when the content leaves no room)
  drawSignatures(doc, signers, { y: sectionY, margin, bottom: true, footer: 18 });

  // footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...C.line);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.grey);
    doc.text(`Page ${i} of ${pages}`, pageWidth - margin, pageHeight - 7.5, { align: 'right' });
  }

  const filenameBase = invoices.length === 1
    ? `Cancel_Invoice_${(invoices[0].invoiceId || 'Invoice').replace(/\s+/g, '_')}`
    : `Cancel_Invoices_${formatDate(cancelDate).replace(/\//g, '-')}`;

  if (action === 'print') {
    printPdfInSameTab(doc);
  } else {
    saveTrackedPdf(doc, `${filenameBase}.pdf`);
  }
  return true;
}
