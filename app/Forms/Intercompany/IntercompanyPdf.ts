'use client';

// Intercompany Reconciliation form — the analysis PDF (same look as the old Intercompany module).

import { addArabicFont } from '@/app/Components/Pdf/shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { formatAmount, formatDate, normalizeLines, round2, type IntercompanyLine } from './IntercompanyTypes';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';

const COLORS = {
  gold: [184, 134, 11] as [number, number, number],
  goldLight: [244, 233, 216] as [number, number, number],
  black: [26, 26, 26] as [number, number, number],
  gray: [107, 107, 107] as [number, number, number],
  lightGray: [245, 245, 245] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
  border: [217, 217, 217] as [number, number, number],
  amber: [180, 83, 9] as [number, number, number],
  amberBg: [254, 243, 199] as [number, number, number],
  green: [4, 120, 87] as [number, number, number],
  red: [190, 18, 60] as [number, number, number],
  redSoft: [254, 226, 226] as [number, number, number],
};

export interface IntercompanyPdfOptions {
  dateFrom?: string;
  dateTo?: string;
  /** Debit Notes / Credit Notes modules: one AMOUNT column (no debit / credit split) and the note type shown in the header */
  noteType?: 'Debit Notes' | 'Credit Notes';
}

function drawHeader(doc: any, rows: IntercompanyLine[], opts: IntercompanyPdfOptions, margin: number, pageWidth: number): number {
  const contentWidth = pageWidth - margin * 2;
  let y = 12;

  doc.setDrawColor(...COLORS.gold);
  doc.setLineWidth(0.7);
  doc.line(margin, y, margin + contentWidth, y);
  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(opts.noteType ? 14 : 20);
  doc.setTextColor(...COLORS.black);
  doc.text('INTERCOMPANY RECONCILIATION', margin, y);
  if (opts.noteType) {
    const w = doc.getTextWidth('INTERCOMPANY RECONCILIATION');
    doc.setTextColor(...COLORS.gold);
    doc.text(`  -  ${opts.noteType.toUpperCase()}`, margin + w, y);
  }
  const titleY = y;
  y += 6;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLORS.gray);
  doc.text('ALMARAI ALARABIA TRADING', margin, y);

  // Same row, right side: PERIOD …
  const dates = rows.map((r) => r.ENTRY_DATE).sort();
  const from = opts.dateFrom || dates[0] || '';
  const to = opts.dateTo || dates[dates.length - 1] || '';
  const parts: [string, string][] = [
    ['PERIOD', from || to ? `${formatDate(from)}  to  ${formatDate(to)}` : '-'],
  ];
  let x = margin + contentWidth;
  const periodY = opts.noteType ? titleY : y;
  for (let k = parts.length - 1; k >= 0; k--) {
    const [label, value] = parts[k];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.black);
    doc.text(value, x, periodY, { align: 'right' });
    x -= doc.getTextWidth(value) + 2;
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.gray);
    doc.text(label, x, periodY, { align: 'right' });
    x -= doc.getTextWidth(label) + 8;
  }
  y += 6;
  if (opts.noteType) return y + 2; // Debit / Credit Notes modules: no totals boxes

  // Totals
  let debit = 0;
  let credit = 0;
  for (const r of rows) {
    debit += r.DEBIT;
    credit += r.CREDIT;
  }
  const boxes: [string, string, [number, number, number]][] = opts.noteType
    ? [['TOTAL AMOUNT', formatAmount(round2(debit + credit)), COLORS.black]]
    : [
    ['TOTAL DEBIT', formatAmount(round2(debit)), COLORS.green],
    ['TOTAL CREDIT', formatAmount(round2(credit)), COLORS.red],
    ['BALANCE', formatAmount(round2(debit - credit)), COLORS.black],
  ];
  const gap = 4;
  const boxW = boxes.length === 1 ? 70 : (contentWidth - gap * (boxes.length - 1)) / boxes.length;
  boxes.forEach(([label, value, color], i) => {
    const x = margin + i * (boxW + gap);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.3);
    doc.rect(x, y, boxW, 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.gray);
    doc.text(label, x + 4, y + 5.5);
    doc.setFontSize(12);
    doc.setTextColor(...color);
    doc.text(value, x + 4, y + 12);
  });
  return y + 15 + 6;
}

function addPageNumbers(doc: any, pageWidth: number, margin: number) {
  const total = doc.getNumberOfPages();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.gray);
    doc.text(`Page ${i} of ${total}`, pageWidth - margin, h - 7, { align: 'right' });
  }
}

export async function exportIntercompanyPdf(rawRows: IntercompanyLine[], opts: IntercompanyPdfOptions = {}) {
  const rows = normalizeLines(rawRows);
  const signers = await pickSignatures('intercompany', { title: 'Intercompany Reconciliation' });
  if (!signers) return; // cancelled

  const jsPDF = (await import('jspdf')).default;
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const doc = new jsPDF('l', 'mm', 'a4');
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  doc.setProperties({ title: 'Intercompany Reconciliation' });
  await addArabicFont(doc);

  const margin = 8;
  const pageWidth = doc.internal.pageSize.getWidth();
  const startY = drawHeader(doc, rows, opts, margin, pageWidth);

  const MISSING = 'MISSING';
  const single = !!opts.noteType; // Debit / Credit Notes modules: no ACCOUNT column
  const body = rows.map((r, i) => [
    String(i + 1),
    formatDate(r.ENTRY_DATE),
    ...(single ? [] : [r.ACCOUNT_NAME || '-']),
    r.REFERENCE || MISSING,
    r.LABEL || '-',
    ...(opts.noteType ? [formatAmount(r.DEBIT + r.CREDIT)] : [r.DEBIT ? formatAmount(r.DEBIT) : '-', r.CREDIT ? formatAmount(r.CREDIT) : '-']),
  ]);

  const totalDebit = round2(rows.reduce((s, r) => s + r.DEBIT, 0));
  const totalCredit = round2(rows.reduce((s, r) => s + r.CREDIT, 0));

  const tableOptions = {
    startY,
    margin: { left: margin, right: margin, bottom: 14 },
    head: [opts.noteType ? ['#', 'DATE', 'REFERENCE', 'LABEL', 'AMOUNT'] : ['#', 'DATE', 'ACCOUNT', 'REFERENCE', 'LABEL', 'DEBIT', 'CREDIT']],
    body,
    foot: [opts.noteType ? ['', '', '', 'TOTAL', formatAmount(round2(totalDebit + totalCredit))] : ['', '', '', '', 'TOTAL', formatAmount(totalDebit), formatAmount(totalCredit)]],
    showFoot: 'lastPage',
    theme: 'plain' as const,
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      valign: 'middle',
      halign: 'center',
      cellPadding: 2.4,
      lineColor: COLORS.border,
      lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 },
      overflow: 'linebreak',
    },
    headStyles: { fillColor: COLORS.black, textColor: COLORS.gold, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0 },
    footStyles: { fillColor: COLORS.black, textColor: COLORS.white, fontStyle: 'bold', fontSize: 9, lineWidth: 0 },
    columnStyles: single
      ? {
          0: { cellWidth: 10, textColor: COLORS.gray },
          1: { cellWidth: 24 },
          2: { cellWidth: 44, fontStyle: 'bold' },
          3: { font: 'Amiri' },
          4: { cellWidth: 36, textColor: COLORS.black, fontStyle: 'bold' },
        }
      : {
          0: { cellWidth: 10, textColor: COLORS.gray },
          1: { cellWidth: 22 },
          2: { cellWidth: 40, font: 'Amiri' },
          3: { cellWidth: 36, fontStyle: 'bold' },
          4: { font: 'Amiri' },
          5: { cellWidth: 28, textColor: COLORS.green, fontStyle: 'bold' },
          6: { cellWidth: 28, textColor: COLORS.red, fontStyle: 'bold' },
        },
    didParseCell: (data: any) => {
      if (data.section !== 'body') return;
      data.cell.styles.fillColor = data.row.index % 2 === 1 ? COLORS.lightGray : COLORS.white;
      if (data.column.index === (single ? 2 : 3) && data.cell.raw === MISSING) {
        data.cell.styles.textColor = COLORS.amber;
        data.cell.styles.fontSize = 7;
      }
    },
  };

  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(tableOptions);
  else if (typeof autoTable === 'function') autoTable(doc, tableOptions as any);

  drawSignatures(doc, signers, { y: (doc as any).lastAutoTable?.finalY ?? 0, margin, bottom: true, heading: 'Approvals', footer: 14 });
  addPageNumbers(doc, pageWidth, margin);
  saveTrackedPdf(doc, `Intercompany_Reconciliation${opts.noteType ? `_${opts.noteType.replace(' ', '_')}` : ''}_${opts.dateFrom ? opts.dateFrom.slice(0, 7) : new Date().toISOString().slice(0, 10)}.pdf`);
}
