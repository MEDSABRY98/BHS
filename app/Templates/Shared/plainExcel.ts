// Plain Excel file (no styling) for files that are imported into another system: the cells are exactly the values given.

import { saveTrackedAs } from '@/app/Admin/Audit/TrackedDownload';

export async function downloadPlainExcel(records: Record<string, unknown>[], sheetName: string, fileName: string): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(records), sheetName);
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  saveTrackedAs(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}
