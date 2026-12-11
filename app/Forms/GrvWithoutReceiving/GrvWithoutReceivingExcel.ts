'use client';

// GRV Without Receiving — Excel template and reading the uploaded file (browser only).
// Columns: Date, Branch No., Branch Name, Reference, Value. The read lines fill the form's table.

import ExcelJS from 'exceljs';
import { saveTrackedAs } from '@/app/Admin/Audit/TrackedDownload';
import { round2 } from '../Shared/FormsUtils';
import type { GrvLine } from './GrvWithoutReceivingTypes';

// Same look as the other BHS Excel exports
const HEADER_FILL = 'FF000000';
const HEADER_TEXT = 'FFFFFFFF';
const GOLD_BORDER = 'FFC9A84C';
const NUM_FMT = '#,##0.00;-#,##0.00;"-"';

type ReadField = keyof GrvLine;
const HEADER_ALIASES: Record<ReadField, string[]> = {
  DATE: ['date', 'grvdate', 'التاريخ', 'تاريخ'],
  BRANCH_NO: ['branchno', 'branchnumber', 'branch', 'branchcode', 'رقمالفرع', 'الفرع', 'فرع'],
  BRANCH_NAME: ['branchname', 'branchdescription', 'store', 'storename', 'location', 'اسمالفرع'],
  REFERENCE: ['reference', 'ref', 'refno', 'referenceno', 'referencenumber', 'grv', 'grvno', 'grvnumber', 'المرجع', 'الريفرنس', 'رقمالمرجع'],
  VALUE: ['value', 'amount', 'valueaed', 'amountaed', 'total', 'القيمة', 'المبلغ', 'قيمة'],
};

const cleanText = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
// Arabic letters are kept so Arabic headers also match
const headerKey = (v: unknown) => cleanText(v).toLowerCase().replace(/[^a-z0-9؀-ۿ]/g, '');

/** The empty template. */
export async function downloadGrvTemplate() {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BHS Analysis';
  const ws = wb.addWorksheet('GRVs', { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
  ws.columns = [
    { header: 'Date', key: 'date', width: 16 },
    { header: 'Branch No.', key: 'branch', width: 16 },
    { header: 'Branch Name', key: 'branchName', width: 26 },
    { header: 'Reference', key: 'reference', width: 26 },
    { header: 'Value', key: 'value', width: 18 },
  ];
  const header = ws.getRow(1);
  header.height = 25;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: HEADER_TEXT } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { bottom: { style: 'medium', color: { argb: GOLD_BORDER } } };
  });
  for (let r = 2; r <= 200; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= 5; c++) row.getCell(c).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    row.getCell(1).numFmt = 'dd/mm/yyyy';
    row.getCell(2).numFmt = '@'; // branch no. as text (keeps leading zeros)
    row.getCell(3).numFmt = '@';
    row.getCell(4).numFmt = '@';
    row.getCell(5).numFmt = NUM_FMT;
  }
  ws.autoFilter = { from: 'A1', to: 'E1' };
  const buffer = await wb.xlsx.writeBuffer();
  saveTrackedAs(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'GRV_Without_Receiving_Template.xlsx');
}

// ─────────────────────────────────────────────────────────────
//  Upload: read the file
// ─────────────────────────────────────────────────────────────
function cellPlain(value: any): any {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    if ('result' in value) return cellPlain(value.result); // formula
    if (Array.isArray(value.richText)) return value.richText.map((p: any) => p.text).join('');
    if ('text' in value) return value.text; // hyperlink
    if ('error' in value) return null;
  }
  return value;
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/** Excel date / serial number / "dd/mm/yyyy" / "yyyy-mm-dd" → yyyy-mm-dd ('' when empty, null when not a date). */
function toDate(raw: any): string | null {
  const v = cellPlain(raw);
  if (v === null || v === '') return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : ymd(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === 'number') {
    if (v < 1 || v > 100000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); // Excel serial date
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = cleanText(v);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) return ymd(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]); // day first (UAE)
  return null;
}

function toAmount(raw: any): number | null {
  const v = cellPlain(raw);
  if (v === null || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? round2(v) : null;
  const s = cleanText(v).replace(/,/g, '').replace(/^aed\s*/i, '');
  if (!s || s === '-') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? round2(n) : null;
}

/** text of a cell; whole numbers stay without ".0" (e.g. branch 105) */
function toText(raw: any): string {
  const v = cellPlain(raw);
  if (typeof v === 'number' && Number.isInteger(v)) return String(v);
  return cleanText(v);
}

export interface ParsedGrvExcel {
  lines: GrvLine[];
  errors: { row: number; message: string }[];
}

export async function readGrvFile(file: File): Promise<ParsedGrvExcel> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());

  // first sheet with a header row that has the reference and the value
  for (const ws of wb.worksheets) {
    let headerRow = 0;
    let cols: Partial<Record<ReadField, number>> = {};
    for (let r = 1; r <= Math.min(ws.rowCount, 15) && !headerRow; r++) {
      const found: Partial<Record<ReadField, number>> = {};
      ws.getRow(r).eachCell((cell, col) => {
        const key = headerKey(cellPlain(cell.value));
        (Object.keys(HEADER_ALIASES) as ReadField[]).forEach((field) => {
          if (found[field] === undefined && HEADER_ALIASES[field].includes(key)) found[field] = col;
        });
      });
      if (found.REFERENCE && found.VALUE) {
        headerRow = r;
        cols = found;
      }
    }
    if (!headerRow) continue;

    const lines: GrvLine[] = [];
    const errors: ParsedGrvExcel['errors'] = [];
    const get = (row: ExcelJS.Row, field: ReadField) => (cols[field] ? row.getCell(cols[field]!).value : null);

    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const date = toDate(get(row, 'DATE'));
      const branch = toText(get(row, 'BRANCH_NO'));
      const branchName = toText(get(row, 'BRANCH_NAME'));
      const reference = toText(get(row, 'REFERENCE'));
      const value = toAmount(get(row, 'VALUE'));

      // empty rows and a "Total" row are skipped
      if (!date && !branch && !branchName && !reference && !value) continue;
      if (/^(total|الاجمالي|الإجمالي|المجموع)$/i.test(reference || branch)) continue;

      if (date === null) { errors.push({ row: r, message: 'Date is not a date' }); continue; }
      if (value === null) { errors.push({ row: r, message: 'Value is not a number' }); continue; }
      if (!reference) { errors.push({ row: r, message: 'Missing reference' }); continue; }
      if (!(value > 0)) { errors.push({ row: r, message: 'Value must be more than zero' }); continue; }

      lines.push({ DATE: date, BRANCH_NO: branch, BRANCH_NAME: branchName, REFERENCE: reference, VALUE: value });
    }
    return { lines, errors };
  }

  throw new Error('No sheet with the columns Reference and Value was found');
}
