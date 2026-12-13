// Payroll Journal: reads the monthly payroll workbook and builds the payroll split (Operations / G&A sheets) and the
// Odoo journal-entry import files (accruals, payments, staff advances). Everything runs in the browser.
// The workbook objects of exceljs are used loosely (`any`): the payroll file is read cell by cell.

import { ACCOUNT_FIELDS, ANALYTIC, type Accounts, type EmployeeSetting } from './payrollData';

export interface PayrollRow {
  r: number;
  code: string;
  name: string;
  fixed: number;
  ot: number;
  meal: number;
  earn: number;
  tel: number;
  fine: number;
  others: number;
  ded: number;
  net: number;
}

export interface PayrollData {
  ws: any;
  h: number;
  totalRow: number;
  rows: PayrollRow[];
  C: Record<string, number>;
  end: Date | null;
  otRep: Record<string, number>;
}

export interface OutFile {
  name: string;
  type: string;
  count: number;
  total: number;
  buf: ArrayBuffer;
}

export interface Note {
  text: string;
  bad?: boolean;
}

export type PayMode = 'separate' | 'combined';

export const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (a: number[]): number => r2(a.reduce((s, x) => s + x, 0));

export const newEmployee = (name: string): EmployeeSetting => ({ name, group: '', othersAdvance: true, confirmed: false });

// ── reading ──────────────────────────────────────────────────
function val(cell: any): any {
  let v = cell.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('richText' in v) return v.richText.map((t: any) => t.text).join('');
    if ('formula' in v || 'sharedFormula' in v) v = cell.result ?? v.result ?? 0;
    else if ('text' in v) v = v.text;
    if (v && typeof v === 'object' && v.error) return 0;
  }
  return v;
}
const txt = (c: any): string => String(val(c) ?? '').replace(/\s+/g, ' ').trim();
const num = (c: any): number => {
  const v = val(c);
  return typeof v === 'number' ? v : parseFloat(v) || 0;
};

export async function readPayroll(file: File): Promise<PayrollData> {
  const ExcelJS = (await import('exceljs')).default;
  const wb: any = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const sheets = wb.worksheets.filter((w: any) => /^payroll /i.test(w.name) && w.state !== 'hidden' && w.state !== 'veryHidden');
  if (sheets.length !== 1) throw new Error('Expected exactly one visible sheet named "Payroll <Month>". Found: ' + (sheets.map((s: any) => s.name).join(', ') || 'none'));
  const ws = sheets[0];
  let h = 0;
  for (let r = 1; r <= 20; r++)
    if (txt(ws.getCell(r, 1)) === 'S.No.') {
      h = r;
      break;
    }
  if (!h) throw new Error('Header row starting with "S.No." was not found.');

  const cols: Record<string, number> = {};
  let group = '';
  for (let c = 1; c <= 45; c++) {
    const top = txt(ws.getCell(h, c));
    const sub = txt(ws.getCell(h + 1, c));
    if (top) group = top;
    const key = sub && sub !== top ? group + '|' + sub : top;
    if (key && !(key in cols)) cols[key] = c;
  }
  const need: Record<string, string> = {
    code: 'Employee Code',
    name: 'Employee Name',
    fixed: 'Fixed Salary|Total Fixed Salary',
    ot: 'Additional Earnings|Overtime',
    meal: 'Additional Earnings|Meal',
    earn: 'Additional Earnings|Total Earnings',
    tel: 'Deductions|Telephone Bills',
    fine: 'Deductions|Traffic Fine',
    others: 'Deductions|Others',
    ded: 'Deductions|Total Deduction',
    net: 'NET SALARY',
  };
  const C: Record<string, number> = {};
  for (const [k, n] of Object.entries(need)) {
    if (!cols[n]) throw new Error('Missing column: ' + n.replace('|', ' > '));
    C[k] = cols[n];
  }

  const rows: PayrollRow[] = [];
  let totalRow = 0;
  for (let r = h + 2; r <= ws.rowCount; r++) {
    if (txt(ws.getCell(r, 1)) === 'Total') {
      totalRow = r;
      break;
    }
    const code = txt(ws.getCell(r, C.code));
    if (!code) continue;
    const o: any = { r, code, name: txt(ws.getCell(r, C.name)) };
    for (const k of ['fixed', 'ot', 'meal', 'earn', 'tel', 'fine', 'others', 'ded', 'net']) o[k] = r2(num(ws.getCell(r, C[k])));
    rows.push(o as PayrollRow);
  }
  if (!rows.length || !totalRow) throw new Error('No employee rows or no "Total" row found.');
  const dup = rows.map((x) => x.code).filter((c, i, a) => a.indexOf(c) !== i);
  if (dup.length) throw new Error('Duplicate employee code: ' + dup.join(', '));

  let end = val(ws.getCell(1, 9));
  if (!(end instanceof Date)) end = null;

  // the Overtime sheet, to compare with the payroll figure
  const otRep: Record<string, number> = {};
  const os = wb.getWorksheet('Overtime');
  if (os) {
    let tc = 0;
    os.eachRow((row: any) => {
      row.eachCell((c: any, i: number) => {
        if (txt(c) === 'Total OT Amount') tc = i;
      });
      const code = txt(row.getCell(1));
      if (tc && /^(BH|SFT)/.test(code)) otRep[code] = r2((otRep[code] || 0) + num(row.getCell(tc)));
    });
  }
  return { ws, h, totalRow, rows, C, end, otRep };
}

// ── writing ──────────────────────────────────────────────────
const thin = { style: 'thin', color: { argb: 'FFD9D9D9' } };
const box = { top: thin, left: thin, bottom: thin, right: thin };
const mid = { horizontal: 'center', vertical: 'middle' };

function styleTable(ws: any, widths: number[], boldLast?: boolean) {
  ws.eachRow((row: any, r: number) =>
    row.eachCell({ includeEmpty: true }, (c: any) => {
      c.font = { name: 'Arial', size: 10, bold: r === 1 || (boldLast && r === ws.rowCount), color: { argb: r === 1 ? 'FFFFFFFF' : 'FF000000' } };
      c.alignment = mid;
      c.border = box;
      if (r === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
    }),
  );
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  ws.views = [{ state: 'frozen', ySplit: 1, showGridLines: false }];
}

interface JLine {
  account: string;
  partner?: string;
  debit: number;
  credit: number;
}

/** one Odoo journal entry file; with `balance` the last line is the balancing total (a SUM formula) */
async function journal(date: string, journalName: string, label: string, lines: JLine[], balance?: { from: 'debit' | 'credit'; account: string }, analytic?: boolean) {
  const ExcelJS = (await import('exceljs')).default;
  const wb: any = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Journal Entry');
  ws.addRow(['Date', 'Journal', 'Reference', 'Journal Items/Account', 'Journal Items/Partner', 'Journal Items/Label', 'Journal Items/Debit', 'Journal Items/Credit']);
  lines.forEach((l, i) => ws.addRow([i ? null : new Date(date + 'T00:00:00Z'), i ? null : journalName, i ? null : label, l.account, l.partner || null, label, l.debit, l.credit]));
  let total = sum(lines.map((l) => l.debit));
  if (balance) {
    const n = lines.length;
    const amt = sum(lines.map((l) => l[balance.from]));
    const side = balance.from === 'debit' ? 'credit' : 'debit';
    const src = balance.from === 'debit' ? 'G' : 'H';
    const row = ws.addRow([null, null, null, balance.account, null, label, 0, 0]);
    row.getCell(side === 'debit' ? 7 : 8).value = { formula: `SUM(${src}2:${src}${n + 1})`, result: amt };
    total = amt;
  }
  styleTable(ws, [13, 11, 48, 42, 56, 48, 22, 23]);
  ws.getCell('A2').numFmt = 'yyyy-mm-dd';
  for (let r = 2; r <= ws.rowCount; r++) {
    ws.getCell(r, 7).numFmt = ws.getCell(r, 8).numFmt = '#,##0.00';
  }
  if (analytic) {
    const d = wb.addWorksheet('Analytic Distribution');
    const row = ws.rowCount;
    d.addRow(['Analytic Account', 'Second Analytic Account', '%', 'Amount (AED)']);
    ANALYTIC.forEach(([a, b, p], i) => d.addRow([a, b || null, p, { formula: `'Journal Entry'!$G$${row}*C${i + 2}/100`, result: (total * p) / 100 }]));
    const e = d.rowCount;
    d.addRow(['Total', null, { formula: `SUM(C2:C${e})`, result: 100 }, { formula: `SUM(D2:D${e})`, result: total }]);
    styleTable(d, [30, 30, 10, 18], true);
    for (let r = 2; r <= d.rowCount; r++) d.getCell(r, 3).numFmt = d.getCell(r, 4).numFmt = '#,##0.00';
  }
  return { buf: (await wb.xlsx.writeBuffer()) as ArrayBuffer, total };
}

/** the payroll statement split into an Operations sheet and a G&A sheet, with the original layout */
async function payrollSplit(data: PayrollData, emp: Record<string, EmployeeSetting>, monthTag: string): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb: any = new ExcelJS.Workbook();
  const { ws: src, h, totalRow, C } = data;
  const last = 37;
  const first = h + 2;
  if (src.workbook._themes) wb._themes = src.workbook._themes;
  const L = (c: number): string => src.getColumn(c).letter;
  for (const [g, title, label] of [['OPS', 'Operations', 'Operations'], ['GA', 'G&A', 'G&A']] as const) {
    const rows = data.rows.filter((x) => emp[x.code].group === g);
    if (!rows.length) continue;
    const ws = wb.addWorksheet(`${title} Payroll ${monthTag}`);
    for (let c = 1; c <= last; c++) ws.getColumn(c).width = src.getColumn(c).width || 10;
    ws.getColumn(5).width = 29;
    ws.getColumn(34).width = 52;
    ws.getColumn(37).width = 44;
    const copy = (from: number, to: number) => {
      const s = src.getRow(from);
      const d = ws.getRow(to);
      if (s.height) d.height = s.height;
      for (let c = 1; c <= last; c++) {
        const a = s.getCell(c);
        const b = d.getCell(c);
        b.style = JSON.parse(JSON.stringify(a.style || {}));
        b.alignment = { ...b.alignment, ...mid };
        if (!a.isMerged || a.master.address === a.address) {
          const v = val(a);
          b.value = v === undefined ? null : v;
        }
      }
    };
    for (let r = 1; r < first; r++) copy(r, r);
    rows.forEach((x, i) => {
      const r = first + i;
      copy(x.r, r);
      ws.getCell(r, 1).value = i + 1;
      const set = (c: number, f: string) => {
        const cur = num(ws.getCell(r, c));
        ws.getCell(r, c).value = { formula: f, result: cur };
      };
      if (Math.abs(x.earn - x.ded - x.net) < 0.01) set(C.net, `${L(C.earn)}${r}-${L(C.ded)}${r}`);
    });
    const t = first + rows.length;
    copy(totalRow, t);
    for (let c = 12; c <= 32; c++) {
      const v = ws.getCell(t, c).value;
      if (typeof v === 'number') {
        const total = sum(rows.map((x) => num(src.getCell(x.r, c))));
        ws.getCell(t, c).value = { formula: `SUBTOTAL(9,${L(c)}${first}:${L(c)}${t - 1})`, result: total };
      }
      ws.getCell(t, c).font = { ...ws.getCell(t, c).font, bold: true };
    }
    for (const m of src.model.merges as string[]) {
      const [a, b] = m.split(':');
      const ra = +(a.match(/\d+/) as RegExpMatchArray)[0];
      const rb = +(b.match(/\d+/) as RegExpMatchArray)[0];
      if (rb < first && ra > 3) ws.mergeCells(m);
    }
    ['G1:H1', 'I1:J1'].forEach((m) => ws.mergeCells(m));
    [1, 2, 3].forEach((r) => ws.mergeCells(`A${r}:F${r}`));
    ws.mergeCells(`A${t}:E${t}`);
    ws.getCell('A2').value = `Payroll Statement Report - ${label}`;
    ws.views = [{ state: 'frozen', xSplit: 4, ySplit: first - 1, showGridLines: false }];
    ws.pageSetup = { orientation: 'landscape', paperSize: 8, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printArea: `A1:AK${t}`, printTitlesRow: `${h}:${h + 1}` };
  }
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

// ── generate ─────────────────────────────────────────────────
export interface GenerateInput {
  data: PayrollData;
  emp: Record<string, EmployeeSetting>;
  acc: Accounts;
  accDate: string;
  payDate: string;
  mode: PayMode;
}

export async function generatePayroll({ data, emp, acc, accDate: ad, payDate: pd, mode }: GenerateInput): Promise<{ files: OutFile[]; notes: Note[]; error?: string; needsEmployees?: boolean }> {
  const fail = (text: string, needsEmployees?: boolean) => ({ files: [], notes: [{ text, bad: true }], error: text, needsEmployees });
  const rows = data.rows.map((x) => ({ ...x, partner: emp[x.code].name, g: emp[x.code].group, adv: r2(x.tel + x.fine + (emp[x.code].othersAdvance ? x.others : 0)) }));
  const noGroup = rows.filter((x) => !x.g);
  if (noGroup.length) return fail('Choose a group for: ' + noGroup.map((x) => x.name).join(', '), true);
  const noName = rows.filter((x) => !x.partner);
  if (noName.length) return fail('Partner name is empty for: ' + noName.map((x) => x.code).join(', '), true);
  if (!ad || !pd) return fail('Enter both dates.');
  if ((Object.keys(ACCOUNT_FIELDS) as (keyof Accounts)[]).some((k) => !acc[k].trim())) return fail('Fill in all accounts and the journal name.');

  const A = (k: keyof Accounts) => acc[k].trim();
  const d = new Date(ad + 'T00:00:00Z');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yy = d.getUTCFullYear();
  const long = d.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  const short = long.slice(0, 3);
  const tag = short + yy;
  const sep = mode === 'separate';
  const paid = rows.filter((x) => x.net !== 0);
  const neg = sep ? paid.filter((x) => x.net - x.ot - x.meal < 0) : [];
  if (neg.length) return fail('Net salary is lower than overtime + meal for: ' + neg.map((x) => x.name).join(', ') + '. Choose "Included in the salary payment".');

  const files: OutFile[] = [];
  const add = (name: string, type: string, count: number, total: number, buf: ArrayBuffer) => files.push({ name, type, count, total, buf });
  add(`Payroll_${tag}.xlsx`, 'Payroll (Operations + G&A sheets)', rows.length, sum(rows.map((x) => x.net)), await payrollSplit(data, emp, tag));

  type R = (typeof rows)[number];
  const accrual = async (file: string, list: R[], key: 'fixed' | 'ot' | 'meal', account: string, label: string, analytic?: boolean) => {
    const list2 = list.filter((x) => x[key] !== 0);
    if (!list2.length) return;
    const j = await journal(ad, A('journal'), label, list2.map((x) => ({ account: A('accrued'), partner: x.partner, debit: 0, credit: x[key] })), { from: 'credit', account }, analytic);
    add(file, 'Accrual', list2.length, j.total, j.buf);
  };
  const payment = async (file: string, list: R[], amount: (x: R) => number, label: string) => {
    const list2 = list.map((x) => ({ x, v: r2(amount(x)) })).filter((o) => o.v !== 0);
    if (!list2.length) return;
    const j = await journal(pd, A('journal'), label, list2.map((o) => ({ account: A('accrued'), partner: o.x.partner, debit: o.v, credit: 0 })), { from: 'debit', account: A('inter') });
    add(file, 'Payment', list2.length, j.total, j.buf);
  };

  for (const [g, n, tagG, expKey] of [['OPS', 'Operations', 'O&P', 'expOps'], ['GA', 'GA', 'G&A', 'expGA']] as const) {
    const list = paid.filter((x) => x.g === g);
    await accrual(`JE_Accrual_${n}_${tag}.xlsx`, list, 'fixed', A(expKey), `Accrual of Al Marai Dubai salaries for ${mm}/${yy} # ${tagG}`, g === 'OPS');
    await payment(`JE_Payment_${n}_${tag}.xlsx`, list, (x) => (sep ? x.net - x.ot - x.meal : x.net), `Salary Payment – ${long} ${yy} # ${tagG}`);
  }
  for (const [key, n, word, acct] of [['ot', 'Overtime', 'overtime', 'ot'], ['meal', 'Meal', 'meal allowance', 'meal']] as const) {
    await accrual(`JE_Accrual_${n}_${tag}.xlsx`, rows, key, A(acct), `Accrual of Al Marai Dubai ${word} for ${mm}/${yy} # O&P`);
    if (sep) await payment(`JE_Payment_${n}_${tag}.xlsx`, paid, (x) => x[key], `${n} Payment – ${long} ${yy} # O&P`);
  }
  const av = rows.filter((x) => x.adv !== 0);
  if (av.length) {
    const label = `Staff Advance Allocation – ${short.toUpperCase()} ${yy}`;
    const j = await journal(ad, A('journal'), label, [
      ...av.map((x) => ({ account: A('adv'), partner: x.partner, debit: 0, credit: x.adv })),
      ...av.map((x) => ({ account: A('accrued'), partner: x.partner, debit: x.adv, credit: 0 })),
    ]);
    add(`JE_Staff_Advances_${tag}.xlsx`, 'Allocation', av.length, j.total, j.buf);
  }

  // review notes
  const notes: Note[] = [];
  const held = paid.filter((x) => Math.abs(x.earn - x.ded - x.net) >= 1);
  if (held.length) notes.push({ text: 'Net salary does not equal earnings minus deductions (possibly salary on hold). Check before paying: ' + held.map((x) => `${x.name} (${x.net.toLocaleString()})`).join(', ') });
  const zero = rows.filter((x) => x.net === 0);
  if (zero.length) notes.push({ text: 'Net salary is zero, so left out of salary accrual and payment: ' + zero.map((x) => x.name).join(', ') });
  const otd = rows.filter((x) => x.code in data.otRep && Math.abs(data.otRep[x.code] - x.ot) >= 0.05);
  if (otd.length) notes.push({ text: 'Overtime differs from the Overtime sheet (payroll figure used): ' + otd.map((x) => `${x.name}: payroll ${x.ot}, sheet ${data.otRep[x.code]}`).join('; ') });
  const unc = rows.filter((x) => !emp[x.code].confirmed);
  if (unc.length) notes.push({ text: 'Partner names not yet confirmed against Odoo: ' + unc.map((x) => x.partner).join(', ') });
  const bal = sum(paid.map((x) => x.fixed + x.ot + x.meal - x.adv - x.net));
  if (Math.abs(bal) >= 1)
    notes.push({ text: `Accrued salaries account: these entries leave a net ${bal > 0 ? 'credit' : 'debit'} of ${Math.abs(bal).toLocaleString()} AED. It comes from items with no accrual file (arrears, incentives, reimbursements) and deductions with no entry (unpaid leave, sick pay adjustment, GPSSA, holds).` });
  notes.push({ text: 'In Odoo use Import records, press Test first, and review each entry while it is still a draft. The analytic distribution (second sheet of the Operations accrual) is entered by hand.' });
  return { files, notes };
}

export async function zipFiles(files: OutFile[]): Promise<Blob> {
  const JSZip = (await import('jszip')).default;
  const z = new JSZip();
  files.forEach((f) => z.file(f.name, f.buf));
  return z.generateAsync({ type: 'blob' });
}
