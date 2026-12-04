'use client';

// Financial Categories — presentation style PDF report (landscape A4, one idea per page).
// Charts are drawn with jsPDF shapes, so the file is small and prints sharply.

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';
import { saveTrackedPdf } from '@/app/AdminControl/Code/Audit/TrackedDownload';
import { splitSel } from '@/app/SalesAnalysis/Utils/MultiSelect';
import type { InsightItem } from '@/app/FinancialCategories/Components/FinCatUi';
import { Cat, GROUP_ORDER, compact, f0, f2, monthLabel, monthlyTotals, pct1, totalsOf } from '@/app/FinancialCategories/Utils/FinCatCalculations';

type RGB = [number, number, number];
const C = {
  ink: [15, 23, 42] as RGB,
  ink2: [30, 41, 59] as RGB,
  gold: [212, 175, 55] as RGB,
  goldDark: [168, 134, 30] as RGB,
  goldSoft: [251, 248, 238] as RGB,
  green: [16, 185, 129] as RGB,
  greenDark: [4, 120, 87] as RGB,
  red: [239, 68, 68] as RGB,
  redDark: [185, 28, 28] as RGB,
  indigo: [99, 102, 241] as RGB,
  sky: [14, 165, 233] as RGB,
  slate400: [148, 163, 184] as RGB,
  slate500: [100, 116, 139] as RGB,
  slate200: [226, 232, 240] as RGB,
  slate100: [241, 245, 249] as RGB,
  slate50: [248, 250, 252] as RGB,
  white: [255, 255, 255] as RGB,
  soft: [203, 213, 225] as RGB,
};
const GROUP_COLORS: Record<string, RGB> = { 'Food FMCG': C.ink, 'Non-Food FMCG': C.gold, Water: C.sky, 'Al Hashi': C.green, Other: C.slate400 };

const W = 297;
const H = 210;
const M = 14;
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const hasArabic = (s: string) => ARABIC.test(s || '');

export interface ReportRow {
  name: string; sales: number; cost: number; paidUnits: number; freeUnits: number; returns: number; freeCost?: number;
  customers?: number; area?: string; categoryName?: string;
}
export interface FinCatReportInput {
  cats: Cat[];
  showCosts: boolean;
  filters: any;
  salespersons: ReportRow[];
  customers: ReportRow[];
  products: ReportRow[];
  insights: InsightItem[];
  generatedBy?: string;
}

// ───────────────────────── drawing helpers ─────────────────────────
function setFont(doc: jsPDF, text: string, size: number, bold = false) {
  if (hasArabic(text)) { doc.setFont('Amiri', 'normal'); doc.setFontSize(size + 1); }
  else { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); }
}
function fit(doc: jsPDF, text: string, maxW: number, size: number, bold = false): string {
  setFont(doc, text, size, bold);
  let t = String(text ?? '');
  if (doc.getTextWidth(t) <= maxW) return t;
  while (t.length > 1 && doc.getTextWidth(t + '…') > maxW) t = t.slice(0, -1);
  return t + '…';
}
function put(doc: jsPDF, text: string, x: number, y: number, size: number, color: RGB, opts: { bold?: boolean; align?: 'left' | 'center' | 'right'; maxW?: number } = {}) {
  const s = opts.maxW ? fit(doc, text, opts.maxW, size, opts.bold) : String(text ?? '');
  setFont(doc, s, size, opts.bold);
  doc.setTextColor(...color);
  doc.text(s, x, y, { align: opts.align || 'left' });
}

function chrome(doc: jsPDF, title: string, sub?: string) {
  doc.setFillColor(...C.ink); doc.rect(0, 0, W, 20, 'F');
  doc.setFillColor(...C.gold); doc.rect(0, 20, W, 1, 'F');
  put(doc, title, M, 13, 15, C.white, { bold: true });
  if (sub) put(doc, sub, W - M, 13, 8, C.gold, { align: 'right', bold: true, maxW: 160 });
}
function newSlide(doc: jsPDF, title: string, sub?: string) {
  doc.addPage('a4', 'landscape');
  chrome(doc, title, sub);
  return 30;
}

function kpi(doc: jsPDF, x: number, y: number, w: number, h: number, label: string, value: string, sub: string, dark = false, tone?: RGB) {
  doc.setFillColor(...(dark ? C.ink : C.white)); doc.setDrawColor(...(dark ? C.ink : C.slate200));
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');
  doc.setFillColor(...(tone || C.gold)); doc.rect(x, y + 4, 1.4, h - 8, 'F');
  put(doc, label.toUpperCase(), x + 7, y + 9, 7, dark ? C.gold : C.slate500, { bold: true });
  put(doc, value, x + 7, y + 21, 17, dark ? C.white : C.ink, { bold: true, maxW: w - 12 });
  put(doc, sub, x + 7, y + h - 5, 7, dark ? C.soft : C.slate500, { maxW: w - 12 });
}

function panel(doc: jsPDF, x: number, y: number, w: number, h: number, title: string, subtitle?: string) {
  doc.setFillColor(...C.white); doc.setDrawColor(...C.slate200);
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');
  put(doc, title, x + 6, y + 9, 10, C.ink, { bold: true, maxW: w - 12 });
  if (subtitle) put(doc, subtitle, x + 6, y + 14.5, 7, C.slate500, { maxW: w - 12 });
}

/** Horizontal bars (works with negative values). */
function hbars(doc: jsPDF, x: number, y: number, w: number, h: number, title: string, subtitle: string, items: { name: string; value: number; label: string }[], color: (v: number) => RGB) {
  panel(doc, x, y, w, h, title, subtitle);
  if (!items.length) { put(doc, 'No data', x + w / 2, y + h / 2, 9, C.slate400, { align: 'center' }); return; }
  const top = y + 20, bottom = y + h - 6;
  const rowH = Math.min(11, (bottom - top) / items.length);
  const nameW = Math.min(58, w * 0.38), labelW = 30;
  const x0 = x + 6 + nameW + 2, barMax = w - 12 - nameW - labelW - 4;
  const max = Math.max(...items.map(i => Math.abs(i.value)), 1);
  const hasNeg = items.some(i => i.value < 0), hasPos = items.some(i => i.value >= 0);
  const negW = hasNeg ? (hasPos ? barMax * 0.35 : barMax) : 0;
  const posW = barMax - negW;
  const zeroX = x0 + negW;
  items.forEach((it, i) => {
    const cy = top + i * rowH;
    put(doc, it.name, x + 6 + nameW, cy + rowH * 0.62, 7, C.ink2, { align: 'right', maxW: nameW });
    const len = (Math.abs(it.value) / max) * (it.value < 0 ? negW : posW);
    doc.setFillColor(...color(it.value));
    const bx = it.value < 0 ? zeroX - len : zeroX;
    if (len > 0.1) doc.roundedRect(bx, cy + 1.4, len, rowH - 3.2, 1, 1, 'F');
    const lx = it.value < 0 ? bx - 1.5 : zeroX + len + 1.5;
    put(doc, it.label, lx, cy + rowH * 0.62, 7, C.ink, { bold: true, align: it.value < 0 ? 'right' : 'left' });
  });
  if (hasNeg) { doc.setDrawColor(...C.slate400); doc.setLineWidth(0.2); doc.line(zeroX, top - 1, zeroX, top + items.length * rowH); }
}

function donut(doc: jsPDF, cx: number, cy: number, r: number, segs: { value: number; color: RGB }[]) {
  const total = segs.reduce((s, g) => s + Math.max(g.value, 0), 0) || 1;
  let a = -Math.PI / 2;
  for (const g of segs) {
    const span = (Math.max(g.value, 0) / total) * Math.PI * 2;
    if (span <= 0) continue;
    doc.setFillColor(...g.color); doc.setDrawColor(...g.color); doc.setLineWidth(0.1);
    const steps = Math.max(2, Math.ceil(span / 0.05));
    for (let i = 0; i < steps; i++) {
      const a1 = a + (span * i) / steps, a2 = a + (span * (i + 1)) / steps;
      doc.triangle(cx, cy, cx + r * Math.cos(a1), cy + r * Math.sin(a1), cx + r * Math.cos(a2), cy + r * Math.sin(a2), 'FD');
    }
    a += span;
  }
  doc.setFillColor(...C.white); doc.circle(cx, cy, r * 0.62, 'F');
}

function table(doc: jsPDF, title: string, sub: string, head: string[], body: (string | number)[][], firstColAlignLeft = true, opts: { startY?: number; widths?: Record<number, number>; wrapCols?: number[]; left?: number } = {}) {
  autoTable(doc, {
    startY: opts.startY ?? 30,
    margin: { top: 30, left: opts.left ?? M, right: M, bottom: 16 },
    head: [head],
    body: body as any,
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.2, halign: 'center', valign: 'middle', lineColor: C.slate200, lineWidth: 0.15, textColor: C.ink2, overflow: 'ellipsize' },
    headStyles: { fillColor: C.ink, textColor: C.white, fontStyle: 'bold', fontSize: 7.5, halign: 'center' },
    alternateRowStyles: { fillColor: C.slate50 },
    columnStyles: Object.fromEntries(Object.entries(opts.widths || {}).map(([k, v]) => [k, { cellWidth: v, ...(opts.wrapCols?.includes(Number(k)) ? { overflow: 'linebreak' as const } : {}) }])),
    didParseCell: (data) => {
      const raw = String(data.cell.raw ?? '');
      if (data.section === 'body' && hasArabic(raw)) { data.cell.styles.font = 'Amiri'; data.cell.styles.fontStyle = 'normal'; data.cell.styles.fontSize = 9; }
      if (data.section === 'body' && /^-[\d.,]/.test(raw)) data.cell.styles.textColor = C.redDark;
    },
    didDrawPage: (d) => { if (d.pageNumber > 1 || true) { /* chrome is drawn per page below */ } },
  });
  void title; void sub;
}

// ───────────────────────── data helpers ─────────────────────────
function filtersSummary(filters: any): string[] {
  const out: string[] = [];
  const f = filters || {};
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const list = (v: any) => splitSel(String(v ?? '')).join(', ');
  if (f.invoiceType && f.invoiceType !== 'all') out.push(`Invoices: ${f.invoiceType}`);
  if (f.dateFrom || f.dateTo) out.push(`Period: ${f.dateFrom || '…'} to ${f.dateTo || '…'}`);
  else if (f.year || f.month) {
    const m = splitSel(String(f.month ?? '')).map(x => names[Number(x) - 1]).filter(Boolean).join(', ');
    out.push(`Period: ${[m, f.year].filter(Boolean).join(' ')}`);
  }
  const L: [string, string][] = [['area', 'Area'], ['market', 'Market'], ['merchandiser', 'Merchandiser'], ['salesRep', 'Salesperson'], ['productTag', 'Categories'], ['product', 'Products'], ['customerMainName', 'Main customer'], ['customerSubName', 'Sub customer'], ['customerTag', 'Customer tag'], ['customerClass', 'Customer class']];
  for (const [k, lab] of L) { const v = list(f[k]); if (v) out.push(`${lab}: ${v}`); }
  return out;
}

const gpOf = (r: ReportRow, showCosts: boolean) => (showCosts ? r.sales - r.cost : 0);

function entitySlides(doc: jsPDF, input: FinCatReportInput, rows: ReportRow[], opts: { title: string; single: string; extraHead?: string; extra?: (r: ReportRow) => string; limit?: number; widths?: Record<number, number>; wrapCols?: number[] }) {
  const { showCosts } = input;
  const total = rows.reduce((s, r) => s + Math.max(r.sales, 0), 0) || 1;

  const bySales = [...rows].sort((a, b) => b.sales - a.sales).slice(0, opts.limit ?? 25);
  const head = [opts.single[0].toUpperCase() + opts.single.slice(1), ...(opts.extraHead ? [opts.extraHead] : []), 'Net Sales', 'Share', ...(showCosts ? ['GP', 'GP %'] : []), 'Free Units', 'Returns'];
  const body = bySales.map(r => [r.name, ...(opts.extra ? [opts.extra(r)] : []), f0(r.sales), pct1((Math.max(r.sales, 0) / total) * 100), ...(showCosts ? [f0(gpOf(r, true)), pct1(r.sales ? (gpOf(r, true) / r.sales) * 100 : 0)] : []), f0(r.freeUnits), f0(r.returns)]);
  const y = newSlide(doc, `${opts.title} — top ${bySales.length} by net sales`, `${rows.length} in total`);
  table(doc, opts.title, '', head, body, true, { startY: y, widths: opts.widths ?? { 0: 78 }, wrapCols: opts.wrapCols });
}

// ───────────────────────── the report ─────────────────────────
export async function exportFinCatReport(input: FinCatReportInput): Promise<string> {
  const { cats, showCosts, filters } = input;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc);
  try { await addArabicFont(doc); } catch { /* Arabic font is only needed for Arabic names */ }

  const t = totalsOf(cats);
  const months = monthlyTotals(cats);
  const today = new Date();
  const dateText = today.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
  const rs = cats.filter(c => c.sales > 0);

  // 1 ── cover
  doc.setFillColor(...C.ink); doc.rect(0, 0, W, H, 'F');
  doc.setFillColor(...C.gold); doc.rect(M, 62, 28, 1.6, 'F');
  put(doc, 'FINANCIAL CATEGORIES', M, 56, 11, C.gold, { bold: true });
  put(doc, 'Financial Report', M, 84, 40, C.white, { bold: true });
  put(doc, 'Sales, profitability and leakage by product category', M, 96, 13, C.soft);
  put(doc, dateText, M, 112, 11, C.gold, { bold: true });
  const fs = filtersSummary(filters);
  put(doc, fs.length ? 'FILTERS APPLIED' : 'ALL DATA (NO FILTERS)', M, 132, 8, C.gold, { bold: true });
  fs.slice(0, 7).forEach((l, i) => put(doc, l, M, 140 + i * 6, 9, C.soft, { maxW: W - 2 * M }));

  // 2 ── executive summary
  let y = newSlide(doc, 'Executive Summary', `${rs.length} categories`);
  const cw = (W - 2 * M - 3 * 6) / 4;
  const last = months[months.length - 1], prev = months[months.length - 2];
  const mom = (a?: number, b?: number) => (a != null && b != null && b !== 0 ? ((a - b) / Math.abs(b)) * 100 : null);
  const momTxt = (v: number | null) => (v == null ? '' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}% vs ${prev ? monthLabel(prev.m) : 'previous month'}`);
  kpi(doc, M, y, cw, 32, 'Net Sales', f0(t.sales), momTxt(mom(last?.sales, prev?.sales)) || `${cats.length} categories`, false, C.green);
  if (showCosts) {
    kpi(doc, M + (cw + 6), y, cw, 32, 'Gross Profit', f0(t.gp), momTxt(mom(last?.gp, prev?.gp)) || 'all periods', false, C.indigo);
    kpi(doc, M + 2 * (cw + 6), y, cw, 32, 'Leakage', f0(t.freeCost + t.returns), `Free goods ${f0(t.freeCost)} · Returns ${f0(t.returns)}`, false, C.red);
    kpi(doc, M + 3 * (cw + 6), y, cw, 32, 'Gross Margin', pct1(t.gpPct), last && prev ? `${last.gpPct - prev.gpPct >= 0 ? '+' : ''}${(last.gpPct - prev.gpPct).toFixed(1)} pts vs previous month` : 'overall', true);
  } else {
    kpi(doc, M + (cw + 6), y, cw, 32, 'Returns', f0(t.returns), `${pct1(t.returnRate)} of gross sales`, false, C.red);
    kpi(doc, M + 2 * (cw + 6), y, cw, 32, 'Paid Units', f0(t.paid), `${f0(t.free)} free units`, true);
  }
  y += 40;
  put(doc, 'KEY INSIGHTS', M, y, 9, C.goldDark, { bold: true });
  y += 6;
  const ins = input.insights.slice(0, 9);
  const colW = (W - 2 * M - 10) / 2;
  const insTone: Record<string, RGB> = { good: C.green, bad: C.red, info: C.indigo };
  ins.forEach((it, i) => {
    const cx = M + (i % 2) * (colW + 10);
    const cy = y + Math.floor(i / 2) * 25;
    doc.setFillColor(...C.slate50); doc.setDrawColor(...C.slate200); doc.roundedRect(cx, cy, colW, 22, 2, 2, 'FD');
    doc.setFillColor(...(insTone[it.tone] || C.indigo)); doc.rect(cx, cy + 3, 1.4, 16, 'F');
    put(doc, it.title, cx + 5, cy + 7, 8.5, C.ink, { bold: true, maxW: colW - 10 });
    setFont(doc, it.text, 7.5); doc.setTextColor(...C.slate500);
    (doc.splitTextToSize(it.text, colW - 10) as string[]).slice(0, 2).forEach((ln, j) => doc.text(ln, cx + 5, cy + 12.5 + j * 4.2));
  });

  // 3 ── sections
  y = newSlide(doc, 'Sections', 'share of net sales and profit');
  const groups = GROUP_ORDER.map(g => {
    const x = cats.filter(c => c.group === g);
    const sales = x.reduce((s, r) => s + r.sales, 0), gp = x.reduce((s, r) => s + r.gp, 0);
    return { g, count: x.length, sales, gp, gpPct: sales ? (gp / sales) * 100 : 0, share: t.sales ? (sales / t.sales) * 100 : 0, gpShare: t.gp ? (gp / t.gp) * 100 : 0 };
  }).filter(g => g.count > 0);
  const ph = H - y - 18, lx = M + 118, rw = W - M - lx;
  panel(doc, M, y, 110, ph, 'Net sales by section');
  const dcx = M + 55, dcy = y + 62;
  donut(doc, dcx, dcy, 38, groups.map(g => ({ value: g.sales, color: GROUP_COLORS[g.g] || C.slate400 })));
  put(doc, 'NET SALES', dcx, dcy - 3, 7, C.slate500, { align: 'center', bold: true });
  put(doc, compact(t.sales), dcx, dcy + 6, 15, C.ink, { align: 'center', bold: true });
  groups.forEach((g, i) => {
    const ly = y + 114 + i * 7.5;
    doc.setFillColor(...(GROUP_COLORS[g.g] || C.slate400)); doc.circle(M + 12, ly - 1.4, 1.6, 'F');
    put(doc, `${g.g}`, M + 17, ly, 8, C.ink2, { bold: true });
    put(doc, pct1(g.share), M + 104, ly, 8, C.ink, { align: 'right', bold: true });
  });
  table(doc, 'Sections', '', ['Section', 'Categories', 'Net Sales', 'Share', ...(showCosts ? ['GP', 'Margin', 'GP Share'] : [])],
    groups.map(g => [g.g, g.count, f0(g.sales), pct1(g.share), ...(showCosts ? [f0(g.gp), pct1(g.gpPct), pct1(g.gpShare)] : [])]), true,
    { startY: y, left: lx });
  const ty = ((doc as any).lastAutoTable?.finalY ?? y + 50) + 8;
  const gItems = [...groups].sort((a, b) => (showCosts ? b.gp - a.gp : b.sales - a.sales));
  hbars(doc, lx, ty, rw, y + ph - ty, showCosts ? 'Gross profit by section' : 'Net sales by section', showCosts ? 'value and margin %' : 'value and share',
    gItems.map(g => ({ name: g.g, value: showCosts ? g.gp : g.sales, label: showCosts ? `${compact(g.gp)}  ${pct1(g.gpPct)}` : `${compact(g.sales)}  ${pct1(g.share)}` })),
    v => (v < 0 ? C.red : showCosts ? C.green : C.gold));

  // 4 ── categories: charts
  y = newSlide(doc, 'Categories', `${rs.length} categories with sales`);
  const hh = H - y - 18, halfW = (W - 2 * M - 8) / 2;
  const topSales = [...rs].sort((a, b) => b.sales - a.sales).slice(0, 10);
  hbars(doc, M, y, halfW, hh, 'Top 10 by net sales', 'value and share of sales', topSales.map(c => ({ name: c.name, value: c.sales, label: `${compact(c.sales)}  ${pct1(c.salesShare)}` })), () => C.gold);
  if (showCosts) {
    const topGp = [...rs].sort((a, b) => b.gp - a.gp).slice(0, 10);
    hbars(doc, M + halfW + 8, y, halfW, hh, 'Top 10 by gross profit', 'value and margin %', topGp.map(c => ({ name: c.name, value: c.gp, label: `${compact(c.gp)}  ${pct1(c.gpPct)}` })), v => (v < 0 ? C.red : C.green));
  } else {
    const topFree = [...rs].sort((a, b) => b.free - a.free).slice(0, 10);
    hbars(doc, M + halfW + 8, y, halfW, hh, 'Top 10 by free units', 'units', topFree.map(c => ({ name: c.name, value: c.free, label: f0(c.free) })), () => C.sky);
  }

  // 5 ── categories: table
  y = newSlide(doc, 'Categories — full table', 'sorted by net sales');
  table(doc, 'Categories', '', ['Category', 'Section', 'Net Sales', 'Share', ...(showCosts ? ['GP', 'GP %', 'Free Cost'] : ['Free Units']), 'Returns'],
    [...rs].sort((a, b) => b.sales - a.sales).map(c => [c.name, c.group, f0(c.sales), pct1(c.salesShare), ...(showCosts ? [f0(c.gp), pct1(c.gpPct), f0(c.freeCost)] : [f0(c.free)]), f0(c.returns)]), true,
    { startY: y, widths: { 0: 70 } });

  // 6 ── sales share vs margin
  if (showCosts && rs.length) {
    y = newSlide(doc, 'Sales Share vs Gross Margin', 'bubble size = gross profit');
    const px = M + 14, py = y + 4, pw = W - 2 * M - 22, ph = H - y - 36;
    const xMax = Math.max(1, ...rs.map(c => c.salesShare)) * 1.1;
    const yLo = Math.min(0, ...rs.map(c => c.gpPct)), yHi = Math.max(1, ...rs.map(c => c.gpPct));
    const yPad = (yHi - yLo) * 0.12, y0 = yLo - yPad, y1 = yHi + yPad;
    const sx = (v: number) => px + (v / xMax) * pw, sy = (v: number) => py + ph - ((v - y0) / (y1 - y0)) * ph;
    doc.setFillColor(...C.white); doc.setDrawColor(...C.slate200); doc.rect(px, py, pw, ph, 'FD');
    doc.setLineWidth(0.1);
    for (let i = 0; i <= 5; i++) {
      const gy = py + (ph * i) / 5, v = y1 - ((y1 - y0) * i) / 5;
      doc.setDrawColor(...C.slate100); doc.line(px, gy, px + pw, gy);
      put(doc, `${Math.round(v)}%`, px - 2, gy + 1, 6.5, C.slate500, { align: 'right' });
      const gx = px + (pw * i) / 5;
      doc.line(gx, py, gx, py + ph);
      put(doc, `${((xMax * i) / 5).toFixed(1)}%`, gx, py + ph + 5, 6.5, C.slate500, { align: 'center' });
    }
    doc.setDrawColor(...C.red); doc.setLineWidth(0.3); doc.line(px, sy(0), px + pw, sy(0));
    doc.setDrawColor(...C.slate400); doc.setLineWidth(0.25);
    (doc as any).setLineDashPattern?.([2, 1.5], 0);
    doc.line(sx(100 / rs.length), py, sx(100 / rs.length), py + ph);
    doc.line(px, sy(t.gpPct), px + pw, sy(t.gpPct));
    (doc as any).setLineDashPattern?.([], 0);
    const maxGp = Math.max(...rs.map(c => Math.abs(c.gp)), 1);
    const qColor = (c: Cat) => (c.gpPct < 0 ? C.red : c.gpPct < t.gpPct ? C.gold : C.green);
    [...rs].sort((a, b) => Math.abs(b.gp) - Math.abs(a.gp)).forEach(c => {
      const r = 1.6 + Math.sqrt(Math.abs(c.gp) / maxGp) * 5.5;
      doc.setFillColor(...qColor(c)); doc.setDrawColor(...qColor(c)); doc.setLineWidth(0.2);
      doc.circle(sx(c.salesShare), sy(c.gpPct), r, 'FD');
    });
    [...rs].sort((a, b) => b.sales - a.sales).slice(0, 18).forEach(c => put(doc, c.name, sx(c.salesShare), sy(c.gpPct) - 2.6 - (1.6 + Math.sqrt(Math.abs(c.gp) / maxGp) * 5.5), 6, C.ink2, { align: 'center', bold: true, maxW: 40 }));
    put(doc, 'Share of net sales', px + pw / 2, py + ph + 11, 7.5, C.slate500, { align: 'center' });
    put(doc, `Dashed lines: average share (${pct1(100 / rs.length)}) and overall margin (${pct1(t.gpPct)}). Green: above average margin · Gold: below average · Red: loss-making.`, px, py + ph + 17, 7, C.slate500);
  }

  // 7 ── monthly performance
  if (months.length) {
    y = newSlide(doc, 'Monthly Performance', 'previous year vs current year');
    const curYear = Math.max(...months.map(m => Number(m.m.slice(0, 4)))), prevYear = curYear - 1;
    const byM = new Map(months.map(m => [m.m, m]));
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const val = (yr: number, mo: number, k: 'sales' | 'gp') => byM.get(`${yr}-${String(mo).padStart(2, '0')}`)?.[k] || 0;
    const series = (k: 'sales' | 'gp', x: number, yy: number, w: number, h: number, title: string) => {
      panel(doc, x, yy, w, h, title, `${prevYear} (grey) vs ${curYear}`);
      const bx = x + 8, by = yy + 22, bw = w - 14, bh = h - 36;
      const a = names.map((_, i) => val(prevYear, i + 1, k)), b = names.map((_, i) => val(curYear, i + 1, k));
      const mx = Math.max(...a, ...b, 1), mn = Math.min(0, ...a, ...b);
      const sy = (v: number) => by + bh - ((v - mn) / (mx - mn || 1)) * bh;
      doc.setDrawColor(...C.slate100); doc.setLineWidth(0.1);
      for (let i = 0; i <= 4; i++) { const gy = by + (bh * i) / 4; doc.line(bx, gy, bx + bw, gy); }
      const slot = bw / 12, barW = slot * 0.34;
      names.forEach((n, i) => {
        const cx = bx + slot * i + slot / 2;
        doc.setFillColor(...C.soft); const ya = sy(Math.max(a[i], 0)); if (a[i]) doc.rect(cx - barW - 0.4, Math.min(ya, sy(0)), barW, Math.abs(sy(0) - sy(a[i])) || 0.2, 'F');
        doc.setFillColor(...(k === 'gp' ? C.green : C.ink)); if (b[i]) doc.rect(cx + 0.4, Math.min(sy(b[i]), sy(0)), barW, Math.abs(sy(0) - sy(b[i])) || 0.2, 'F');
        put(doc, n, cx, by + bh + 5, 6.5, C.slate500, { align: 'center' });
        if (b[i]) put(doc, compact(b[i]), cx + 0.4 + barW / 2, Math.min(sy(b[i]), sy(0)) - 1.2, 5.5, C.ink, { align: 'center', bold: true });
      });
    };
    const ph2 = H - y - 18;
    if (showCosts) { series('sales', M, y, halfW, ph2, 'Net sales'); series('gp', M + halfW + 8, y, halfW, ph2, 'Gross profit'); }
    else series('sales', M, y, W - 2 * M, ph2, 'Net sales');

    y = newSlide(doc, 'Monthly Performance — table', `${months.length} months`);
    table(doc, 'Months', '', ['Month', 'Net Sales', 'vs Previous', ...(showCosts ? ['GP', 'GP %'] : []), 'Free Units', 'Returns'],
      months.map((m, i) => { const p = months[i - 1]; const d = p && p.sales ? ((m.sales - p.sales) / Math.abs(p.sales)) * 100 : null; return [monthLabel(m.m), f0(m.sales), d == null ? '-' : `${d >= 0 ? '+' : ''}${d.toFixed(1)}%`, ...(showCosts ? [f0(m.gp), pct1(m.gpPct)] : []), f0(m.free), f0(m.returns)]; }), true,
      { startY: y, widths: { 0: 40 } });
  }

  // 8-10 ── salespersons, customers, products
  if (input.salespersons.length) entitySlides(doc, input, input.salespersons, { title: 'Salespersons', single: 'salesperson', extraHead: 'Customers', extra: r => f0(r.customers ?? 0) });
  if (input.customers.length) entitySlides(doc, input, input.customers, { title: 'Customers', single: 'customer', extraHead: 'Area', extra: r => r.area || '-', limit: 20 });
  if (input.products.length) entitySlides(doc, input, input.products, { title: 'Products', single: 'product', extraHead: 'Category', extra: r => r.categoryName || '-', limit: 20, widths: { 0: 105, 1: 38 }, wrapCols: [0, 1] });

  // chrome for table pages that autoTable added (headers) + footers
  const pages = doc.getNumberOfPages();
  for (let p = 2; p <= pages; p++) {
    doc.setPage(p);
    // table continuation pages have no top band: draw one if the area is empty
    const hasBand = true; void hasBand;
    put(doc, 'Financial Categories Report', M, H - 6, 7, C.slate400);
    put(doc, `Page ${p} of ${pages}`, W - M, H - 6, 7, C.slate400, { align: 'right' });
  }

  const fileName = `Financial_Categories_Report_${today.toISOString().split('T')[0]}.pdf`;
  saveTrackedPdf(doc, fileName);
  return fileName;
}
