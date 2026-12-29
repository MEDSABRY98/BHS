// Supplier statement of account — the drawing, shared by the browser (StatementPdf.ts)
// and the server (Mail Center attachments). No browser-only code here.

import { SupplierStatementRow, formatStatementDate } from './StatementData';
import { STATEMENT_LOGO, STATEMENT_LOGO_RATIO } from './StatementLogo';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';
import { amountInWords } from '@/app/Components/Pdf/amountInWords';

// Its own identity (the customers statement is gold/black): brand green + Swiftline orange
type RGB = [number, number, number];
const GREEN: RGB = [14, 68, 44];
const LEAF: RGB = [34, 139, 58];
const ORANGE: RGB = [232, 84, 30];
const INK: RGB = [28, 36, 32];
const MUTED: RGB = [112, 124, 117];
const MINT: RGB = [240, 246, 242];
const LINE: RGB = [224, 232, 227];
const WHITE: RGB = [255, 255, 255];
const PALE: RGB = [176, 208, 190];

const EMAIL = 'finance@swiftline.ae';
const M = 10;

const fmt = (n: number) => (Math.abs(n) < 0.005 ? 0 : n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sum = (rows: SupplierStatementRow[], key: 'debit' | 'credit' | 'net') => rows.reduce((s, r) => s + r[key], 0);
const monthName = (date: string) => {
  const [y, m] = date.split('-').map(Number);
  return y && m ? `${new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long' })} ${y}` : 'No date';
};

/** Writes text, shrinking it until it fits the width. */
function fitText(doc: any, text: string, x: number, y: number, maxWidth: number, size: number, options?: any) {
  let s = size;
  doc.setFontSize(s);
  while (s > 6 && doc.getTextWidth(text) > maxWidth) doc.setFontSize((s -= 0.5));
  doc.text(text, x, y, options);
}

function label(doc: any, text: string, x: number, y: number, color: RGB, size = 7.5, options?: any) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text(text, x, y, options);
}

function brandRule(doc: any, y: number, width: number) {
  doc.setFillColor(...GREEN);
  doc.rect(M, y, width * 0.78, 1.2, 'F');
  doc.setFillColor(...ORANGE);
  doc.rect(M + width * 0.78 + 1.5, y, width * 0.22 - 1.5, 1.2, 'F');
}

function drawHeader(doc: any, supplierName: string, rows: SupplierStatementRow[], pageWidth: number) {
  const width = pageWidth - M * 2;
  const right = pageWidth - M;

  const logoW = 72;
  doc.addImage(STATEMENT_LOGO, 'PNG', M, 8, logoW, logoW / STATEMENT_LOGO_RATIO, 'logo', 'FAST');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(...GREEN);
  doc.text('SOA Supplier', right, 20.5, { align: 'right' });

  brandRule(doc, 31, width);

  // ── the voucher: supplier on the left, the balance on a tear-off stub ──
  const top = 36;
  const h = 33;
  const stubX = M + width * 0.64;
  doc.setFillColor(...GREEN);
  doc.roundedRect(M, top, width, h, 4, 4, 'F');
  doc.setFillColor(...WHITE);
  doc.circle(stubX, top, 3, 'F');
  doc.circle(stubX, top + h, 3, 'F');
  doc.setDrawColor(...PALE);
  doc.setLineWidth(0.4);
  doc.setLineDashPattern([1.2, 1.4], 0);
  doc.line(stubX, top + 5, stubX, top + h - 5);
  doc.setLineDashPattern([], 0);

  const leftW = stubX - M - 12;
  label(doc, 'Prepared for', M + 6, top + 8, PALE);
  doc.setFont('Amiri', 'normal');
  doc.setTextColor(...WHITE);
  fitText(doc, supplierName, M + 6, top + 18, leftW, 18);

  const today = formatStatementDate(new Date());
  const lastDated = [...rows].reverse().find((r) => r.date);
  const asOf = lastDated ? formatStatementDate(lastDated.date) : today;
  [['Statement date', today], ['Balance as of', asOf]].forEach(([name, value], i) => {
    const x = M + 6 + i * (leftW / 3);
    label(doc, name, x, top + 25, PALE, 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...WHITE);
    doc.text(value, x, top + 29.5);
  });

  const total = sum(rows, 'net');
  const stubW = right - stubX;
  const center = stubX + stubW / 2;
  label(doc, total < -0.005 ? 'Balance in our favour (AED)' : 'Balance payable (AED)', center, top + 10, PALE, 8, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...WHITE);
  fitText(doc, fmt(Math.abs(total)), center, top + 22, stubW - 10, 24, { align: 'center' });
  doc.setFillColor(...ORANGE);
  doc.rect(center - 9, top + 26, 18, 1, 'F');

  return top + h + 6;
}

/** Small header repeated on the following pages. */
function drawRunningHeader(doc: any, supplierName: string, pageWidth: number) {
  const logoW = 40;
  doc.addImage(STATEMENT_LOGO, 'PNG', M, 6, logoW, logoW / STATEMENT_LOGO_RATIO, 'logo', 'FAST');
  doc.setFont('Amiri', 'normal');
  doc.setTextColor(...GREEN);
  fitText(doc, supplierName, pageWidth - M, 13, 110, 12, { align: 'right' });
  brandRule(doc, 19, pageWidth - M * 2);
}

function drawClosing(doc: any, total: number, startY: number, pageWidth: number) {
  const width = pageWidth - M * 2;
  let y = startY + 5;
  if (y + 30 > doc.internal.pageSize.getHeight() - 18) {
    doc.addPage();
    y = 26;
  }

  doc.setFillColor(...MINT);
  doc.roundedRect(M, y, width, 17, 2.5, 2.5, 'F');
  doc.setFillColor(...ORANGE);
  doc.rect(M, y + 3, 1.4, 11, 'F');
  label(doc, 'Closing balance in words', M + 7, y + 6.5, MUTED);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...GREEN);
  fitText(doc, amountInWords(total), M + 7, y + 12.5, width - 62, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`${total < -0.005 ? '-' : ''}AED ${fmt(Math.abs(total))}`, pageWidth - M - 5, y + 11, { align: 'right' });

  label(doc, `Queries: ${EMAIL}`, M, y + 24, MUTED, 8.5);
}

function addPageFooters(doc: any, pageWidth: number) {
  const total = doc.getNumberOfPages();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.3);
    doc.line(M, h - 13, pageWidth - M, h - 13);
    label(doc, 'This is a computer-generated statement and does not require a signature.', M, h - 8, MUTED, 7);
    label(doc, `Page ${i} of ${total}`, pageWidth - M, h - 8, MUTED, 7, { align: 'right' });
  }
}

/** Builds the statement into a new jsPDF document (addFont puts the Arabic font in). */
export async function buildSupplierStatementDoc(supplierName: string, rows: SupplierStatementRow[], addFont: (doc: any) => Promise<void>) {
  const jsPDF = (await import('jspdf')).default;
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const doc: any = new jsPDF('p', 'mm', 'a4');
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  doc.setProperties({ title: `Statement_${supplierName}` });
  await addFont(doc);

  const pageWidth = doc.internal.pageSize.getWidth();
  const startY = drawHeader(doc, supplierName, rows, pageWidth);

  // rows arrive sorted by date: a band opens each month, with that month's net
  const body: any[] = [];
  const kinds: (SupplierStatementRow | null)[] = []; // null = month band
  let month = '';
  rows.forEach((r) => {
    const name = monthName(r.date);
    if (name !== month) {
      month = name;
      const inMonth = rows.filter((x) => monthName(x.date) === name);
      body.push([
        { content: `${name}   (${inMonth.length})`, colSpan: 5, styles: { halign: 'left' } },
        { content: fmt(sum(inMonth, 'net')) },
      ]);
      kinds.push(null);
    }
    body.push([formatStatementDate(r.date), r.number, r.reference, r.debit ? fmt(r.debit) : '-', r.credit ? fmt(r.credit) : '-', fmt(r.net)]);
    kinds.push(r);
  });

  const tableOptions = {
    startY,
    margin: { left: M, right: M, top: 25, bottom: 18 },
    head: [['DATE', 'NUMBER', 'REFERENCE', 'DEBIT', 'CREDIT', 'NET']],
    body,
    theme: 'plain' as const,
    rowPageBreak: 'avoid' as const,
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      textColor: INK,
      valign: 'middle',
      halign: 'center',
      cellPadding: 2.6,
      lineColor: LINE,
      lineWidth: { top: 0, bottom: 0.25, left: 0, right: 0 },
    },
    headStyles: { textColor: GREEN, fontStyle: 'bold', fontSize: 8, lineColor: GREEN, lineWidth: { top: 0, bottom: 0.6, left: 0, right: 0 } },
    columnStyles: {
      0: { cellWidth: 27 },
      1: { font: 'Amiri', cellWidth: 40 },
      2: { font: 'Amiri' },
      3: { cellWidth: 26, textColor: LEAF },
      4: { cellWidth: 26 },
      5: { cellWidth: 30, fontStyle: 'bold' },
    },
    didParseCell: (data: any) => {
      if (data.section !== 'body' || kinds[data.row.index] !== null) return;
      data.cell.styles.font = 'helvetica';
      data.cell.styles.fontStyle = 'bold';
      data.cell.styles.fontSize = 8.5;
      data.cell.styles.fillColor = MINT;
      data.cell.styles.textColor = GREEN;
    },
    didDrawCell: (data: any) => {
      // orange dot = adds to what we owe, green dot = reduces it
      const row = data.section === 'body' ? kinds[data.row.index] : null;
      if (!row || data.column.index !== 0) return;
      doc.setFillColor(...(row.net > 0 ? ORANGE : LEAF));
      doc.circle(data.cell.x + 2.6, data.cell.y + data.cell.height / 2, 0.9, 'F');
    },
    willDrawPage: (data: any) => {
      if (data.pageNumber > 1) drawRunningHeader(doc, supplierName, pageWidth);
    },
  };

  if (typeof doc.autoTable === 'function') doc.autoTable(tableOptions);
  else if (typeof autoTable === 'function') autoTable(doc, tableOptions as any);

  const finalY = doc.lastAutoTable?.finalY || startY + 10;
  drawClosing(doc, sum(rows, 'net'), finalY, pageWidth);
  addPageFooters(doc, pageWidth);

  return doc;
}
