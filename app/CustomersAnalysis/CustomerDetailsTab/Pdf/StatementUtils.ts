'use client';

import { addArabicFont } from '@/app/Components/Pdf/Shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { addPageNumbers, buildAccountStatementDoc, drawAccountStatement } from './StatementCore';
import { enableArabicBidi } from '@/app/Components/Pdf/Bidi';

// The drawing lives in StatementCore.ts (also used on the server by Mail Center).

export async function generateAccountStatementPDF(
  customerName: string,
  invoices: Array<{
    date: string;
    number: string;
    debit: number;
    credit: number;
    netDebt: number;
  }>,
  returnBlob: boolean = false,
  _monthsLabel: string = 'All Months',
  shortenInvoiceNumbers: boolean = true
) {
  const doc = await buildAccountStatementDoc(customerName, invoices, shortenInvoiceNumbers, addArabicFont);
  if (returnBlob) return doc.output('blob');
  saveTrackedPdf(doc, `${customerName}_Statement.pdf`);
}

export async function generateBulkCustomerStatementsPDF(
  statements: Array<{
    customerName: string;
    invoices: Array<{
      date: string;
      number: string;
      debit: number;
      credit: number;
      netDebt: number;
    }>
  }>,
  shortenInvoiceNumbers: boolean = true,
  monthsLabel?: string
) {
  const jsPDFModule = await import('jspdf');
  const jsPDF = jsPDFModule.default;
  const autoTableModule = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const doc = new jsPDF('p', 'mm', 'a4');
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  doc.setProperties({ title: 'Bulk_Statements' });
  await addArabicFont(doc);

  statements.forEach(({ customerName, invoices }, i) => {
    if (i > 0) doc.addPage();
    drawAccountStatement(doc, autoTable, customerName, invoices, shortenInvoiceNumbers);
  });
  addPageNumbers(doc);

  return doc.output('blob');
}
