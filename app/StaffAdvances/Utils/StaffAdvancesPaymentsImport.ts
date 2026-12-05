'use client';

// Reads an Excel sheet of payments (one row = one payment for one employee) in the browser.
// Columns: Employee, Amount, and optionally Date and Note.

import { cellValue, norm, toIso } from './StaffAdvancesImport';

export interface ParsedPaymentRow {
  row: number;
  employee: string;
  date: string; // yyyy-mm-dd, or '' when the cell is empty
  dateBad: boolean;
  amount: number; // NaN when the cell is not a number
  note: string;
}

export async function readStaffAdvancePaymentsExcel(file: File): Promise<ParsedPaymentRow[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());

  for (const ws of wb.worksheets) {
    for (let r = 1; r <= Math.min(15, ws.rowCount); r++) {
      const heads = new Map<string, number>();
      ws.getRow(r).eachCell({ includeEmpty: false }, (cell, col) => heads.set(norm(cellValue(cell.value)), col));
      const cEmp = heads.get('employee');
      const cAmt = ['amount', 'payment', 'paid', 'deduction'].map((n) => heads.get(n)).find((c) => c !== undefined);
      if (cEmp === undefined || cAmt === undefined) continue;
      const cDate = ['date', 'payment date', 'pay date'].map((n) => heads.get(n)).find((c) => c !== undefined);
      const cNote = ['note', 'notes', 'description'].map((n) => heads.get(n)).find((c) => c !== undefined);

      const rows: ParsedPaymentRow[] = [];
      for (let i = r + 1; i <= ws.rowCount; i++) {
        const row = ws.getRow(i);
        const employee = String(cellValue(row.getCell(cEmp).value) ?? '').trim();
        const rawAmt = cellValue(row.getCell(cAmt).value);
        const rawDate = cDate ? cellValue(row.getCell(cDate).value) : '';
        const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === '';
        if (!employee && blank(rawAmt)) continue;
        if (norm(employee) === 'total') continue;
        const date = blank(rawDate) ? '' : toIso(rawDate);
        rows.push({
          row: i,
          employee,
          date,
          dateBad: !blank(rawDate) && !date,
          amount: blank(rawAmt) ? NaN : Number(String(rawAmt).replace(/,/g, '')),
          note: String(cNote ? cellValue(row.getCell(cNote).value) ?? '' : '').trim(),
        });
      }
      return rows;
    }
  }
  throw new Error('Could not find a table with Employee and Amount columns.');
}

export async function downloadStaffAdvancePaymentsTemplate() {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Payments', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Employee', key: 'employee', width: 38 },
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Amount', key: 'amount', width: 16 },
    { header: 'Note', key: 'note', width: 44 },
  ];
  const head = ws.getRow(1);
  head.height = 22;
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  ws.getColumn('date').numFmt = 'dd/mm/yyyy';
  ws.getColumn('amount').numFmt = '#,##0.00';

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Staff_Advances_Payments_Template.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
