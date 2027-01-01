'use client';

// ROI — one-page SUMMARY for a salesperson (all his customers in one table).

import { addArabicFont } from '@/app/Components/Pdf/Shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { MonthLabel, bySalespersonThenCustomer } from '../Utils/RoiCalc';
import type { RoiResult } from '../Utils/Types';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';
import { drawPdfHeader } from '@/app/Components/Pdf/PdfHeader';

type RGB = [number, number, number];
const INK: RGB = [15, 23, 42];
const TEXT: RGB = [51, 65, 85];
const GOLD: RGB = [212, 175, 55];
const GOLD_SOFT: RGB = [253, 246, 220];
const GOLD_DARK: RGB = [184, 134, 11];
const MUTED: RGB = [100, 116, 139];
const GREEN: RGB = [5, 150, 105];
const AMBER: RGB = [217, 119, 6];
const RED: RGB = [220, 38, 38];
const SOFT: RGB = [248, 250, 252];
const LINE: RGB = [226, 232, 240];

const money = (n: number) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v: number | null) => (v === null || !Number.isFinite(v) ? '-' : `${v.toFixed(1)}%`);

export async function ExportRoiSummary(
  results: RoiResult[],
  opts: { title: string; subtitle?: string; fileName?: string },
): Promise<void> {
  if (!results.length) return;
  const signers = await pickSignatures('roi-summary', { title: 'ROI Summary' });
  if (!signers) return; // cancelled
  const jsPDF = (await import('jspdf')).default;
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const doc: any = new jsPDF('l', 'mm', 'a4');
  let hasArabic = true;
  try {
    await addArabicFont(doc);
  } catch {
    hasArabic = false;
  }
  const AR = /[؀-ۿ]/;
  const shape = (t: string) => {
    if (!hasArabic || !AR.test(t)) return t;
    try {
      return typeof doc.processArabic === 'function' ? doc.processArabic(t) : t;
    } catch {
      return t;
    }
  };

  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const rows = [...results].sort(bySalespersonThenCustomer);

  drawPdfHeader(doc, 'ROI Support Summary', { details: [shape(opts.title)] });

  const sum = (f: (r: RoiResult) => number) => rows.reduce((a, r) => a + f(r), 0);
  // sales of the SAME month as the support (support of October → sales of October), with its GRV % and ROI %
  const prevMonths = Array.from(new Set(rows.map((r) => r.prevMonth.label || r.prevMonth.month).filter(Boolean)));
  const prevLabel = prevMonths.length === 1 ? (rows[0].prevMonth.label || MonthLabel(prevMonths[0])) : 'Selected Months';
  const mixedMonths = new Set(rows.map((r) => r.support.endMonth)).size > 1;
  const mixedPeople = new Set(rows.map((r) => r.support.salespersonName)).size > 1;
  const gross = sum((r) => r.prevMonth.gross);
  const returns = sum((r) => r.prevMonth.returns);
  const salesNet = sum((r) => r.prevMonth.net);
  const gpKnown = rows.some((r) => r.prevMonth.profit !== null);
  const gpTotal = gpKnown ? sum((r) => r.prevMonth.profit || 0) : null;
  const totalSupport = sum((r) => r.totalSupport);
  // ROI % = the support amount as a percentage of the net sales
  const totalRoi = salesNet > 0 ? (totalSupport / salesNet) * 100 : null;

  // ── three summary cards ──
  const cards: [string, string, RGB][] = [
    ['Outlets', String(new Set(rows.map((r) => r.support.customerId)).size), INK],
    ['Total support (AED)', money(sum((r) => r.totalSupport)), GOLD_DARK],
    [`Net sales - ${prevLabel}`, money(salesNet), INK],
  ];
  const gap = 5;
  const cw = (W - M * 2 - gap * 2) / 3;
  cards.forEach(([label, value, color], i) => {
    const x = M + i * (cw + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, 31, cw, 17, 2.5, 2.5, 'FD');
    doc.setFillColor(...(i === 1 ? GOLD : INK));
    doc.roundedRect(x, 31, cw, 1.5, 0.7, 0.7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...MUTED);
    doc.text(label.toUpperCase(), x + 4, 37.5);
    doc.setFontSize(13);
    doc.setTextColor(...color);
    doc.text(value, x + 4, 44.5);
  });

  const body = rows.map((r, i) => [
    String(i + 1),
    [
      shape(r.support.customerName),
      [mixedPeople ? shape(r.support.salespersonName) : '', mixedMonths ? MonthLabel(r.support.endMonth) : ''].filter(Boolean).join('  ·  '),
    ].filter(Boolean).join('\n'),
    money(r.totalSupport),
    money(r.prevMonth.net),
    r.prevMonth.profit === null ? '-' : money(r.prevMonth.profit),
    r.prevMonth.profit === null || r.prevMonth.net <= 0 ? '-' : pct((r.prevMonth.profit / r.prevMonth.net) * 100),
    money(r.prevMonth.returns),
    pct(r.prevMonth.returnRate),
    pct(r.prevMonth.roiPct),
  ]);

  autoTable(doc, {
    startY: 54,
    theme: 'plain',
    margin: { left: M, right: M, top: M, bottom: 14 }, // top: continuation pages only (no header there)
    head: [['#', 'Customer', 'Support', `Net Sales (${prevLabel})`, 'GP', 'GP %', 'GRV Amount', 'GRV %', 'ROI %']],
    body,
    foot: [[
      '',
      `Total (${rows.length})`,
      money(sum((r) => r.totalSupport)),
      money(salesNet),
      gpTotal === null ? '-' : money(gpTotal),
      gpTotal === null || salesNet <= 0 ? '-' : pct((gpTotal / salesNet) * 100),
      money(returns),
      pct(gross > 0 ? (returns / gross) * 100 : null),
      pct(totalRoi),
    ]],
    showFoot: 'lastPage',
    styles: { fontSize: 8, cellPadding: 2, textColor: TEXT, halign: 'center', valign: 'middle', lineWidth: 0 },
    headStyles: { fillColor: INK, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5, halign: 'center', cellPadding: 3 },
    alternateRowStyles: { fillColor: SOFT },
    footStyles: { fillColor: GOLD_SOFT, textColor: INK, fontStyle: 'bold', fontSize: 8.5, halign: 'center', cellPadding: 3 },
    columnStyles: {
      0: { cellWidth: 12 },
      1: { fontStyle: 'bold', textColor: INK },
      2: { fontStyle: 'bold', textColor: GOLD_DARK },
      3: { fontStyle: 'bold', textColor: INK },
    },
    didParseCell: (d: any) => {
      if (d.section === 'body') {
        d.cell.styles.lineWidth = { bottom: 0.15 };
        d.cell.styles.lineColor = LINE;
        const r = rows[d.row.index];
        if (d.column.index === 7 && r.prevMonth.returnRate !== null) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.textColor = r.prevMonth.returnRate >= 25 ? RED : r.prevMonth.returnRate >= 10 ? AMBER : GREEN;
        }
        if (d.column.index === 8 && r.prevMonth.roiPct !== null) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.textColor = r.prevMonth.roiPct > 10 ? AMBER : GREEN; // same 10% limit as the support assessment
        }
        if (d.column.index === 1 && hasArabic && AR.test(r.support.customerName)) d.cell.styles.font = 'Amiri';
      }
    },
  });

  // signatures: the people chosen when exporting (bottom of the last page)
  const H = doc.internal.pageSize.getHeight();
  drawSignatures(doc, signers, { y: doc.lastAutoTable.finalY, margin: M, bottom: true, heading: 'Approvals', footer: 12 });

  // page numbers
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(M, H - 9, W - M, H - 9);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(`Page ${p} of ${pages}`, W - M, H - 5, { align: 'right' });
  }

  const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').trim();
  saveTrackedPdf(doc, `${safe(opts.fileName || 'ROI_Summary')}.pdf`);
}
