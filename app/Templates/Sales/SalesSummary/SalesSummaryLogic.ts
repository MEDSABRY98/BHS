// Sales Summary: turns the Invoices Statistics report into a ready-to-import Excel file for each month.
// Pure functions: reading the report, grouping by month, the cost of a line and building the files.

export interface SalesRow {
  d: string;      // invoice date, yyyy-mm-dd
  move: string;   // invoice number
  cust: string;   // customer id
  prod: string;   // product id
  name: string;   // product name
  price: number;  // average price
  amt: number;    // untaxed amount
  qty: number;
  margin: number;
}

/** The report columns we need, by their header in the Invoices Statistics report. */
const NEED = {
  date: 'Invoice Date',
  move: 'Move',
  cust: 'Partner/ID',
  prod: 'Product/ID',
  name: 'Product',
  price: 'Average Price',
  amt: 'Untaxed Amount',
  qty: 'Product Quantity',
  margin: 'Margin',
} as const;

const HEAD = ['INVOICE DATE', 'INVOICE NUMBER', 'CUSTOMER ID', 'PRODUCT ID', 'PRICE COST', 'PRICE SALES', 'AMOUNT', 'QTY'];

/** unit cost used for a product whose cost comes as zero in the report */
export const DEFAULT_COST: Record<string, number> = { '19808': 6.75 };
/** customers removed by default (87518 = SAMPLES AND GIFTS) */
export const DEFAULT_EXCLUDED = '87518';

export type CostOverride = Record<string, number>;

function str(v: any): string {
  if (v == null) return '';
  if (typeof v === 'object' && v.result != null) v = v.result;
  if (typeof v === 'object' && v.richText) return v.richText.map((t: any) => t.text).join('');
  return String(v).trim();
}

function num(v: any): number {
  if (v && typeof v === 'object' && v.result != null) v = v.result;
  const n = Number(v);
  return isFinite(n) ? n : 0;
}

function iso(v: any): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const s = str(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

export async function readSalesFile(file: File): Promise<SalesRow[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  const hdr: Record<string, number> = {};
  ws.getRow(1).eachCell((c: any, i: number) => {
    hdr[str(c.value)] = i;
  });
  const missing = Object.values(NEED).filter((h) => !(h in hdr));
  if (missing.length) throw new Error('Missing columns: ' + missing.join(', ') + '. Check that this is the Invoices Statistics report.');

  const rows: SalesRow[] = [];
  ws.eachRow((r: any, n: number) => {
    if (n === 1) return;
    const g = (k: keyof typeof NEED) => r.getCell(hdr[NEED[k]]).value;
    const d = iso(g('date'));
    if (!d) return;
    rows.push({
      d,
      move: str(g('move')),
      cust: str(g('cust')),
      prod: str(g('prod')),
      name: str(g('name')),
      price: num(g('price')),
      amt: num(g('amt')),
      qty: num(g('qty')),
      margin: num(g('margin')),
    });
  });
  if (!rows.length) throw new Error('No data rows found in the file.');
  return rows;
}

/** customer ids typed one per line or separated by commas */
export const parseExcluded = (text: string): Set<string> =>
  new Set(text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean));

const rawCost = (r: SalesRow): number => (r.qty ? (r.amt - r.margin) / r.qty : 0);

/** a line whose cost comes as zero (and that has an amount or a quantity) */
export const isZeroCost = (r: SalesRow): boolean => Math.abs(rawCost(r)) < 0.0005 && (r.amt !== 0 || r.qty !== 0);

export function costOf(r: SalesRow, decimals: number, override: CostOverride): number {
  let c = rawCost(r);
  if (isZeroCost(r) && override[r.prod] != null) c = override[r.prod];
  const f = Math.pow(10, decimals);
  return Math.round(c * f) / f;
}

export function groupByMonth(rows: SalesRow[], excluded: Set<string>) {
  const kept = rows.filter((r) => !excluded.has(r.cust));
  const byMonth: Record<string, SalesRow[]> = {};
  for (const r of kept) (byMonth[r.d.slice(0, 7)] ||= []).push(r);
  return { byMonth, kept, removed: rows.length - kept.length };
}

export async function buildMonthFile(rows: SalesRow[], decimals: number, override: CostOverride): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data', { views: [{ showGridLines: false }] });
  ws.columns = HEAD.map(() => ({ width: 14 }));
  const thin = { style: 'thin' as const, color: { argb: 'FF000000' } };
  const med = { style: 'medium' as const, color: { argb: 'FF000000' } };
  ws.addRow(HEAD).eachCell((c: any) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF000000' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.border = { top: med, bottom: med, left: med, right: med };
  });
  const sorted = rows.slice().sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  const costFormat = decimals ? '0.' + '0'.repeat(decimals) : '0';
  sorted.forEach((r) => {
    ws.addRow([r.d, r.move, r.cust, r.prod, costOf(r, decimals, override), r.price, r.amt, r.qty]).eachCell((c: any, i: number) => {
      c.font = { name: 'Calibri' };
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.border = { top: thin, bottom: thin, left: thin, right: thin };
      if (i === 5) c.numFmt = costFormat;
    });
  });
  ws.getColumn(2).width = 38;
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export async function buildZip(byMonth: Record<string, SalesRow[]>, decimals: number, override: CostOverride): Promise<Blob> {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  for (const m of Object.keys(byMonth).sort()) zip.file(`Sales_Import_${m}.xlsx`, await buildMonthFile(byMonth[m], decimals, override));
  return zip.generateAsync({ type: 'blob' });
}

export const MONTH_FILE_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
