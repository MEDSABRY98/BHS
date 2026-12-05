'use client';

// Reads an Excel sheet of staff advance lines (e.g. the Odoo "Open Lines Detail" export) in the browser.
// Header names are matched loosely: Employee / Date / Number|Reference / Keyword|Category / Description / Open Now|Amount|Original.

import { CATEGORIES, type AdvLineInput } from './StaffAdvancesTypes';

export const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function cellValue(v: any): any {
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in v) return v.result;
    if ('text' in v) return v.text;
    if ('richText' in v) return (v.richText || []).map((t: any) => t.text).join('');
  }
  return v;
}

export function toIso(v: any): string {
  if (v instanceof Date && !isNaN(v.getTime())) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

export interface ImportResult {
  lines: AdvLineInput[];
  sheet: string;
  amountColumn: string;
  ignored: number;
}

export async function readStaffAdvancesExcel(file: File): Promise<ImportResult> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());

  for (const ws of wb.worksheets) {
    // find the header row (first 15 rows) that has both Employee and Date
    for (let r = 1; r <= Math.min(15, ws.rowCount); r++) {
      const heads = new Map<string, number>();
      ws.getRow(r).eachCell({ includeEmpty: false }, (cell, col) => heads.set(norm(cellValue(cell.value)), col));
      if (!heads.has('employee') || !heads.has('date')) continue;

      const pick = (...names: string[]) => names.map((n) => heads.get(n)).find((c) => c !== undefined);
      const cEmp = heads.get('employee')!;
      const cDate = heads.get('date')!;
      const cRef = pick('number', 'reference', 'ref');
      const cCat = pick('keyword', 'category');
      const cDesc = pick('description english', 'description', 'description odoo label');
      const amountNames = ['open now', 'amount', 'original'];
      const amountName = amountNames.find((n) => heads.has(n));
      if (!amountName) continue;
      const cAmt = heads.get(amountName)!;

      const lines: AdvLineInput[] = [];
      let ignored = 0;
      for (let i = r + 1; i <= ws.rowCount; i++) {
        const row = ws.getRow(i);
        const employee = String(cellValue(row.getCell(cEmp).value) ?? '').trim();
        if (!employee || norm(employee) === 'total') continue;
        const date = toIso(cellValue(row.getCell(cDate).value));
        const amount = Number(cellValue(row.getCell(cAmt).value));
        if (!date || !Number.isFinite(amount) || Math.abs(amount) < 0.005) {
          ignored++;
          continue;
        }
        lines.push({
          employee,
          date,
          reference: String(cRef ? cellValue(row.getCell(cRef).value) ?? '' : '').trim(),
          category: String(cCat ? cellValue(row.getCell(cCat).value) ?? '' : '').trim().toUpperCase(),
          description: String(cDesc ? cellValue(row.getCell(cDesc).value) ?? '' : '').trim(),
          amount,
        });
      }
      return { lines, sheet: ws.name, amountColumn: String(cellValue(ws.getRow(r).getCell(cAmt).value)), ignored };
    }
  }
  throw new Error('Could not find a table with Employee, Date and an amount column (Open Now / Amount / Original).');
}

/** Empty Excel template: one sheet with the columns, one sheet listing the Keyword (category) values. */
export async function downloadStaffAdvancesTemplate() {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Staff Advances', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Employee', key: 'employee', width: 38 },
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Number', key: 'number', width: 22 },
    { header: 'Keyword', key: 'keyword', width: 26 },
    { header: 'Description', key: 'description', width: 60 },
    { header: 'Amount', key: 'amount', width: 16 },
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
  for (let r = 2; r <= 300; r++) ws.getCell(`D${r}`).dataValidation = { type: 'list', allowBlank: true, formulae: ['Keywords!$A$2:$A$' + (CATEGORIES.length + 1)] };

  const kw = wb.addWorksheet('Keywords');
  kw.columns = [{ header: 'Keyword', key: 'k', width: 30 }];
  kw.getRow(1).font = { bold: true };
  CATEGORIES.forEach((c) => kw.addRow({ k: c }));

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Staff_Advances_Template.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
