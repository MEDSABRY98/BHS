'use client';

// Comparison tab exports.
//  • exportComparisonExcel — one sheet: the comparison table (AED and % of sales for each month + the change).
//  • exportComparisonPdf   — a landscape "P&L review" deck: cover charts, key figures, the comparison table,
//    the expense-lines chart, then an income statement page and a bridge (waterfall) chart page for every month.
// The PDF is drawn with jsPDF directly (vector shapes + text), so it stays sharp and needs no screenshots.

import { NET_SALES_KEY, type Section } from './FinancialReportsTypes';
import { visibleRowIndexes, type Statement } from './IncomeStatement';
import { exportStyledExcel } from '@/app/Components/Export/ExcelExport';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { prepareArabicDoc } from '@/app/Components/Pdf/Shared';
import { drawPdfRunningHeader } from '@/app/Components/Pdf/PdfHeader';

export type ComparisonItem = { month: { id: number; name: string }; st: Statement };

// Printed on the cover and in the page footers.
const COMPANY_NAME = 'Almarai Alarabia Trading';
const COMPANY_PLACE = 'Dubai';

const r2 = (n: number) => Math.round(n * 100) / 100;
const today = () => new Date().toISOString().split('T')[0];
const safeName = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const fileBase = (items: ComparisonItem[]) => `Comparison_${items.map((i) => safeName(i.month.name)).join('_vs_')}_${today()}`;

// ───────────────────────────── Excel ─────────────────────────────

export async function exportComparisonExcel(items: ComparisonItem[]) {
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const showChange = items.length >= 2;

  const rows = visibleRowIndexes(items.map((it) => it.st)).map((i) => {
    const row = first.st.rows[i];
    const rec: Record<string, unknown> = { 'Financial Item': row.label };
    for (const { month, st } of items) {
      rec[`${month.name} AED`] = r2(st.rows[i].amount);
      rec[`${month.name} % of Sales`] = r2(st.rows[i].pct * 100);
    }
    if (showChange) {
      const a = first.st.rows[i].amount;
      const diff = last.st.rows[i].amount - a;
      rec['Change AED'] = r2(diff);
      rec['Change %'] = a === 0 ? '' : r2((diff / Math.abs(a)) * 100);
    }
    return rec;
  });

  await exportStyledExcel(rows, fileBase(items), {
    sheetName: 'Comparison',
    columnWidth: 20,
    numericColumns: Object.keys(rows[0]).filter((k) => k !== 'Financial Item'),
  });
}

// ───────────────────────────── PDF ─────────────────────────────

type RGB = [number, number, number];
const W = 960;
const H = 540;
const MX = 54;
const CW = W - MX * 2;

const INK: RGB = [17, 17, 17];
const ORANGE: RGB = [217, 119, 87];
const GREY: RGB = [115, 115, 115];
const LIGHT: RGB = [226, 226, 222];
const TOTAL_FILL: RGB = [243, 243, 240];
const INCOME_GREY: RGB = [165, 165, 165];
const WHITE: RGB = [255, 255, 255];
// first month is black, the last (most recent) is orange when two are compared, more months cycle through the rest
const PALETTE: RGB[] = [INK, ORANGE, [138, 138, 138], [201, 168, 76], [70, 110, 160], [90, 150, 110], [150, 90, 160], [60, 60, 60]];
const colorOf = (i: number) => PALETTE[i % PALETTE.length];

// number formats: negatives in brackets, zero as a dash
const small = (n: number) => (Math.abs(n) < 0.5 ? 0 : n);
const fmt0 = (n: number) => {
  const v = Math.round(n);
  if (v === 0) return '–';
  const s = Math.abs(v).toLocaleString('en-US');
  return v < 0 ? `(${s})` : s;
};
const k1 = (n: number) => (Math.abs(n) / 1000).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const plain = (n: number) => Math.abs(Math.round(n)).toLocaleString('en-US');
const fmtK = (n: number) => (Math.round(n / 100) < 0 ? `(${k1(n)}K)` : `${k1(small(n))}K`);
const fmtP = (n: number) => {
  const v = Math.round(n * 1000) / 10;
  return v < 0 ? `(${Math.abs(v).toFixed(1)}%)` : `${v.toFixed(1)}%`;
};
const signed = (n: number, body: string) => (n > 0 ? `+${body}` : n < 0 ? `-${body}` : body);

type Doc = any; // jsPDF instance (loaded on demand)
type TxtOpts = { size?: number; bold?: boolean; color?: RGB; align?: 'left' | 'center' | 'right'; space?: number };

function txt(doc: Doc, s: string | string[], x: number, y: number, o: TxtOpts = {}) {
  doc.setFont('helvetica', o.bold ? 'bold' : 'normal');
  doc.setFontSize(o.size ?? 9);
  doc.setTextColor(...(o.color ?? INK));
  doc.setCharSpace(o.space ?? 0);
  doc.text(s, x, y, { align: o.align ?? 'left' });
  if (o.space) doc.setCharSpace(0);
}
const rect = (doc: Doc, x: number, y: number, w: number, h: number, c: RGB) => {
  if (w <= 0 || h <= 0) return;
  doc.setFillColor(...c);
  doc.rect(x, y, w, h, 'F');
};
const hline = (doc: Doc, x1: number, x2: number, y: number, c: RGB, w = 0.6) => {
  doc.setDrawColor(...c);
  doc.setLineWidth(w);
  doc.line(x1, y, x2, y);
};
const wrap = (doc: Doc, s: string, width: number, size: number, bold = false): string[] => {
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  return doc.splitTextToSize(s, width);
};

function pageHead(doc: Doc, eyebrow: string, title: string) {
  drawPdfRunningHeader(doc, 'Income Statement Comparison');
  txt(doc, eyebrow.toUpperCase(), MX, 63, { size: 8.5, bold: true, color: ORANGE, space: 1.4 });
  let size = 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(size);
  while (size > 14 && doc.getTextWidth(title) > CW) {
    size -= 1;
    doc.setFontSize(size);
  }
  txt(doc, title, MX, 88, { size, bold: true });
  hline(doc, MX, W - MX, 102, INK, 0.8);
  rect(doc, MX, 102, 46, 2.4, ORANGE);
}

/** Drops "Cost of Goods Sold" → "COGS" etc. so the bridge labels stay short. */
function shortLabel(label: string) {
  const map: Record<string, string> = {
    'Cost of Goods Sold': 'COGS',
    'General & Administrative Expenses': 'G&A',
    'General & Administrative': 'G&A',
    'Other Operating Income / Expenses': 'Other Inc.',
    'Other Operating Income': 'Other Inc.',
    'Depreciation & Amortization': 'D&A',
    'Selling & Distribution Expenses': 'Selling & Dist.',
    'Selling & Distribution': 'Selling & Dist.',
  };
  return map[label] ?? label.replace(/ Expenses$/, '');
}

const pctChange = (a: number, z: number) => (a === 0 ? null : (z - a) / Math.abs(a));

export async function exportComparisonPdf(items: ComparisonItem[], sections: Section[]) {
  if (items.length === 0) return;
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;

  const doc: Doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [W, H] });
  await prepareArabicDoc(doc); // Arabic font + order
  const n = items.length;
  const first = items[0];
  const last = items[n - 1];
  const names = items.map((i) => i.month.name);
  const period = n === 1 ? names[0] : n === 2 ? `${names[0]} & ${names[1]}` : `${names.slice(0, -1).join(', ')} & ${names[n - 1]}`;
  const company = `${COMPANY_NAME.toUpperCase()} / ${COMPANY_PLACE}`;

  const newPage = () => doc.addPage([W, H], 'landscape');
  const sectionOf = (key?: string) => sections.find((s) => s.key === key);
  const margin = (st: Statement, v: number) => (st.netSales ? v / st.netSales : 0);

  // ── 1 · cover with three charts ──
  coverPage();
  // ── 2 · key figures ──
  newPage();
  keyFigures();
  // ── 3 · comparison table ──
  newPage();
  comparisonTable();
  // ── 4 · expense lines ──
  const expenseLines = first.st.rows
    .map((row, i) => ({ row, i, sec: sectionOf(row.line) }))
    .filter((x) => x.row.kind === 'line' && x.sec && x.sec.sign === 'expense' && x.sec.block !== 'gross')
    .filter((x) => items.some((it) => Math.abs(it.st.rows[x.i].amount) > 0.004));
  if (expenseLines.length > 0) {
    newPage();
    expenseChart(expenseLines.map((x) => x.i));
  }
  // ── 5+ · every month: income statement, then bridge ──
  items.forEach((it, idx) => {
    newPage();
    monthStatement(it);
    newPage();
    monthBridge(it, idx);
  });

  // page numbers (not on the cover)
  const total = doc.getNumberOfPages();
  for (let p = 2; p <= total; p++) {
    doc.setPage(p);
    txt(doc, String(p), W - MX, H - 28, { size: 8, color: GREY, align: 'right' });
  }

  saveTrackedPdf(doc, `${fileBase(items)}.pdf`);

  // ───────── page builders (closures over the data above) ─────────

  function coverPage() {
    txt(doc, company, MX, 58, { size: 8, bold: true, color: ORANGE, space: 1.2 });
    txt(doc, 'Profit & Loss', MX, 124, { size: 36, bold: true });
    txt(doc, 'Review', MX, 164, { size: 36, bold: true });
    rect(doc, MX, 184, 84, 3, ORANGE);
    hline(doc, MX, MX + 196, 214, INK, 0.6);
    const lines = wrap(doc, period, 196, 14, true);
    txt(doc, lines, MX, 240, { size: 14, bold: true, color: ORANGE });
    txt(doc, 'Management accounts · AED', MX, 240 + lines.length * 17 + 8, { size: 9.5, color: GREY });

    const metrics = [
      { title: 'NET SALES, AED', get: (st: Statement) => st.netSales, pct: false },
      { title: 'GROSS PROFIT, AED', get: (st: Statement) => st.grossProfit, pct: true },
      { title: 'NET PROFIT, AED', get: (st: Statement) => st.netProfit, pct: true },
    ];
    const all = metrics.flatMap((m) => items.map((it) => m.get(it.st)));
    const maxPos = Math.max(1, ...all.filter((v) => v > 0));
    const maxNeg = Math.max(0, ...all.filter((v) => v < 0).map((v) => -v));
    const zoneTop = 140;
    const usable = 440 - zoneTop - (maxNeg > 0 ? 40 : 0);
    const scale = usable / (maxPos + maxNeg);
    const baseline = zoneTop + maxPos * scale;
    const x0 = 300;
    const colW = (W - MX - x0) / 3;

    metrics.forEach((m, c) => {
      const colX = x0 + c * colW;
      txt(doc, m.title, colX + 4, 58, { size: 8, bold: true, color: GREY, space: 1.2 });
      const slot = colW / n;
      const barW = Math.min(60, slot * 0.62);
      items.forEach((it, i) => {
        const v = m.get(it.st);
        const cx = colX + slot * (i + 0.5);
        const h = Math.abs(v) * scale;
        rect(doc, cx - barW / 2, v >= 0 ? baseline - h : baseline, barW, h, colorOf(i));
        const pctTxt = fmtP(margin(it.st, v));
        const pctColor = i === 0 ? GREY : colorOf(i);
        if (v >= 0) {
          txt(doc, fmtK(v), cx, baseline - h - 7, { size: 10.5, bold: true, align: 'center' });
          if (m.pct) txt(doc, pctTxt, cx, baseline - h - 21, { size: 9, color: pctColor, align: 'center' });
        } else {
          if (m.pct) txt(doc, pctTxt, cx, baseline + h + 14, { size: 9, color: pctColor, align: 'center' });
          txt(doc, fmtK(v), cx, baseline + h + (m.pct ? 28 : 14), { size: 10.5, bold: true, align: 'center' });
        }
        txt(doc, names[i], cx, 482, { size: 9, align: 'center' });
      });
      hline(doc, colX + 2, colX + colW - 2, baseline, INK, 0.7);
    });
  }

  function keyFigures() {
    pageHead(doc, 'Executive summary', n >= 2 ? `Key figures: ${n === 2 ? `${last.month.name} against ${first.month.name}` : `${first.month.name} to ${last.month.name}`}` : `Key figures: ${first.month.name}`);
    const trade = first.st.rows.findIndex((r) => r.kind === 'line' && /trade\s*spend/i.test(r.label));
    type Card = { title: string; get: (st: Statement) => number; fmt: (v: number) => string; change: 'pct' | 'abs' | 'pts' };
    const cards: Card[] = [
      { title: 'NET SALES', get: (st) => st.netSales, fmt: fmtK, change: 'pct' },
      { title: 'GROSS PROFIT', get: (st) => st.grossProfit, fmt: fmtK, change: 'pct' },
      { title: 'GROSS MARGIN', get: (st) => margin(st, st.grossProfit), fmt: fmtP, change: 'pts' },
      ...(trade >= 0 ? [{ title: 'TRADE SPEND, % OF SALES', get: (st: Statement) => st.rows[trade].pct, fmt: fmtP, change: 'pts' as const }] : []),
      { title: 'EBITDA', get: (st) => st.ebitda, fmt: fmtK, change: 'abs' },
      { title: 'EBITDA MARGIN', get: (st) => margin(st, st.ebitda), fmt: fmtP, change: 'pts' },
      { title: 'NET PROFIT', get: (st) => st.netProfit, fmt: fmtK, change: 'abs' },
      { title: 'NET MARGIN', get: (st) => margin(st, st.netProfit), fmt: fmtP, change: 'pts' },
    ];
    const cols = 4;
    const gap = 14;
    const cardW = (CW - gap * (cols - 1)) / cols;
    const rows = Math.ceil(cards.length / cols);
    const avail = 372;
    const cardH = Math.min(142, (avail - gap * (rows - 1)) / rows);
    const perMonth = Math.min(36, (cardH - 44 - 32) / n);

    cards.forEach((c, k) => {
      const x = MX + (k % cols) * (cardW + gap);
      const y = 124 + Math.floor(k / cols) * (cardH + gap);
      doc.setDrawColor(...INK);
      doc.setLineWidth(0.9);
      doc.rect(x, y, cardW, cardH);
      txt(doc, wrap(doc, c.title, cardW - 28, 7.5, true), x + 14, y + 20, { size: 7.5, bold: true, color: GREY, space: 1 });
      const vals = items.map((it) => c.get(it.st));
      const maxAbs = Math.max(1e-9, ...vals.map((v) => Math.abs(v)));
      const barMax = cardW - 28;
      items.forEach((it, i) => {
        const yy = y + 46 + i * perMonth;
        txt(doc, it.month.name, x + 14, yy, { size: 8.5, color: GREY });
        txt(doc, c.fmt(vals[i]), x + cardW - 14, yy, { size: 10.5, bold: true, align: 'right' });
        rect(doc, x + 14, yy + 5, (Math.abs(vals[i]) / maxAbs) * barMax, 3.2, colorOf(i));
      });
      if (n >= 2) {
        const a = vals[0];
        const z = vals[n - 1];
        let label = '–';
        if (c.change === 'pct') {
          const p = pctChange(a, z);
          if (p !== null) label = signed(p, `${Math.abs(p * 100).toFixed(1)}%`);
        } else if (c.change === 'abs') {
          label = signed(z - a, `${k1(z - a)}K`);
        } else {
          label = signed(z - a, `${Math.abs((z - a) * 100).toFixed(1)} pts`);
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        const bw = doc.getTextWidth(label) + 14;
        const by = y + cardH - 24;
        doc.setFillColor(...colorOf(n - 1));
        doc.roundedRect(x + 14, by, bw, 14, 7, 7, 'F');
        txt(doc, label, x + 14 + bw / 2, by + 10, { size: 8, bold: true, color: WHITE, align: 'center' });
      }
    });
  }

  function tableStyles(extra: Record<string, unknown> = {}) {
    return {
      theme: 'plain' as const,
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: { top: 4, bottom: 4, left: 6, right: 6 }, textColor: INK, lineWidth: 0, halign: 'right' as const, valign: 'middle' as const },
      headStyles: { fontStyle: 'bold' as const, fontSize: 8, textColor: GREY },
      ...extra,
    };
  }

  function comparisonTable() {
    pageHead(doc, 'Comparison · Table', n === 2 ? `Income statement, ${first.month.name} vs ${last.month.name}` : n > 2 ? 'Income statement comparison' : `Income statement, ${first.month.name}`);
    const showChange = n >= 2;
    const head1: any[] = [{ content: 'Financial item', rowSpan: 2, styles: { halign: 'left' } }];
    const head2: any[] = [];
    items.forEach((it) => {
      head1.push({ content: it.month.name, colSpan: 2, styles: { halign: 'center' } });
      head2.push('AED', '% sales');
    });
    if (showChange) {
      head1.push({ content: 'Change', colSpan: 2, styles: { halign: 'center' } });
      head2.push('AED', '%');
    }
    const shownIdx = visibleRowIndexes(items.map((it) => it.st));
    const body = shownIdx.map((i) => {
      const row = first.st.rows[i];
      const cells: string[] = [row.label];
      items.forEach((it) => cells.push(fmt0(it.st.rows[i].amount), fmtP(it.st.rows[i].pct)));
      if (showChange) {
        const a = row.amount;
        const diff = last.st.rows[i].amount - a;
        cells.push(Math.round(diff) === 0 ? '–' : signed(diff, Math.abs(Math.round(diff)).toLocaleString('en-US')), a === 0 ? '–' : signed(diff, `${Math.abs((diff / Math.abs(a)) * 100).toFixed(1)}%`));
      }
      return cells;
    });
    autoTable(doc, {
      ...tableStyles(),
      startY: 122,
      margin: { left: MX, right: MX, top: 50, bottom: 56 },
      head: [head1, head2],
      body,
      columnStyles: { 0: { halign: 'left', cellWidth: n >= 4 ? 150 : 210 } },
      didParseCell: (d: any) => {
        if (d.section === 'body' && first.st.rows[shownIdx[d.row.index]].kind === 'total') {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = TOTAL_FILL;
        }
      },
      didDrawCell: (d: any) => {
        if (d.section === 'body') hline(doc, d.cell.x, d.cell.x + d.cell.width, d.cell.y + d.cell.height, LIGHT, 0.4);
        if (d.section === 'head' && d.row.index === 1) hline(doc, d.cell.x, d.cell.x + d.cell.width, d.cell.y + d.cell.height, INK, 0.8);
      },
    });
  }

  function expenseChart(rowIdx: number[]) {
    pageHead(doc, 'Comparison · Expense lines', n === 1 ? `All Expenses, ${first.month.name}` : n === 2 ? `All Expenses, ${first.month.name} vs ${last.month.name}` : `All Expenses, ${first.month.name} to ${last.month.name}`);
    const g = rowIdx.length;
    const groupW = CW / g;
    const barW = Math.min(44, (groupW - 16) / n - 3);
    const fs = barW >= 40 ? 8.5 : 7.5;
    const totals = items.map((it) => rowIdx.reduce((sum, ri) => sum + Math.abs(it.st.rows[ri].amount), 0)); // total expenses per month
    const maxV = Math.max(1, ...rowIdx.flatMap((i) => items.map((it) => Math.abs(it.st.rows[i].amount))));
    const baseline = 416;
    const scale = (baseline - 160) / maxV;
    hline(doc, MX, W - MX, baseline, INK, 0.7);
    rowIdx.forEach((ri, gi) => {
      const gx = MX + gi * groupW;
      const bars = barW * n + 3 * (n - 1);
      const startX = gx + (groupW - bars) / 2;
      items.forEach((it, i) => {
        const v = Math.abs(it.st.rows[ri].amount);
        const bx = startX + i * (barW + 3);
        const h = v * scale;
        rect(doc, bx, baseline - h, barW, h, colorOf(i));
        const share = totals[i] ? v / totals[i] : 0;
        txt(doc, fmt0(v), bx + barW / 2, baseline - h - 14, { size: fs, bold: true, align: 'center' });
        txt(doc, fmtP(share), bx + barW / 2, baseline - h - 4, { size: fs - 0.5, color: i === 0 ? GREY : colorOf(i), align: 'center' });
      });
      const label = wrap(doc, shortLabel(first.st.rows[ri].label), groupW - 8, 8.5, true).slice(0, 3);
      txt(doc, label, gx + groupW / 2, baseline + 16, { size: 8.5, bold: true, align: 'center' });
    });
  }

  function monthStatement(it: ComparisonItem) {
    const { month, st } = it;
    txt(doc, month.name.toUpperCase(), MX, 56, { size: 8.5, bold: true, color: ORANGE, space: 1.4 });
    txt(doc, 'Income statement', MX, 88, { size: 22, bold: true });
    rect(doc, MX, 98, 46, 2.4, ORANGE);
    const kpis: [string, string][] = [
      ['Net Sales', fmtK(st.netSales)],
      ['Gross margin', fmtP(margin(st, st.grossProfit))],
      ['EBITDA margin', fmtP(margin(st, st.ebitda))],
      ['Net margin', fmtP(margin(st, st.netProfit))],
    ];
    const lw = 232;
    kpis.forEach(([label, value], i) => {
      const y = 160 + i * 34;
      txt(doc, label, MX, y, { size: 10, color: GREY });
      txt(doc, value, MX + lw, y + 1, { size: 17, bold: true, align: 'right' });
      hline(doc, MX, MX + lw, y + 12, LIGHT, 0.4);
    });
    hline(doc, MX, MX + lw, 160 + kpis.length * 34 + 6, INK, 0.8);
    txt(doc, fmtK(st.netProfit), MX, 160 + kpis.length * 34 + 52, { size: 30, bold: true, color: st.netProfit < 0 ? ORANGE : INK });
    txt(doc, 'Net profit, AED', MX, 160 + kpis.length * 34 + 68, { size: 8.5, color: GREY });

    autoTable(doc, {
      ...tableStyles(),
      startY: 50,
      margin: { left: 330, right: MX, top: 50, bottom: 56 },
      tableWidth: W - MX - 330,
      head: [['Financial item', 'AED', '% of sales']],
      body: st.rows.map((r) => [r.label, fmt0(r.amount), fmtP(r.pct)]),
      columnStyles: { 0: { halign: 'left' } },
      didParseCell: (d: any) => {
        if (d.section === 'head' && d.column.index === 0) d.cell.styles.halign = 'left';
        if (d.section !== 'body') return;
        const r = st.rows[d.row.index];
        if (r.kind !== 'total') return;
        d.cell.styles.fontStyle = 'bold';
        if (r.label === 'Net Profit') {
          d.cell.styles.fillColor = INK;
          d.cell.styles.textColor = WHITE;
        } else {
          d.cell.styles.fillColor = TOTAL_FILL;
        }
      },
      didDrawCell: (d: any) => {
        if (d.section === 'body') hline(doc, d.cell.x, d.cell.x + d.cell.width, d.cell.y + d.cell.height, LIGHT, 0.4);
        if (d.section === 'head') hline(doc, d.cell.x, d.cell.x + d.cell.width, d.cell.y + d.cell.height, INK, 0.8);
      },
    });
  }

  function monthBridge(it: ComparisonItem, idx: number) {
    const { month, st } = it;
    void idx;
    type Step = { label: string; kind: 'total' | 'cost' | 'income'; from: number; to: number; text: string };
    const steps: Step[] = [];
    let running = 0;
    for (const row of st.rows) {
      if (row.kind === 'total') {
        if (row.label === 'Profit Before Tax' && Math.abs(row.amount - st.netProfit) < 0.005) continue; // same as Net Profit: no tax booked
        steps.push({ label: row.label, kind: 'total', from: 0, to: row.amount, text: fmt0(row.amount) });
        running = row.amount;
        continue;
      }
      const sec = sectionOf(row.line);
      if (row.line === NET_SALES_KEY) {
        steps.push({ label: row.label, kind: 'total', from: 0, to: row.amount, text: fmt0(row.amount) });
        running = row.amount;
        continue;
      }
      if (!sec) continue;
      if (Math.abs(row.amount) < 0.005 && (sec.block === 'below' || sec.block === 'tax')) continue;
      const delta = sec.sign === 'income' ? row.amount : -row.amount;
      const to = running + delta;
      steps.push({ label: row.label, kind: delta >= 0 ? 'income' : 'cost', from: running, to, text: Math.abs(delta) < 0.5 ? '–' : delta > 0 ? `+${plain(delta)}` : `(${plain(delta)})` });
      running = to;
    }

    const verdict = st.netProfit < 0 ? 'a net loss of' : 'a net profit of';
    pageHead(doc, `${month.name} · Bridge`, `From sales of ${plain(st.netSales)} to ${verdict} ${plain(st.netProfit)}`);

    const hi = Math.max(0, ...steps.flatMap((s) => [s.from, s.to]));
    const lo = Math.min(0, ...steps.flatMap((s) => [s.from, s.to]));
    const zoneTop = 140;
    const zoneBottom = lo < 0 ? 396 : 420;
    const scale = (zoneBottom - zoneTop) / Math.max(1, hi - lo);
    const baseline = zoneTop + hi * scale;
    const slot = CW / steps.length;
    const barW = Math.min(46, slot * 0.62);
    hline(doc, MX, W - MX, baseline, INK, 0.7);

    steps.forEach((s, i) => {
      const cx = MX + slot * (i + 0.5);
      const yA = baseline - s.from * scale;
      const yB = baseline - s.to * scale;
      const top = Math.min(yA, yB);
      const h = Math.abs(yA - yB);
      const color = s.kind === 'total' ? INK : s.kind === 'cost' ? ORANGE : INCOME_GREY;
      if (h < 0.8) hline(doc, cx - barW / 2, cx + barW / 2, top, color, 1.2);
      else rect(doc, cx - barW / 2, top, barW, h, color);
      const aboveZero = Math.max(s.from, s.to) > 0;
      const tx = txt;
      if (aboveZero) tx(doc, s.text, cx, top - 5, { size: 8.5, bold: s.kind === 'total', align: 'center' });
      else tx(doc, s.text, cx, top + h + 11, { size: 8.5, bold: s.kind === 'total', align: 'center' });
      const label = wrap(doc, shortLabel(s.label), slot - 4, 8, s.kind === 'total').slice(0, 3);
      txt(doc, label, cx, 450, { size: 8, bold: s.kind === 'total', align: 'center' });
    });
  }
}
