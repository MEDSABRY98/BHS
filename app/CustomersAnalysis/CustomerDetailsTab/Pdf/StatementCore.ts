// Customer statement of account — the drawing, shared by the browser (StatementUtils.ts)
// and the server (Mail Center attachments). No browser-only code here.

import { getInvoiceType } from '@/app/CustomersAnalysis/Utils/InvoiceType';
import { sortInvoicesByDateThenNumber } from '@/app/CustomersAnalysis/CustomerDetailsTab/Utils';
import { STATEMENT_LOGO, STATEMENT_LOGO_RATIO } from '@/app/SuppliersAnalysis/SuppliersTab/Statement/StatementLogo';
import { amountInWords } from '@/app/Components/Pdf/AmountInWords';
import { enableArabicBidi } from '@/app/Components/Pdf/Bidi';

export type StatementInvoice = { date: string; number: string; debit: number; credit: number; netDebt: number; customerName?: string };

/** A group statement: its own title, the customers' names on top and a Customer column (landscape page). */
export type StatementGroup = { title: string; customers: string[] };

// White header closed by an orange line, navy text (the supplier statement is the green one)
type RGB = [number, number, number];
const NAVY: RGB = [17, 29, 54];
const ORANGE: RGB = [232, 84, 30];
const INK: RGB = [33, 38, 50];
const MUTED: RGB = [128, 135, 150];
const LINE: RGB = [232, 234, 240];
const TINT: RGB = [238, 241, 248]; // the month rows
const WHITE: RGB = [255, 255, 255];
const SOFT: RGB = [170, 180, 204];

const EMAIL = 'finance@swiftline.ae';
const COMPANY = 'Al Marai Al Arabia Trading  |  Sole Proprietorship L.L.C';
const M = 14;

const fmt = (n: number) => (Math.abs(n) < 0.005 ? 0 : n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sum = (list: StatementInvoice[], key: 'debit' | 'credit' | 'netDebt') => list.reduce((s, r) => s + r[key], 0);
const day = (d: Date) => `${String(d.getDate()).padStart(2, '0')}-${d.toLocaleDateString('en-US', { month: 'short' })}-${d.getFullYear()}`;
const monthName = (value: string) => {
  const d = new Date(value);
  return value && !isNaN(d.getTime()) ? `${d.toLocaleDateString('en-US', { month: 'long' })} ${d.getFullYear()}` : 'No date';
};

function generateTableData(invoices: any[], shortenInvoiceNumbers: boolean) {
  return invoices.map((inv) => {
    let dateStr = '';
    if (inv.date) {
      const date = new Date(inv.date);
      if (!isNaN(date.getTime())) {
        dateStr = `${date.getDate().toString().padStart(2, '0')}-${date.toLocaleDateString('en-US', { month: 'short' })}-${date.getFullYear()}`;
      }
    }
    const num = (inv.number || '').trim().toUpperCase();
    const isSpecialType = num.startsWith('BIL') || num.startsWith('JV');
    let type = isSpecialType ? '-' : getInvoiceType(inv);
    if (!isSpecialType && inv.date) {
      const year = new Date(inv.date).getFullYear();
      if (!isNaN(year)) {
        type = `${type} ${year}`;
      }
    }
    
    let invoiceNumber = inv.number || '';
    if (shortenInvoiceNumbers && invoiceNumber) {
      if (invoiceNumber.startsWith('BHS-')) {
        const parts = invoiceNumber.split('-');
        if (parts.length >= 3) {
          invoiceNumber = parts[2].split(' ')[0];
        } else {
          invoiceNumber = invoiceNumber.split(' ')[0];
        }
      } else {
        invoiceNumber = invoiceNumber.split(' ')[0];
      }
    }
    return [
      dateStr,
      type,
      invoiceNumber,
      inv.debit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      inv.credit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      inv.netDebt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    ];
  });
}

/** Writes text, shrinking it until it fits the width. */
function fitText(doc: any, text: string, x: number, y: number, maxWidth: number, size: number, options?: any) {
  let s = size;
  doc.setFontSize(s);
  while (s > 6 && doc.getTextWidth(text) > maxWidth) doc.setFontSize((s -= 0.5));
  doc.text(text, x, y, options);
}

function write(doc: any, text: string, x: number, y: number, color: RGB, size: number, style: 'normal' | 'bold' = 'normal', options?: any) {
  doc.setFont('helvetica', style);
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text(text, x, y, options);
}

function drawBand(doc: any, height: number, pageWidth: number) {
  doc.setFillColor(...ORANGE);
  doc.rect(0, height, pageWidth, 1, 'F');
}

function drawHeader(doc: any, customerName: string, invoices: StatementInvoice[], pageWidth: number, group?: StatementGroup) {
  const right = pageWidth - M;

  drawBand(doc, 29, pageWidth);
  const logoW = 58;
  doc.addImage(STATEMENT_LOGO, 'PNG', M, 14.5 - logoW / STATEMENT_LOGO_RATIO / 2, logoW, logoW / STATEMENT_LOGO_RATIO, 'logo', 'FAST');
  // the title is centred over the company name
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const titleCenter = right - doc.getTextWidth(COMPANY) / 2;
  write(doc, group?.title || 'SOA Customer', titleCenter, 14.5, NAVY, 18, 'bold', { align: 'center' });
  write(doc, COMPANY, titleCenter, 21, MUTED, 8.5, 'normal', { align: 'center' });

  // the customer's name has a line of its own, the figures sit in one row under it
  const center = pageWidth / 2;
  const width = pageWidth - M * 2;
  const total = sum(invoices, 'debit') - sum(invoices, 'credit');
  doc.setFont('Amiri', 'normal');
  doc.setTextColor(...NAVY);
  // a group may have many names: they wrap, and everything under them moves down
  let extra = 0;
  if (group && group.customers.length > 1) {
    doc.setFontSize(13);
    const lines: string[] = doc.splitTextToSize(group.customers.join('  •  '), width);
    const shown = lines.slice(0, 4);
    if (lines.length > 4) shown[3] = `${shown[3]} ...`;
    shown.forEach((line, i) => doc.text(line, center, 41 + i * 6, { align: 'center' }));
    extra = (shown.length - 1) * 6 - 2;
  } else fitText(doc, group?.customers[0] || customerName, center, 43, width, 20, { align: 'center' });

  const today = day(new Date());
  const lastDated = [...invoices].reverse().find((i) => i.date && !isNaN(new Date(i.date).getTime()));
  const asOf = lastDated ? day(new Date(lastDated.date)) : today;
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.3);
  doc.line(M, 49 + extra, right, 49 + extra);
  doc.line(M, 66 + extra, right, 66 + extra);

  const column = width / 3;
  [['Statement date', today], ['Balance as of', asOf], [total < -0.005 ? 'Credit balance' : 'Total due', `AED ${fmt(Math.abs(total))}`]].forEach(([name, value], i) => {
    const x = M + column * i + column / 2;
    const due = i === 2;
    if (i) doc.line(M + column * i, 52 + extra, M + column * i, 63 + extra);
    write(doc, name, x, 55 + extra, MUTED, 8, 'normal', { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...(due ? ORANGE : INK));
    fitText(doc, value, x, 62 + extra, column - 6, due ? 16 : 11, { align: 'center' });
  });

  return 71 + extra;
}

/** Slim header repeated on the following pages of the same customer. */
function drawRunningHeader(doc: any, customerName: string, pageWidth: number) {
  drawBand(doc, 17, pageWidth);
  const logoW = 36;
  doc.addImage(STATEMENT_LOGO, 'PNG', M, 8.5 - logoW / STATEMENT_LOGO_RATIO / 2, logoW, logoW / STATEMENT_LOGO_RATIO, 'logo', 'FAST');
  doc.setFont('Amiri', 'normal');
  doc.setTextColor(...NAVY);
  fitText(doc, customerName, pageWidth - M, 10.5, 110, 12, { align: 'right' });
}

function drawClosing(doc: any, customerName: string, invoices: StatementInvoice[], startY: number, pageWidth: number) {
  const right = pageWidth - M;
  const debit = sum(invoices, 'debit');
  const credit = sum(invoices, 'credit');
  const total = debit - credit;
  let y = startY + 8;
  if (y + 34 > doc.internal.pageSize.getHeight() - 18) {
    doc.addPage();
    drawRunningHeader(doc, customerName, pageWidth);
    y = 28;
  }

  // totals on the right, the amount in words on the left
  const boxX = right - 76;
  [['Total debit', fmt(debit)], ['Total credit', fmt(credit)]].forEach(([name, value], i) => {
    write(doc, name, boxX + 5, y + 4 + i * 6.5, MUTED, 8.5);
    write(doc, value, right - 5, y + 4 + i * 6.5, INK, 9.5, 'bold', { align: 'right' });
  });
  doc.setFillColor(...NAVY);
  doc.roundedRect(boxX, y + 14, 76, 13, 2, 2, 'F');
  write(doc, total < -0.005 ? 'Credit balance' : 'Total due', boxX + 5, y + 22, SOFT, 8.5);
  write(doc, `AED ${fmt(Math.abs(total))}`, right - 5, y + 22.5, WHITE, 13, 'bold', { align: 'right' });

  write(doc, 'Amount in words', M, y + 4, MUTED, 8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text(doc.splitTextToSize(amountInWords(total), boxX - M - 8), M, y + 10);
  write(doc, `Queries: ${EMAIL}`, M, y + 26, MUTED, 8.5);
}

/** Draws one customer's statement, starting on the current (empty) page. */
export function drawAccountStatement(doc: any, autoTable: any, customerName: string, invoices: StatementInvoice[], shortenInvoiceNumbers: boolean, group?: StatementGroup) {
  const sorted = sortInvoicesByDateThenNumber(invoices);
  const pageWidth = doc.internal.pageSize.getWidth();
  const startY = drawHeader(doc, customerName, sorted, pageWidth, group);

  // each month opens with its name and net, as a quiet heading
  const body: any[] = [];
  const kinds: ('row' | 'month')[] = [];
  const cells = generateTableData(sorted, shortenInvoiceNumbers).map((row) => row.map((c) => (c === '0.00' ? '-' : c)));
  let month = '';
  sorted.forEach((inv, i) => {
    const name = monthName(inv.date);
    if (name !== month) {
      month = name;
      const inMonth = sorted.filter((x) => monthName(x.date) === name);
      body.push([
        { content: name, colSpan: group ? 6 : 5, styles: { halign: 'left' } },
        { content: fmt(sum(inMonth, 'netDebt')) },
      ]);
      kinds.push('month');
    }
    body.push(group ? [inv.customerName || '', ...cells[i]] : cells[i]);
    kinds.push('row');
  });

  const options = {
    startY,
    margin: { left: M, right: M, top: 26, bottom: 18 },
    head: [[...(group ? ['Customer'] : []), 'Date', 'Type', 'Number', 'Debit', 'Credit', 'Net debit']],
    body,
    theme: 'plain' as const,
    rowPageBreak: 'avoid' as const,
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      textColor: INK,
      valign: 'middle',
      halign: 'center',
      cellPadding: { top: 2.5, bottom: 2.5, left: 1.5, right: 1.5 },
      lineColor: LINE,
      lineWidth: { top: 0, bottom: 0.2, left: 0, right: 0 },
    },
    headStyles: { textColor: MUTED, fontStyle: 'normal', fontSize: 8, lineColor: NAVY, lineWidth: { top: 0, bottom: 0.4, left: 0, right: 0 } },
    columnStyles: Object.fromEntries(
      [
        ...(group ? [{ cellWidth: 75, font: 'Amiri' }] : []),
        { cellWidth: 25 },
        { cellWidth: 28, textColor: MUTED },
        { font: 'Amiri' },
        { cellWidth: 27 },
        { cellWidth: 27, textColor: ORANGE },
        { cellWidth: 29, fontStyle: 'bold' },
      ].map((style, i) => [i, style]),
    ) as any,
    didParseCell: (data: any) => {
      if (data.section === 'head') return;
      if (data.cell.raw === '-') data.cell.styles.textColor = SOFT;
      if (kinds[data.row.index] !== 'month') return;
      data.cell.styles.font = 'helvetica';
      data.cell.styles.fontStyle = 'bold';
      data.cell.styles.fontSize = 9.5;
      data.cell.styles.textColor = NAVY;
      data.cell.styles.fillColor = TINT;
      data.cell.styles.lineColor = NAVY;
      data.cell.styles.lineWidth = { top: 0, bottom: 0.2, left: 0, right: 0 };
      data.cell.styles.cellPadding = { top: 3, bottom: 3, left: 3, right: 1.5 };
    },
    willDrawPage: (data: any) => {
      if (data.pageNumber > 1) drawRunningHeader(doc, customerName, pageWidth);
    },
  };

  if (typeof doc.autoTable === 'function') doc.autoTable(options);
  else autoTable(doc, options as any);

  const finalY = doc.lastAutoTable?.finalY || startY + 10;
  drawClosing(doc, customerName, sorted, finalY, pageWidth);
}

export function addPageNumbers(doc: any) {
  const total = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.3);
    doc.line(M, h - 13, pageWidth - M, h - 13);
    write(doc, 'This is a computer-generated statement and does not require a signature.', M, h - 8, MUTED, 7);
    write(doc, `Page ${i} of ${total}`, pageWidth - M, h - 8, MUTED, 7, 'normal', { align: 'right' });
  }
}

/** Builds the full statement into a new jsPDF document (addFont puts the Arabic font in). */
export async function buildAccountStatementDoc(
  customerName: string,
  invoices: StatementInvoice[],
  shortenInvoiceNumbers: boolean,
  addFont: (doc: any) => Promise<void>,
) {
  const jsPDF = (await import('jspdf')).default;
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const doc: any = new jsPDF('p', 'mm', 'a4');
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  doc.setProperties({ title: `Statement_${customerName}` });
  await addFont(doc);

  drawAccountStatement(doc, autoTable, customerName, invoices, shortenInvoiceNumbers);
  addPageNumbers(doc);
  return doc;
}
