'use client';

// Make Statement tab: the statement of an uploaded sheet, in the same design as the customer statement.

import { addArabicFont } from '@/app/Components/Pdf/Shared';
import { buildAccountStatementDoc } from '@/app/CustomersAnalysis/CustomerDetailsTab/Pdf/StatementCore';
import { parseDate } from '@/app/CustomersAnalysis/CustomersTab/CstomersUtils';

export async function generateStatementPDF(customerName: string, rows: any[]): Promise<Blob> {
  const invoices = rows.map((row) => {
    const debit = Number(row.DEBIT) || 0;
    const credit = Number(row.CREDIT) || 0;
    // the sheet writes dd/mm/yyyy
    const date = parseDate(row.DATE);
    const iso = date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : '';
    return { date: iso, number: String(row.NUMBER || ''), debit, credit, netDebt: debit - credit };
  });
  const doc = await buildAccountStatementDoc(customerName, invoices, true, addArabicFont);
  return doc.output('blob');
}
