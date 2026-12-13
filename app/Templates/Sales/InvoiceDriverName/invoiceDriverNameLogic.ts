// Invoice Driver Name: merges the invoices file (Odoo journal entries) with the delivery reports of the drivers,
// so every invoice gets its driver by the invoice number, in the Orders file layout. Pure functions.

export interface InvoiceLine {
  date: Date;
  lpoId: string;
  number: string;
  partner: string;
  amount: number;
}

export interface DriverFile {
  name: string;
  size: number;
  headers: string[];
  rows: { number: string; cells: any[] }[];
  driverCol: number; // 1-based column of the driver name
  error: string | null;
}

export interface OrderRow {
  orderDate: Date;
  lpoId: string;
  invoiceId: string;
  driver: string;
  customerName: string;
  amount: number;
  hasDriver: boolean;
}

const isValidDate = (v: any): v is Date => v instanceof Date && !isNaN(v.getTime());

export async function readInvoicesFile(file: File): Promise<InvoiceLine[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const rows: InvoiceLine[] = [];
  wb.worksheets.forEach((ws: any) => {
    ws.eachRow({ includeEmpty: false }, (row: any) => {
      const c1 = row.getCell(1).value; // Invoice/Bill Date
      const c2 = row.getCell(2).value; // Reference
      const c3 = row.getCell(3).value; // Number
      const c4 = row.getCell(4).value; // Invoice Partner Display Name
      const c5 = row.getCell(5).value; // Total in Currency Signed
      if (isValidDate(c1) && typeof c3 === 'string' && c3.trim().length > 0) {
        rows.push({
          date: c1,
          lpoId: c2 != null ? String(c2).trim() : '',
          number: String(c3).trim(),
          partner: c4 != null ? String(c4).trim() : '',
          amount: typeof c5 === 'number' ? c5 : parseFloat(c5 as any) || 0,
        });
      }
    });
  });
  if (!rows.length) throw new Error('No invoice lines were found in the expected layout');
  return rows;
}

export function columnLetter(n: number): string {
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const guessDriverColumn = (headers: string[]): number => {
  const idx = headers.findIndex((h) => /driver|سواق/i.test(h));
  return idx >= 0 ? idx + 1 : Math.min(7, headers.length || 7);
};

export async function readDriverFile(file: File): Promise<DriverFile> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const headers: string[] = [];
  const rows: DriverFile['rows'] = [];
  wb.worksheets.forEach((ws: any) => {
    if (headers.length === 0) {
      const headerRow = ws.getRow(1);
      const maxCol = Math.max(ws.columnCount || 0, 10);
      for (let c = 1; c <= maxCol; c++) {
        const v = headerRow.getCell(c).value;
        headers.push(v != null && String(v).trim() !== '' ? String(v).trim() : `Column ${c}`);
      }
    }
    ws.eachRow({ includeEmpty: false }, (row: any) => {
      const number = row.getCell(1).value; // Number
      const invDate = row.getCell(3).value; // Invoice/Bill Date
      if (isValidDate(invDate) && typeof number === 'string' && number.trim().length > 0 && !/grand total/i.test(number)) {
        const maxCol = Math.max(headers.length, 10);
        const cells: any[] = [];
        for (let c = 1; c <= maxCol; c++) cells.push(row.getCell(c).value);
        rows.push({ number: number.trim(), cells });
      }
    });
  });
  return {
    name: file.name,
    size: file.size,
    headers,
    rows,
    driverCol: guessDriverColumn(headers),
    error: rows.length ? null : 'No lines were found in the expected layout',
  };
}

const cellText = (v: any): string => (v === null || v === undefined ? '' : String(v).trim());

/** number of lines of the file that have a driver name in the chosen column */
export const countDrivers = (f: DriverFile): number => f.rows.filter((r) => cellText(r.cells[f.driverCol - 1]) !== '').length;

/** invoice number → driver name (the later file wins) */
export function buildDriverMap(files: DriverFile[]): Map<string, string> {
  const map = new Map<string, string>();
  files.forEach((f) => {
    if (f.error) return;
    f.rows.forEach((r) => {
      const v = cellText(r.cells[f.driverCol - 1]);
      if (v) map.set(r.number, v);
    });
  });
  return map;
}

const trailingNumber = (s: string): number | null => {
  const m = String(s).match(/(\d+)\s*$/);
  return m ? parseInt(m[1], 10) : null;
};

export function buildOrderRows(invoices: InvoiceLine[], drivers: Map<string, string>): OrderRow[] {
  const rows: OrderRow[] = invoices.map((r) => {
    const driver = drivers.get(r.number) || '';
    return { orderDate: r.date, lpoId: r.lpoId, invoiceId: r.number, driver, customerName: r.partner, amount: r.amount, hasDriver: !!driver };
  });
  rows.sort((a, b) => {
    const d = a.orderDate.getTime() - b.orderDate.getTime();
    if (d !== 0) return d;
    const na = trailingNumber(a.invoiceId);
    const nb = trailingNumber(b.invoiceId);
    if (na !== null && nb !== null && na !== nb) return na - nb;
    return a.invoiceId.localeCompare(b.invoiceId);
  });
  return rows;
}

export function formatDay(d: Date): string {
  if (!isValidDate(d)) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** the Orders file; invoices without a driver are shaded red */
export async function buildOrdersFile(rows: OrderRow[], renames: Map<string, string>): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Orders Template');
  ws.columns = [
    { header: 'Order Date', key: 'orderDate', width: 14 },
    { header: 'LPO ID', key: 'lpoId', width: 16 },
    { header: 'Invoice ID', key: 'invoiceId', width: 20 },
    { header: 'Driver', key: 'driver', width: 28 },
    { header: 'Customer Name', key: 'customerName', width: 40 },
    { header: 'Amount', key: 'amount', width: 14 },
  ];
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF141414' } };
  ws.getRow(1).font = { bold: true, color: { argb: 'FFC9A24B' } };
  rows.forEach((r) => {
    const row = ws.addRow({
      orderDate: formatDay(r.orderDate),
      lpoId: r.lpoId,
      invoiceId: r.invoiceId,
      driver: r.hasDriver ? renames.get(r.driver) ?? r.driver : '',
      customerName: r.customerName,
      amount: r.amount,
    });
    if (!r.hasDriver) {
      row.eachCell((cell: any) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } };
        cell.font = { color: { argb: 'FF9C0006' } };
      });
    }
  });
  return new Blob([(await wb.xlsx.writeBuffer()) as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
