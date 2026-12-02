'use client';

// Break-Even PDF (A4, two pages): page 1 the calculation, page 2 the revenue-vs-costs chart.
// Drawn straight with jsPDF so the chart stays vector-sharp.

import { saveTrackedPdf } from '@/app/AdminControl/Code/Audit/TrackedDownload';
import { chartScale, costAt, fmt2, fmtInt, fmtMillions, fmtPct2, fmtSignedInt, fmtSignedPct1, tickLabel, type BreakEvenCalc } from './BreakEvenCalc';

type RGB = [number, number, number];
const W = 595.28;
const H = 841.89;
const MX = 44;
const CW = W - MX * 2;

const NAVY: RGB = [30, 41, 59];
const GREY: RGB = [100, 116, 139];
const INK: RGB = [13, 13, 13];
const ORANGE: RGB = [217, 119, 87];
const ORANGE_DARK: RGB = [185, 70, 40];
const RED: RGB = [185, 28, 28];
const GREEN: RGB = [22, 120, 60];
const GOLD: RGB = [212, 160, 23];
const BORDER: RGB = [203, 213, 225];
const CARD_BG: RGB = [248, 250, 252];
const CREAM: RGB = [250, 247, 235];
const NOTE_BG: RGB = [237, 242, 247];
const BAR_GREY: RGB = [155, 168, 186];
const GRID: RGB = [232, 230, 218];
const LOSS_FILL: RGB = [250, 226, 216];
const WHITE: RGB = [255, 255, 255];

type Doc = any;
type TxtOpts = { size?: number; bold?: boolean; color?: RGB; align?: 'left' | 'center' | 'right'; angle?: number };

function txt(doc: Doc, s: string | string[], x: number, y: number, o: TxtOpts = {}) {
  doc.setFont('helvetica', o.bold ? 'bold' : 'normal');
  doc.setFontSize(o.size ?? 9);
  doc.setTextColor(...(o.color ?? NAVY));
  const opts: Record<string, unknown> = { align: o.align ?? 'left' };
  if (o.angle) opts.angle = o.angle;
  doc.text(s, x, y, opts);
}
const textW = (doc: Doc, s: string, size: number, bold = false) => {
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  return doc.getTextWidth(s);
};
const line = (doc: Doc, x1: number, y1: number, x2: number, y2: number, c: RGB, w = 1, dash?: number[]) => {
  doc.setDrawColor(...c);
  doc.setLineWidth(w);
  doc.setLineDashPattern(dash ?? [], 0);
  doc.line(x1, y1, x2, y2);
  doc.setLineDashPattern([], 0);
};
const fill = (doc: Doc, c: RGB) => doc.setFillColor(...c);

function pageTitle(doc: Doc, title: string, right: string) {
  txt(doc, title, MX, 62, { size: 19, bold: true });
  txt(doc, right, W - MX, 62, { size: 8.5, color: GREY, align: 'right' });
}

function kpiCards(doc: Doc, y: number, cards: { value: string; label: string; color?: RGB }[]) {
  const gap = 14;
  const w = (CW - gap * 2) / 3;
  const h = 64;
  cards.forEach((c, i) => {
    const x = MX + i * (w + gap);
    fill(doc, CARD_BG);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.roundedRect(x, y, w, h, 6, 6, 'FD');
    txt(doc, c.value, x + w / 2, y + 28, { size: 18, bold: true, color: c.color ?? NAVY, align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const lines = doc.splitTextToSize(c.label, w - 24).slice(0, 2);
    txt(doc, lines, x + w / 2, y + 44, { size: 7.5, color: GREY, align: 'center' });
  });
}

function sectionTitle(doc: Doc, y: number, title: string) {
  fill(doc, GOLD);
  doc.rect(MX, y - 11, 4, 17, 'F');
  txt(doc, title, MX + 13, y + 1, { size: 11.5, bold: true });
}

export async function exportBreakEvenPdf(c: BreakEvenCalc, variableNames: string) {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc: Doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setProperties({ title: `Break-Even - ${c.monthName}` });
  const right = `${c.monthName} · AED`;
  const reachable = c.breakEven !== null;
  const be = c.breakEven;

  // ───────────────── page 1 · calculation ─────────────────
  pageTitle(doc, 'Break-Even Calculation', right);
  kpiCards(doc, 80, [
    { value: fmtInt(c.revenue), label: 'Revenue' },
    { value: fmtInt(c.expensesNetOfOther), label: 'Total expenses net of other income' },
    { value: fmtInt(c.result), label: c.result < 0 ? 'Loss after other income' : 'Profit after other income', color: c.result < 0 ? RED : GREEN },
  ]);

  sectionTitle(doc, 176, 'Contribution Margin');
  const short = (n: string) => (/cost of goods sold/i.test(n) ? 'COGS' : n);
  const rows: { cells: string[]; bold?: boolean }[] = [
    ...c.variable.map((l) => ({ cells: [short(l.name), fmt2(l.amount), fmtPct2(l.pct)] })),
    ...c.treatedAsFixed.map((l) => ({ cells: [short(l.name), fmt2(l.amount), fmtPct2(l.pct)] })),
    { cells: ['Total variable costs', fmt2(c.variableTotal), fmtPct2(c.variablePct)], bold: true },
    { cells: [`Contribution margin = 1 - ${fmtPct2(c.variablePct)}`, fmt2(c.contributionMargin), fmtPct2(c.contributionPct)], bold: true },
    { cells: [`Fixed costs (${fmt2(c.totalExpenses)} - ${fmt2(c.variableTotal)})`, fmt2(c.fixedCosts), ''] },
    { cells: ['Less: other operating income', fmt2(-c.otherIncome), ''] },
    { cells: ['Net fixed costs', fmt2(c.netFixedCosts), ''], bold: true },
  ];
  const tblStyle = {
    theme: 'grid' as const,
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: { top: 6, bottom: 6, left: 8, right: 8 }, textColor: NAVY, lineColor: BORDER, lineWidth: 0.6, halign: 'center' as const, valign: 'middle' as const },
    headStyles: { fillColor: INK, textColor: WHITE, fontStyle: 'bold' as const, fontSize: 8 },
    margin: { left: MX, right: MX },
  };
  autoTable(doc, {
    ...tblStyle,
    startY: 192,
    head: [['Item', 'Amount\n(AED)', '% of\nRevenue']],
    body: rows.map((r) => r.cells),
    columnStyles: { 0: { cellWidth: 'auto' }, 1: { cellWidth: 100 }, 2: { cellWidth: 74 } },
    didParseCell: (d: any) => {
      if (d.section !== 'body') return;
      if (rows[d.row.index].bold) {
        d.cell.styles.fontStyle = 'bold';
        d.cell.styles.fillColor = CREAM;
      }
    },
  });
  let y: number = doc.lastAutoTable.finalY + 16;

  // formula box
  const formula = reachable
    ? `Break-even revenue = ${fmt2(c.netFixedCosts)} ÷ ${fmtPct2(c.contributionPct)} ~ ${fmtInt(be as number)}`
    : 'Break-even revenue cannot be reached: the contribution margin is zero or negative.';
  fill(doc, NOTE_BG);
  doc.roundedRect(MX, y, CW, 26, 5, 5, 'F');
  txt(doc, formula, MX + 12, y + 16.5, { size: 9, bold: true });
  y += 26;
  y += 26;

  sectionTitle(doc, y, 'Result');
  const gapText = c.gap === null ? 'n/a' : `${fmtSignedInt(c.gap)} (${fmtSignedPct1(c.gapPct as number)})`;
  const result = [
    [`${c.monthName} revenue`, fmtInt(c.revenue)],
    ['Monthly break-even revenue', reachable ? fmtInt(be as number) : 'n/a'],
    [`Gap vs ${c.monthName} revenue`, gapText],
  ];
  autoTable(doc, {
    ...tblStyle,
    startY: y + 14,
    head: [['Item', 'Amount (AED)']],
    body: result,
    columnStyles: { 0: { halign: 'left', cellWidth: 'auto' }, 1: { halign: 'right', cellWidth: 190 } },
    didParseCell: (d: any) => {
      if (d.section === 'head' && d.column.index === 1) d.cell.styles.halign = 'right';
      if (d.section === 'head' && d.column.index === 0) d.cell.styles.halign = 'left';
      if (d.section === 'body' && d.row.index === 1) {
        d.cell.styles.fontStyle = 'bold';
        d.cell.styles.fillColor = CREAM;
      }
    },
  });
  y = doc.lastAutoTable.finalY + 18;

  // revenue vs break-even bars
  const barMax = Math.max(c.revenue, be ?? 0, 1);
  const barX = 200;
  const barW = W - MX - 60 - barX;
  const bar = (label: string, value: number, color: RGB, yy: number) => {
    txt(doc, label, MX, yy + 9, { size: 8.5 });
    fill(doc, color);
    doc.rect(barX, yy, Math.max(1, (value / barMax) * barW), 12, 'F');
    txt(doc, fmtInt(value), barX + Math.max(1, (value / barMax) * barW) + 7, yy + 9, { size: 8 });
  };
  bar(`${c.monthName} revenue`, c.revenue, BAR_GREY, y);
  if (reachable) bar('Break-even', be as number, INK, y + 24);
  y += reachable ? 52 : 28;

  // sentence with a bold amount
  const lead = 'Monthly revenue needs to reach about ';
  if (reachable) {
    const amount = `AED ${fmtMillions(be as number)}`;
    const tail = ` for revenue after ${variableNames || 'variable costs'} to cover the net fixed costs.`;
    const wl = textW(doc, lead, 8.5);
    const wa = textW(doc, amount, 8.5, true);
    txt(doc, lead, MX, y, { size: 8.5 });
    txt(doc, amount, MX + wl, y, { size: 8.5, bold: true });
    const rest = doc.splitTextToSize(tail, CW - wl - wa);
    txt(doc, rest[0], MX + wl + wa, y, { size: 8.5 });
    if (rest.length > 1) txt(doc, doc.splitTextToSize(rest.slice(1).join(' '), CW), MX, y + 12, { size: 8.5 });
  }

  // ───────────────── page 2 · chart ─────────────────
  doc.addPage();
  pageTitle(doc, 'Break-Even Chart', right);
  kpiCards(doc, 80, [
    { value: reachable ? fmtInt(be as number) : 'n/a', label: 'Break-even revenue' },
    { value: fmtInt(c.revenue), label: `${c.monthName} revenue` },
    { value: c.gap === null ? 'n/a' : fmtSignedInt(c.gap), label: c.gapPct === null ? 'Gap to break-even' : `Gap to break-even (${fmtSignedPct1(c.gapPct)})`, color: c.gap !== null && c.gap > 0 ? RED : c.gap !== null && c.gap < 0 ? GREEN : NAVY },
  ]);

  sectionTitle(doc, 176, 'Where you are against break-even');
  drawProgress(doc, c, 198);

  sectionTitle(doc, 316, 'Revenue vs total costs');
  drawChart(doc, c, { x: 96, y: 346, w: W - MX - 96, h: 386 });

  saveTrackedPdf(doc, `Break_Even_${c.monthName.replace(/[^A-Za-z0-9]+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`);
}

/** One bar from 0 to the break-even revenue: how far this month's revenue has got. */
function drawProgress(doc: Doc, c: BreakEvenCalc, y: number) {
  const be = c.breakEven;
  if (be === null) return;
  const done = c.revenue >= be;
  const sentence = done
    ? `Revenue is above break-even by ${fmtInt(c.revenue - be)}.`
    : `Revenue has to grow by ${fmtInt(be - c.revenue)}${c.gapPct !== null ? ` (${fmtSignedPct1(c.gapPct)})` : ''} to reach break-even.`;
  txt(doc, sentence, MX, y + 6, { size: 9.5, bold: true });

  const max = Math.max(be, c.revenue, 1);
  const bx = MX;
  const bw = CW;
  const by = y + 34;
  const bh = 16;
  const xRev = bx + (c.revenue / max) * bw;
  const xBe = bx + (be / max) * bw;
  fill(doc, [226, 232, 240]);
  doc.roundedRect(bx, by, bw, bh, 8, 8, 'F');
  fill(doc, done ? GREEN : ORANGE);
  doc.roundedRect(bx, by, Math.max(10, xRev - bx), bh, 8, 8, 'F');
  line(doc, xBe, by - 6, xBe, by + bh + 6, INK, 2.4);

  const label = (text: string, value: string, x: number, yy: number) => {
    const w1 = textW(doc, `${text} `, 8);
    const w2 = textW(doc, value, 8, true);
    const total = w1 + w2;
    const left = Math.min(Math.max(bx, x - total / 2), bx + bw - total);
    txt(doc, `${text} `, left, yy, { size: 8, color: GREY });
    txt(doc, value, left + w1, yy, { size: 8, bold: true });
  };
  label(`${c.monthName} revenue`, fmtInt(c.revenue), xRev, by - 9);
  label('Break-even', fmtInt(be), xBe, by + bh + 18);
}

function drawChart(doc: Doc, c: BreakEvenCalc, box: { x: number; y: number; w: number; h: number }) {
  const sc = chartScale(c);
  const px = (v: number) => box.x + (v / sc.max) * box.w;
  const py = (v: number) => box.y + box.h - (v / sc.max) * box.h;
  const be = c.breakEven;
  const rev = c.revenue;
  const xCostEnd = costAt(c, sc.max) <= sc.max ? sc.max : (sc.max - c.netFixedCosts) / c.variablePct;

  sc.ticks.forEach((t) => {
    line(doc, px(t), box.y, px(t), box.y + box.h, GRID, 0.6);
    line(doc, box.x, py(t), box.x + box.w, py(t), GRID, 0.6);
    txt(doc, tickLabel(t), px(t), box.y + box.h + 14, { size: 7.5, color: GREY, align: 'center' });
    txt(doc, tickLabel(t), box.x - 8, py(t) + 3, { size: 7.5, color: GREY, align: 'right' });
  });
  txt(doc, 'Monthly revenue (AED)', box.x + box.w / 2, box.y + box.h + 32, { size: 8, color: GREY, align: 'center' });

  // zones
  if (be !== null && be > 0 && c.netFixedCosts > 0) {
    fill(doc, LOSS_FILL);
    doc.triangle(px(0), py(0), px(be), py(be), px(0), py(c.netFixedCosts), 'F');
  }
  if (be !== null && be < sc.max) {
    fill(doc, [214, 239, 221]);
    doc.triangle(px(be), py(be), px(sc.max), py(sc.max), px(sc.max), py(costAt(c, sc.max)), 'F');
  }
  if (be === null) {
    fill(doc, LOSS_FILL);
    doc.lines([[px(sc.max) - px(0), py(sc.max) - py(0)], [px(xCostEnd) - px(sc.max), py(costAt(c, xCostEnd)) - py(sc.max)], [px(0) - px(xCostEnd), py(costAt(c, 0)) - py(costAt(c, xCostEnd))]], px(0), py(0), [1, 1], 'F', true);
  }

  line(doc, px(0), py(costAt(c, 0)), px(xCostEnd), py(costAt(c, xCostEnd)), ORANGE, 2.4);
  line(doc, px(0), py(0), px(sc.max), py(sc.max), INK, 2.4);

  const tag = (text: string, x: number, y: number, anchor: 'middle' | 'end') => {
    const w = textW(doc, text, 8, true) + 16;
    const left = anchor === 'middle' ? x - w / 2 : x - w;
    fill(doc, INK);
    doc.roundedRect(left, y - 12, w, 17, 3, 3, 'F');
    txt(doc, text, left + w / 2, y, { size: 8, bold: true, color: WHITE, align: 'center' });
  };

  // this month: a dot on the revenue line
  fill(doc, INK);
  doc.setDrawColor(...WHITE);
  doc.setLineWidth(1.6);
  doc.circle(px(rev), py(rev), 4.5, 'FD');
  tag(`${c.monthName} ${fmtInt(rev)}`, px(rev) + 8, py(rev) + 26, px(rev) > box.x + box.w * 0.6 ? 'end' : 'middle');

  // break-even point
  if (be !== null && be <= sc.max) {
    fill(doc, WHITE);
    doc.setDrawColor(...INK);
    doc.setLineWidth(2);
    doc.circle(px(be), py(be), 7, 'FD');
    fill(doc, ORANGE);
    doc.circle(px(be), py(be), 4, 'F');
    tag(`Break-even ${fmtInt(be)}`, Math.min(px(be) + 20, box.x + box.w), py(be) - 20, 'end');
  }
}
