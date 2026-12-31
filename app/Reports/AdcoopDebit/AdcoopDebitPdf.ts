'use client';

// Adcoop open debit PDF (portrait, navy/gold like the forms): every customer's open invoices in one list, oldest first (customer name in the first column), one total at the end.

import jsPDF from 'jspdf';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { shortDate, type AdcoopReport } from './AdcoopDebitData';
import { prepareArabicDoc } from '@/app/Components/Pdf/Shared';
import { drawPdfHeader, drawPdfRunningHeader } from '@/app/Components/Pdf/PdfHeader';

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


  drawPdfHeader(doc, 'Adcoop Open Debit', {
    details: [`Invoices from ${shortDate(r.from)} to ${shortDate(r.to)}`],
    company: company === 'AL MARAI AL ARABIA TRADING SPC LLC' ? undefined : company,
  });

  const body: any[] = r.lines.map((l) => [l.customer, shortDate(l.date), l.number || '-', money(l.open)]);

  const options: any = {
    startY: 36,
    margin: { left: M, right: M, top: 24, bottom: 16 },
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
      if (d.pageNumber > 1) drawPdfRunningHeader(doc, 'Adcoop Open Debit');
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
