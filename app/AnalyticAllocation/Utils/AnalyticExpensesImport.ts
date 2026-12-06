'use client';

// Reads the expenses Excel in the browser. Two layouts:
//  1. Pivot (like the Odoo export): the months are across the header ("July 2026", ...), one account / project per row.
//  2. Flat: columns Name + Amount (+ an optional Month column).

export interface ParsedExpenseRow {
  row: number;
  name: string;
  month: string; // yyyy-mm, or '' = the month is chosen in the popup
  amount: number; // NaN when the cell is not a number
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function plain(v: any): any {
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in v) return plain(v.result);
    if ('richText' in v) return (v.richText as any[]).map((t) => t.text).join('');
    if ('text' in v) return v.text;
  }
  return v;
}

/** "July 2026", "Jul 2026", "2026-07", "07/2026" or a real date → yyyy-mm ('' when it is not a month) */
export function toMonthKey(raw: unknown): string {
  const v = plain(raw);
  if (v instanceof Date && !isNaN(v.getTime())) return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, '0')}`;
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/);
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${m[2].padStart(2, '0')}` : '';
  m = s.match(/^(\d{1,2})[-/](\d{4})$/);
  if (m) return +m[1] >= 1 && +m[1] <= 12 ? `${m[2]}-${m[1].padStart(2, '0')}` : '';
  m = s.toLowerCase().match(/^([a-z]{3,9})\.?[\s-]+(\d{4})$/);
  if (m) {
    const i = MONTHS.findIndex((n) => n === m![1] || n.slice(0, 3) === m![1]);
    if (i >= 0) return `${m[2]}-${String(i + 1).padStart(2, '0')}`;
  }
  return '';
}

const toNumber = (raw: unknown): number | null => {
  const v = plain(raw);
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').replace(/^\((.*)\)$/, '-$1'));
  return n;
};

export async function readAnalyticExpensesExcel(file: File): Promise<ParsedExpenseRow[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());

  for (const ws of wb.worksheets) {
    for (let r = 1; r <= Math.min(15, ws.rowCount); r++) {
      const row = ws.getRow(r);
      // 1. pivot: month names across this row
      const monthCols: { col: number; month: string }[] = [];
      row.eachCell({ includeEmpty: false }, (cell, col) => {
        const month = toMonthKey(cell.value);
        if (month) monthCols.push({ col, month });
      });
      if (monthCols.length) {
        const first = Math.min(...monthCols.map((m) => m.col));
        const nameCol = 1;
        const out: ParsedExpenseRow[] = [];
        for (let i = r + 1; i <= ws.rowCount; i++) {
          const rr = ws.getRow(i);
          const name = String(plain(rr.getCell(nameCol).value) ?? '').replace(/\s+/g, ' ').trim();
          if (!name || ['total', 'grand total', 'amount', 'none', 'false'].includes(name.toLowerCase())) continue;
          if (nameCol >= first) continue;
          for (const { col, month } of monthCols) {
            const n = toNumber(rr.getCell(col).value);
            if (n === null || (Number.isFinite(n) && Math.abs(n) < 0.005)) continue; // empty / zero cells are not entries
            out.push({ row: i, name, month, amount: n });
          }
        }
        return out;
      }
      // 2. flat: Name + Amount
      const heads = new Map<string, number>();
      row.eachCell({ includeEmpty: false }, (cell, col) => heads.set(norm(plain(cell.value)), col));
      const cName = ['name', 'account', 'project', 'analytic account', 'account project'].map((n) => heads.get(n)).find((c) => c !== undefined);
      const cAmt = ['amount', 'total', 'expense', 'expenses'].map((n) => heads.get(n)).find((c) => c !== undefined);
      if (cName === undefined || cAmt === undefined) continue;
      const cMonth = ['month', 'period', 'date'].map((n) => heads.get(n)).find((c) => c !== undefined);
      const out: ParsedExpenseRow[] = [];
      for (let i = r + 1; i <= ws.rowCount; i++) {
        const rr = ws.getRow(i);
        const name = String(plain(rr.getCell(cName).value) ?? '').replace(/\s+/g, ' ').trim();
        const n = toNumber(rr.getCell(cAmt).value);
        if (!name && n === null) continue;
        if (['total', 'grand total'].includes(name.toLowerCase())) continue;
        out.push({ row: i, name, month: cMonth ? toMonthKey(rr.getCell(cMonth).value) : '', amount: n === null ? NaN : n });
      }
      return out;
    }
  }
  throw new Error('Could not find the months across a header row, or Name and Amount columns.');
}

export async function downloadAnalyticExpensesTemplate() {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Expenses', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Name', key: 'name', width: 42 },
    { header: 'Month', key: 'month', width: 18 },
    { header: 'Amount', key: 'amount', width: 18 },
  ];
  const head = ws.getRow(1);
  head.height = 22;
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  ws.getColumn('amount').numFmt = '#,##0.00';
  ws.getColumn('month').numFmt = '@';
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Analytic_Expenses_Template.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
