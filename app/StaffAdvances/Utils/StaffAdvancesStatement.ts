'use client';

// Employee statement (to send to the employee): what he was charged, what he paid, what is still open — as PDF and Excel.

import { addArabicFont } from '@/app/Components/Pdf/shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { exportStyledExcelWorkbook } from '@/app/Components/Export/ExcelExport';
import { CATEGORIES, fmtDate, isZero, money, round2, type AdvData, type AdvLine } from './StaffAdvancesTypes';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';

type RGB = [number, number, number];
const C = {
  ink: [15, 23, 42] as RGB,
  text: [51, 65, 85] as RGB,
  gray: [100, 116, 139] as RGB,
  line: [226, 232, 240] as RGB,
  head: [241, 245, 249] as RGB,
  white: [255, 255, 255] as RGB,
  green: [21, 128, 61] as RGB,
  red: [185, 28, 28] as RGB,
};

const catRank = (c: string) => {
  const i = CATEGORIES.indexOf(c);
  return i === -1 ? CATEGORIES.length : i;
};

function build(employee: string, data: AdvData) {
  const lines = data.lines.filter((l) => l.employee === employee);
  const payments = data.payments.filter((p) => p.employee === employee).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.no - b.no));
  const openLines = lines.filter((l) => !isZero(l.open)).sort((a, b) => catRank(a.category) - catRank(b.category) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || Number(!isZero(b.paid)) - Number(!isZero(a.paid)));

  const byCat = new Map<string, { count: number; charged: number; paid: number; open: number }>();
  for (const l of lines) {
    const k = l.category || 'OTHER';
    const g = byCat.get(k) || { count: 0, charged: 0, paid: 0, open: 0 };
    g.count += 1;
    g.charged += l.amount;
    g.paid += l.paid;
    g.open += l.open;
    byCat.set(k, g);
  }
  const cats = Array.from(byCat.entries())
    .map(([category, g]) => ({ category, count: g.count, charged: round2(g.charged), paid: round2(g.paid), open: round2(g.open) }))
    .filter((g) => !isZero(g.open) || !isZero(g.paid))
    .sort((a, b) => b.charged - a.charged || a.category.localeCompare(b.category));

  const totals = {
    charged: round2(lines.reduce((s, l) => s + l.amount, 0)),
    paid: round2(lines.reduce((s, l) => s + l.paid, 0)),
    open: round2(lines.reduce((s, l) => s + l.open, 0)),
  };
  const dates = lines.map((l) => l.date).filter(Boolean).sort();
  return { lines, payments, openLines, cats, totals, from: dates[0] || '', to: dates[dates.length - 1] || '' };
}

/** 'open' = only the lines that are still open; 'all' = every line of the employee (settled ones too) + his payments. */
export type StatementScope = 'open' | 'all';

const fileSafe = (s: string) => s.replace(/[^\w\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
const todayIso = () => new Date().toISOString().slice(0, 10);

export async function exportStaffAdvanceStatementPdf(employee: string, data: AdvData, scope: StatementScope = 'open') {
  const { lines, payments, openLines, cats, totals, from, to } = build(employee, data);
  const all = scope === 'all';
  // every line: by category, then oldest first
  const listLines = all ? [...lines].sort((a, b) => catRank(a.category) - catRank(b.category) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) : openLines;

  const jsPDF = (await import('jspdf')).default;
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;
  const run = (doc: any, opts: any) => (typeof doc.autoTable === 'function' ? doc.autoTable(opts) : autoTable(doc, opts));

  const doc = new jsPDF('p', 'mm', 'a4');
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  doc.setProperties({ title: `Staff Advance Statement - ${employee}` });
  await addArabicFont(doc);

  const margin = 11; // narrow side margins so the tables use the page width
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - margin * 2;

  // ── header ──
  let y = 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...C.gray);
  doc.text('ALMARAI ALARABIA TRADING', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(`Statement date: ${fmtDate(todayIso())}`, margin + contentW, y, { align: 'right' });
  y += 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...C.ink);
  doc.text('Staff Advance Statement', margin, y);
  y += 4;
  doc.setDrawColor(...C.ink);
  doc.setLineWidth(0.6);
  doc.line(margin, y, margin + contentW, y);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.gray);
  doc.text('Employee', margin, y);
  if (from) doc.text('Period', margin + contentW, y, { align: 'right' });
  y += 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(...C.ink);
  doc.text(employee, margin, y);
  if (from) {
    doc.setFontSize(10);
    doc.setTextColor(...C.text);
    doc.text(`${fmtDate(from)} - ${fmtDate(to)}`, margin + contentW, y, { align: 'right' });
  }
  y += 8;

  // ── totals ──
  const cells: [string, number, RGB][] = [
    ['Total charged', totals.charged, C.ink],
    ['Total paid', totals.paid, C.ink],
    ['Open balance', totals.open, totals.open > 0.004 ? C.red : C.green],
  ];
  const cw = contentW / 3;
  doc.setDrawColor(...C.line);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, 18, 1.5, 1.5, 'S');
  cells.forEach(([label, value, color], i) => {
    const x = margin + i * cw;
    if (i > 0) doc.line(x, y + 3, x, y + 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...C.gray);
    doc.text(label, x + cw / 2, y + 6.5, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...color);
    doc.text(`${money(value)} AED`, x + cw / 2, y + 13.5, { align: 'center' });
  });
  y += 18 + 10;

  const styles = {
    font: 'helvetica',
    fontSize: 8,
    textColor: C.text,
    valign: 'middle',
    halign: 'center',
    cellPadding: { top: 2.2, bottom: 2.2, left: 2, right: 2 },
    lineColor: C.line,
    lineWidth: { top: 0, bottom: 0.2, left: 0, right: 0 },
    overflow: 'linebreak',
  };
  const headStyles = { fillColor: C.head, textColor: C.gray, fontStyle: 'bold', fontSize: 7, lineWidth: { top: 0, bottom: 0.2, left: 0, right: 0 } };
  const footStyles = { fillColor: C.white, textColor: C.ink, fontStyle: 'bold', fontSize: 8.5, lineColor: C.ink, lineWidth: { top: 0.5, bottom: 0, left: 0, right: 0 } };
  const money$ = (v: number) => (isZero(v) ? '-' : money(v));

  const section = (title: string, newPage = false) => {
    if (newPage) {
      doc.addPage();
      y = 18;
    } else if (y > pageH - 45) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...C.ink);
    doc.text(title, margin, y);
    y += 3;
  };
  const note = (text: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...C.gray);
    doc.text(text, margin, y + 5);
    y += 13;
  };

  // ── balance by category ──
  if (cats.length) {
    section('Balance by category');
    run(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 16 },
      head: [['Category', 'Lines', 'Charged', 'Paid', 'Open']],
      body: cats.map((g) => [g.category, String(g.count), money(g.charged), money$(g.paid), money(g.open)]),
      foot: [['Total', String(cats.reduce((t, g) => t + g.count, 0)), money(totals.charged), money$(totals.paid), money(totals.open)]],
      showFoot: 'lastPage',
      theme: 'plain',
      styles,
      headStyles,
      footStyles,
      columnStyles: { 1: { cellWidth: 24 }, 2: { cellWidth: 38 }, 3: { cellWidth: 38 }, 4: { cellWidth: 38, fontStyle: 'bold' } },
    });
    y = (doc as any).lastAutoTable.finalY + 11;
  }

  // ── the lines, grouped by category (open ones only, or all of them) ──
  section(all ? 'All transactions' : 'Open lines', listLines.length > 0);
  if (listLines.length === 0) note(all ? 'No transactions.' : 'No open lines.');
  else {
    const body: any[] = [];
    const groups = new Map<string, AdvLine[]>();
    listLines.forEach((l) => groups.set(l.category || 'OTHER', [...(groups.get(l.category || 'OTHER') || []), l]));
    groups.forEach((list, cat) => {
      body.push([
        { content: `${cat}  (${list.length})`, colSpan: 5, styles: { halign: 'left', fontStyle: 'bold', fontSize: 7.5, textColor: C.ink, fillColor: C.head } },
        { content: money(round2(list.reduce((t, l) => t + l.open, 0))), styles: { halign: 'center', fontStyle: 'bold', fontSize: 7.5, textColor: C.ink, fillColor: C.head } },
      ]);
      list.forEach((l) => body.push([fmtDate(l.date), l.reference || '-', l.description || '-', money(l.amount), money$(l.paid), money(l.open)]));
    });
    run(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 16 },
      head: [['Date', 'Reference', 'Description', 'Amount', 'Paid', 'Open']],
      body,
      foot: [['', '', 'Total', money(round2(listLines.reduce((t, l) => t + l.amount, 0))), money$(round2(listLines.reduce((t, l) => t + l.paid, 0))), money(round2(listLines.reduce((t, l) => t + l.open, 0)))]],
      showFoot: 'lastPage',
      theme: 'plain',
      styles,
      headStyles,
      footStyles,
      columnStyles: {
        0: { cellWidth: 23 },
        1: { cellWidth: 36, fontSize: 7.5 },
        2: { font: 'Amiri', fontSize: 8.5 },
        3: { cellWidth: 24 },
        4: { cellWidth: 22, textColor: C.green },
        5: { cellWidth: 26, fontStyle: 'bold', textColor: C.ink },
      },
      didParseCell: (d: any) => {
        if (d.section === 'body' && d.column.index === 5 && d.cell.colSpan === 1 && Number(String(d.cell.raw).replace(/,/g, '')) < 0) d.cell.styles.textColor = C.green;
      },
    });
    y = (doc as any).lastAutoTable.finalY + 11;
  }

  // ── payments ──
  if (all && payments.length > 0) {
    section('Payments', true);
    const body: any[] = [];
    payments.forEach((p) => {
      body.push([
        { content: `Payment #${p.no}  |  ${fmtDate(p.date)}${p.note ? `  |  ${p.note}` : ''}`, colSpan: 3, styles: { halign: 'left', fontStyle: 'bold', fontSize: 7.5, textColor: C.ink, fillColor: C.head } },
        { content: money(p.total), styles: { halign: 'center', fontStyle: 'bold', fontSize: 7.5, textColor: C.green, fillColor: C.head } },
      ]);
      p.allocations.forEach((a) => body.push([fmtDate(a.date), a.reference || '-', `${a.category ? a.category + ' - ' : ''}${a.description || ''}`, money(a.amount)]));
      const rest = round2(p.total - p.allocations.reduce((t, a) => t + a.amount, 0));
      if (rest > 0.004) body.push(['-', '-', 'Credit from a deleted line', money(rest)]);
    });
    run(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 16 },
      head: [['Line date', 'Reference', 'Description', 'Paid']],
      body,
      foot: [['', '', 'Total paid', money(round2(payments.reduce((t, p) => t + p.total, 0)))]],
      showFoot: 'lastPage',
      theme: 'plain',
      styles,
      headStyles,
      footStyles,
      columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 38, fontSize: 7.5 }, 2: { font: 'Amiri', fontSize: 8.5 }, 3: { cellWidth: 30 } },
    });
  }

  // ── page numbers ──
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...C.gray);
    doc.text(`${employee}  |  ${all ? 'All transactions' : 'Open lines only'}`, margin, pageH - 8);
    doc.text(`Page ${i} of ${total}`, pageW - margin, pageH - 8, { align: 'right' });
  }

  saveTrackedPdf(doc, `Staff_Advance_Statement_${fileSafe(employee)}_${all ? 'All' : 'Open'}_${todayIso()}.pdf`);
}

export async function exportStaffAdvanceStatementExcel(employee: string, data: AdvData) {
  const { payments, openLines, cats, totals } = build(employee, data);
  const summary = [
    ...cats.map((g) => ({ Category: g.category, Lines: g.count, Charged: g.charged, Paid: g.paid, Open: g.open })),
    { Category: 'TOTAL', Lines: cats.reduce((s, g) => s + g.count, 0), Charged: totals.charged, Paid: totals.paid, Open: totals.open },
  ];
  const open = openLines.map((l) => ({ Date: fmtDate(l.date), Reference: l.reference, Category: l.category, Description: l.description, Amount: l.amount, Paid: l.paid, Open: l.open }));
  const pays = payments.flatMap((p) => {
    const rows = p.allocations.map((a) => ({ Payment: `#${p.no}`, 'Payment Date': fmtDate(p.date), Note: p.note, 'Line Date': fmtDate(a.date), Reference: a.reference, Category: a.category, Description: a.description, Amount: a.amount }));
    const rest = round2(p.total - p.allocations.reduce((t, a) => t + a.amount, 0));
    if (rest > 0.004) rows.push({ Payment: `#${p.no}`, 'Payment Date': fmtDate(p.date), Note: p.note, 'Line Date': '', Reference: '', Category: '', Description: 'Credit from a deleted line', Amount: rest });
    return rows;
  });
  const sheets = [
    { name: 'Summary', data: summary, options: { numericColumns: ['Charged', 'Paid', 'Open'] } },
    { name: 'Open Lines', data: open.length ? open : [{ Date: '', Reference: '', Category: '', Description: 'No open lines', Amount: 0, Paid: 0, Open: 0 }], options: { numericColumns: ['Amount', 'Paid', 'Open'] } },
  ];
  if (pays.length) sheets.push({ name: 'Payments', data: pays as any, options: { numericColumns: ['Amount'] } });
  await exportStyledExcelWorkbook(sheets as any, `Staff_Advance_Statement_${fileSafe(employee)}_${todayIso()}`);
}
