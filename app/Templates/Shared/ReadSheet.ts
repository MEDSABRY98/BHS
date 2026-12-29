// Reads the first sheet of an Excel / CSV file in the browser (nothing is uploaded) as rows of cells.

export async function readFirstSheet(file: File): Promise<unknown[][]> {
  const XLSX = await import('xlsx');
  const isCsv = /\.csv$/i.test(file.name);
  const wb = isCsv ? XLSX.read(await file.text(), { type: 'string', raw: true }) : XLSX.read(await file.arrayBuffer(), { type: 'array' });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, blankrows: true }) as unknown[][];
}

export const isBlank = (v: unknown): boolean => v === undefined || v === null || String(v).trim() === '';

/** an Excel serial number or any text → yyyy-mm-dd (or the trimmed text) */
export function toIsoDate(v: unknown): string {
  return typeof v === 'number' ? new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10) : String(v ?? '').trim();
}

export const toNumber = (v: unknown): number => (isBlank(v) ? NaN : Number(String(v).replace(/,/g, '')));

/** Same as readFirstSheet, but every cell comes back as the text the sheet shows (dates as yyyy-mm-dd). */
export async function readFirstSheetText(file: File): Promise<string[][]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, dateNF: 'yyyy-mm-dd' }) as string[][];
}

/** every sheet of the file as rows of cells */
export async function readAllSheets(file: File, opts?: { text?: boolean }): Promise<{ name: string; rows: any[][] }[]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: !!opts?.text });
  return wb.SheetNames.map((name: string) => ({
    name,
    rows: XLSX.utils.sheet_to_json(wb.Sheets[name], opts?.text ? { header: 1, raw: false, dateNF: 'yyyy-mm-dd' } : { header: 1, raw: true, blankrows: true }) as any[][],
  }));
}

/** the first sheet as objects keyed by header: real values (dates as Date) and the same lines as the text the sheet shows */
export async function readSheetObjects(file: File): Promise<{ raw: Record<string, any>[]; display: Record<string, any>[] }> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return {
    raw: XLSX.utils.sheet_to_json(ws, { defval: '' }) as Record<string, any>[],
    display: XLSX.utils.sheet_to_json(ws, { defval: '', raw: false }) as Record<string, any>[],
  };
}

/** the first sheet as objects keyed by header; dates stay as Excel serial numbers (no time zone can touch them) */
export async function readSheetRecords(file: File): Promise<Record<string, any>[]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: false });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null, raw: true }) as Record<string, any>[];
}
