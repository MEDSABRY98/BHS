import { saveTrackedAs } from '@/app/AdminControl/Code/Audit/TrackedDownload';

export type BreakdownExportRow = { name: string; discount: number; rent: number };

export async function exportBreakdownExcel(rows: BreakdownExportRow[]) {
  if (rows.length === 0) {
    alert('No rows to export.');
    return;
  }
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Breakdown', { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
  const heads = ['Customer Name', 'Discount %', 'Monthly Rent (AED)'];
  ws.columns = heads.map((h, i) => ({ header: h, width: [44, 16, 22][i] }));

  rows.forEach((r) => ws.addRow([r.name, r.discount > 0 ? r.discount / 100 : null, r.rent > 0 ? r.rent : null]));

  ws.eachRow((row, n) => {
    row.height = 25;
    row.eachCell({ includeEmpty: true }, (cell, c) => {
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      if (n === 1) {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF000000' } };
        cell.border = { bottom: { style: 'medium', color: { argb: 'FFC9A84C' } } };
        return;
      }
      if (c === 2) cell.numFmt = '0.##%';
      if (c === 3) cell.numFmt = '#,##0.00';
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFEEEEEE' } } };
    });
  });

  const buffer = await wb.xlsx.writeBuffer();
  saveTrackedAs(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    'Customers_Discounts_Breakdown.xlsx',
  );
}
