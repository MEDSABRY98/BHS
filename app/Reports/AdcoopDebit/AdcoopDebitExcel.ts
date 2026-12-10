'use client';

import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';
import { shortDate, type AdcoopReport } from './AdcoopDebitData';

export async function generateAdcoopExcel(r: AdcoopReport) {
  const rows: Record<string, unknown>[] = r.lines.map((l) => ({ Customer: l.customer, 'Invoice Date': shortDate(l.date), 'Invoice No': l.number, 'Open Amount': l.open }));
  rows.push({ Customer: '', 'Invoice Date': '', 'Invoice No': 'TOTAL', 'Open Amount': r.total });
  await exportStyledExcel(rows, `Adcoop_Open_Debit_${r.from}_to_${r.to}`, { sheetName: 'Adcoop Open Debit', columnWidth: 30, numericColumns: ['Open Amount'] });
}
