'use client';

// Adcoop open debit PDF (portrait, navy/gold like the forms): every customer's open invoices in one list, oldest first (customer name in the first column), one total at the end.

import jsPDF from 'jspdf';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { shortDate, type AdcoopReport } from './AdcoopDebitData';
import { prepareArabicDoc } from '@/app/Components/Pdf/shared';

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
const money = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function generateAdcoopPdf(r: AdcoopReport, company = 'AL MARAI AL ARABIA TRADING SPC LLC') {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await prepareArabicDoc(doc); // Arabic font + order
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;
  const W = 210;
  const M = 14;
  doc.setProperties({ title: `Adcoop Open Debit — ${r.from} to ${r.to}`, author: company });

  const hairline = () => {
    doc.setFillColor(...C.navy);
    doc.rect(0, 0, W, 5, 'F');
    doc.setFillColor(...C.accent);
    doc.rect(0, 5, W, 0.6, 'F');
  };
  hairline();
  doc.setFillColor(...C.navy);
  doc.roundedRect(M, 13, 15, 15, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...C.accent);
  doc.text('AM', M + 7.5, 22.3, { align: 'center' });
  doc.setTextColor(...C.navy);
  doc.setFontSize(12.5);
  doc.text(company.slice(0, 40), M + 19, 19, { charSpace: 0.3 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...C.grey);
  doc.text('Reports  ·  Adcoop Open Debit', M + 19, 24.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...C.navy);
  doc.text('OPEN DEBIT', W - M, 19, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.grey);
  doc.text(`Invoices from ${shortDate(r.from)} to ${shortDate(r.to)}`, W - M, 24.5, { align: 'right' });

  const body: any[] = r.lines.map((l) => [l.customer, shortDate(l.date), l.number || '-', money(l.open)]);

  const options: any = {
    startY: 36,
    margin: { left: M, right: M, top: 18, bottom: 16 },
    head: [['CUSTOMER', 'INVOICE DATE', 'INVOICE NO', 'OPEN AMOUNT (AED)']],
    body,
    foot: [[{ content: 'TOTAL', colSpan: 3, styles: { halign: 'right' } }, money(r.total)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9.5, halign: 'center', valign: 'middle', cellPadding: 2.8, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 10, lineWidth: 0 },
    columnStyles: { 0: { halign: 'left', fontStyle: 'bold' }, 1: { cellWidth: 28 }, 2: { cellWidth: 34 }, 3: { cellWidth: 38, fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if (data.section === 'body') data.cell.styles.fillColor = data.row.index % 2 === 1 ? C.soft : C.white;
    },
    didDrawPage: (d: any) => {
      if (d.pageNumber > 1) hairline();
    },
  };
  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(options);
  else autoTable(doc, options);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.grey);
    doc.text(`Page ${i} of ${pages}`, W - M, 290, { align: 'right' });
  }
  saveTrackedPdf(doc, `Adcoop_Open_Debit_${r.from}_to_${r.to}.pdf`);
}
