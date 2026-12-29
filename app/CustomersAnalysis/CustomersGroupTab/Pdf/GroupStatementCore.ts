// Customers group statement (landscape, with a Customer column). Same design as the customer statement;
// shared by the browser (GroupStatementUtils.ts) and the server (Mail Center group attachment).

import { addPageNumbers, drawAccountStatement } from '@/app/CustomersAnalysis/CustomerDetailsTab/Pdf/StatementCore';
import { enableArabicBidi } from '@/app/Components/Pdf/Bidi';

export type GroupStatementInvoice = { customerName: string; date: string; number: string; debit: number; credit: number; difference: number };

/** Builds the group statement into a new landscape jsPDF document (addFont puts the Arabic font in). */
export async function buildGroupStatementDoc(
  statementTitle: string,
  groupCustomers: string[],
  invoices: GroupStatementInvoice[] | any[],
  addFont: (doc: any) => Promise<void>,
) {
  const jsPDF = (await import('jspdf')).default;
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const doc: any = new jsPDF('l', 'mm', 'a4');
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  doc.setProperties({ title: statementTitle });
  await addFont(doc);

  const rows = (invoices as GroupStatementInvoice[]).map((r) => ({
    customerName: r.customerName,
    date: r.date,
    number: r.number || '',
    debit: r.debit || 0,
    credit: r.credit || 0,
    netDebt: r.difference || 0,
  }));
  drawAccountStatement(doc, autoTable, statementTitle, rows, true, { title: statementTitle, customers: groupCustomers });
  addPageNumbers(doc);
  return doc;
}
