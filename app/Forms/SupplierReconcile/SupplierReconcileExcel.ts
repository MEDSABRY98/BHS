'use client';

// Supplier Reconciliation result as an Excel file (same look as the other BHS exports): Summary + one sheet per section.

import ExcelJS from 'exceljs';
import { saveTrackedAs } from '@/app/AdminControl/Code/Audit/TrackedDownload';
import { dmy, type Pair, type ReconcileResult, type Txn } from './SupplierReconcileEngine';

const HEADER_FILL = 'FF000000';
const HEADER_TEXT = 'FFFFFFFF';
const GOLD_BORDER = 'FFC9A84C';
const NUM_FMT = '#,##0.00;-#,##0.00;"-"';

function addSheet(wb: ExcelJS.Workbook, name: string, head: string[], rows: (string | number)[][], widths: number[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
  ws.columns = head.map((h, i) => ({ header: h, key: `c${i}`, width: widths[i] || 18 }));
  const header = ws.getRow(1);
  header.height = 25;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: HEADER_TEXT } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { bottom: { style: 'medium', color: { argb: GOLD_BORDER } } };
  });
  rows.forEach((r) => {
    const row = ws.addRow(r);
    row.eachCell((cell) => {
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      if (typeof cell.value === 'number') cell.numFmt = NUM_FMT;
    });
  });
  if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: head.length } };
}

/** one reference column: the references of the line (our side: plus the entry number), without repeats */
const refText = (refs: string[], num: string, only?: string) => Array.from(new Set((only ? [only] : refs).concat(num ? [num] : []).filter(Boolean))).join(' / ');
const one = (x: Txn) => [dmy(x.date), refText(x.refs, x.num, x.num ? undefined : x.ref), x.amount];
export const ONE_HEAD = ['Date', 'Reference', 'Amount'];
export const PAIR_HEAD = ['Supplier date', 'Supplier ref', 'Supplier amount', 'Our date', 'Our ref', 'Our amount', 'Difference'];
export const pairRow = (p: Pair) => [dmy(p.s.date), p.s.ref, p.s.amount, dmy(p.o.date), refText(p.o.refs, p.o.num), p.o.amount, Math.round((p.s.amount - p.o.amount) * 1000) / 1000];
export const oneRow = one;

export async function exportReconcileExcel(r: ReconcileResult, supplier: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BHS Analysis';
  addSheet(
    wb,
    'Summary',
    ['Item', 'Amount'],
    [
      ['Supplier', supplier || '-'],
      ['Period', r.period],
      ['Supplier net for the period', r.totals.supplier],
      ['Our net for the period', r.totals.mine],
      ['Difference (supplier - ours)', r.totals.difference],
    ],
    [42, 28],
  );
  addSheet(wb, 'Supplier only', ONE_HEAD, r.onlyS.map(one), [16, 46, 18]);
  addSheet(wb, 'Ours only', ONE_HEAD, r.onlyO.map(one), [16, 46, 18]);
  addSheet(wb, 'Amount differences', PAIR_HEAD, r.diffs.map(pairRow), [16, 26, 18, 16, 40, 18, 16]);
  addSheet(wb, 'Reference differs', PAIR_HEAD, r.amountOnly.map(pairRow), [16, 26, 18, 16, 40, 18, 16]);
  addSheet(wb, 'Matched', PAIR_HEAD, r.matched.map(pairRow), [16, 26, 18, 16, 40, 18, 16]);
  const buffer = await wb.xlsx.writeBuffer();
  saveTrackedAs(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Supplier_Reconciliation${supplier ? '_' + supplier.replace(/[^\p{L}\p{N}]+/gu, '_') : ''}.xlsx`);
}
