// ════════════════════════════════════════════════════════════════
//  Scheduled Reports — Daily Sales report (one file: the PDF + the email).
//  PDF: page 1 = the whole company for the chosen day(s) compared with the period
//  of the same length right before, then one section per salesperson (the email
//  sends the company part and one PDF per salesperson). Each part starts a new page.
//  Same sales rules as the Sales tab (returns = negative lines, profit only on
//  lines that have a cost). Data: SalespersonAnalysis/Service/DailyReportData.ts
// ════════════════════════════════════════════════════════════════

import type { DailySalesLine, DailySalesReportData, DailyTotals } from '@/app/SalespersonAnalysis/Utils/DailyTypes';
import { buildDailySalesReportData } from '@/app/SalespersonAnalysis/Service/DailyReportData';
import { addArabicFontServer } from '../Server/ServerFont';
import { attachmentName, change as changeText, esc, money as moneyText, periodText, salespersonNames, scopeLabel, type Builder } from './Shared';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';

type RGB = [number, number, number];
const C = {
  ink: [15, 23, 42] as RGB,
  text: [51, 65, 85] as RGB,
  muted: [100, 116, 139] as RGB,
  line: [226, 232, 240] as RGB,
  soft: [248, 250, 252] as RGB,
  gold: [212, 175, 55] as RGB,
  goldDark: [184, 134, 11] as RGB,
  goldSoft: [253, 246, 220] as RGB,
  green: [5, 150, 105] as RGB,
  greenSoft: [209, 250, 229] as RGB,
  red: [220, 38, 38] as RGB,
  redSoft: [254, 226, 226] as RGB,
  white: [255, 255, 255] as RGB,
};

const money = (n: number) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = (n: number) => (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
const shortMoney = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return whole(n);
};
const fmtDay = (iso: string) => {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
const dayDiff = (a: string, b: string) => {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
};
const weekday = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
};
const change = (cur: number, prev: number): number | null => {
  if (!prev) return cur ? null : 0;
  return ((cur - prev) / Math.abs(prev)) * 100;
};
const pctText = (v: number | null) => (v === null || !Number.isFinite(v) ? 'NEW' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`);
const share = (v: number, total: number) => (total ? `${((v / total) * 100).toFixed(1)}%` : '-');
const shortCategory = (c: string) => {
  const parts = String(c || '').split('/').map((p) => p.trim()).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : c;
};
const nowText = () => {
  const t = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(t.getDate())}/${p(t.getMonth() + 1)}/${t.getFullYear()} ${p(t.getHours())}:${p(t.getMinutes())}`;
};

/** Totals of a set of lines (same rules as the Sales tab). */
function totalsOf(lines: DailySalesLine[]): DailyTotals & { products: number } {
  const t = { gross: 0, returns: 0, net: 0, invoices: 0, customers: 0, qty: 0, profit: 0, costedSales: 0, products: 0 };
  const inv = new Set<string>();
  const cus = new Set<string>();
  const prod = new Set<string>();
  for (const l of lines) {
    const q = Math.abs(l.qty);
    t.net += l.amount;
    if (l.amount > 0) {
      t.gross += l.amount;
      t.qty += q;
      if (l.invoice) inv.add(l.invoice);
      if (l.customerId) cus.add(l.customerId);
      if (l.productId) prod.add(l.productId);
      if (l.cost > 0) {
        t.profit += l.amount - l.cost * q;
        t.costedSales += l.amount;
      }
    } else if (l.amount < 0) {
      t.returns += -l.amount;
      if (l.cost > 0) {
        t.profit += l.amount + l.cost * q;
        t.costedSales += l.amount;
      }
    }
  }
  t.invoices = inv.size;
  t.customers = cus.size;
  t.products = prod.size;
  return t;
}
const margin = (t: { profit: number; costedSales: number }) => (t.costedSales > 0 ? (t.profit / t.costedSales) * 100 : null);

type Group = { key: string; lines: DailySalesLine[]; net: number; gross: number; returns: number; qty: number; invoices: number; customers: number };
function groupBy(lines: DailySalesLine[], keyOf: (l: DailySalesLine) => string): Group[] {
  const map = new Map<string, DailySalesLine[]>();
  for (const l of lines) {
    const k = keyOf(l);
    const arr = map.get(k);
    if (arr) arr.push(l);
    else map.set(k, [l]);
  }
  return Array.from(map, ([key, ls]) => {
    const t = totalsOf(ls);
    return { key, lines: ls, net: t.net, gross: t.gross, returns: t.returns, qty: t.qty, invoices: t.invoices, customers: t.customers };
  }).sort((a, b) => b.net - a.net);
}

/** addFont: loads the Arabic font (Amiri) into the doc — throw if it can't (names fall back to helvetica). */
export async function buildDailySalesReportPdf(
  data: DailySalesReportData,
  addFont: (doc: any) => Promise<void>,
  /** includeSalespersonSections=false: all salespersons without the per-salesperson sections (each one in his own PDF) */
  opts: { includeSalespersonSections?: boolean; companyLabel?: string } = {},
): Promise<{ doc: any; fileName: string }> {
  const { period, prevPeriod, lines, showCosts } = data;
  const oneDay = period.start === period.end;
  const companyLabel = opts.companyLabel || 'All Salespersons';
  const total = totalsOf(lines);
  const prev = data.prevTotals;
  const custName = (id: string) => data.customers[id]?.name || id || '-';
  const custCity = (id: string) => data.customers[id]?.city || '-';
  const spName = (id: string) => data.salespersons[id] || id;
  const prodName = (id: string) => data.products[id]?.name || id || '-';

  const jsPDF = (await import('jspdf')).default;
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const doc: any = new jsPDF('p', 'mm', 'a4');
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  let hasArabic = true;
  try {
    await addFont(doc);
  } catch {
    hasArabic = false;
  }
  const nameFont = hasArabic ? 'Amiri' : 'helvetica';
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 12;
  const BOTTOM = H - 16;
  const TOP = 38;

  const setFill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const setDraw = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);
  const setText = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const font = (style: 'normal' | 'bold' = 'normal', size = 10) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
  };

  const periodText = oneDay ? `${weekday(period.start)} ${fmtDay(period.start)}` : `${fmtDay(period.start)}  -  ${fmtDay(period.end)}`;
  const prevText = prevPeriod.start === prevPeriod.end ? fmtDay(prevPeriod.start) : `${fmtDay(prevPeriod.start)} - ${fmtDay(prevPeriod.end)}`;

  // ── page header ──
  let section = 'Company Overview';
  const header = () => {
    setFill(C.ink);
    doc.rect(0, 0, W, 28, 'F');
    setFill(C.gold);
    doc.rect(0, 28, W, 1.2, 'F');
    font('bold', 16);
    setText(C.white);
    doc.text(oneDay ? 'Daily Sales Report' : 'Sales Report', M, 13);
    doc.setFont(nameFont, 'normal');
    doc.setFontSize(10);
    setText([203, 213, 225]);
    doc.text(section, M, 20.5);
    font('bold', 9);
    setText(C.gold);
    doc.text('SALESPERSON ANALYSIS', W - M, 11, { align: 'right' });
    font('normal', 8);
    setText([203, 213, 225]);
    doc.text(periodText, W - M, 16.5, { align: 'right' });
    doc.text(`compared with ${prevText}  •  generated ${nowText()}`, W - M, 22, { align: 'right' });
  };
  let y = 0;
  const newPage = (name: string) => {
    if (y > 0) doc.addPage();
    section = name;
    header();
    y = TOP;
  };
  const ensure = (needed: number) => {
    if (y + needed > BOTTOM) {
      doc.addPage();
      header();
      y = TOP;
    }
  };

  const sectionTitle = (text: string, sub?: string) => {
    ensure(18);
    setFill(C.gold);
    doc.roundedRect(M, y - 4, 1.6, 6, 0.8, 0.8, 'F');
    font('bold', 12);
    setText(C.ink);
    doc.text(text, M + 4, y + 0.6);
    if (sub) {
      font('normal', 8);
      setText(C.muted);
      doc.text(sub, M + 4, y + 5.5);
    }
    y += sub ? 10 : 7;
  };

  // ── KPI cards ──
  type Card = { label: string; value: string; change?: number | null; invert?: boolean; foot?: string; accent: RGB };
  const cards = (list: Card[], perRow = 3, ch = 27) => {
    const gap = 4;
    const cw = (W - M * 2 - gap * (perRow - 1)) / perRow;
    for (let i = 0; i < list.length; i += perRow) {
      ensure(ch + 4);
      list.slice(i, i + perRow).forEach((c, j) => {
        const x = M + j * (cw + gap);
        setFill(C.white);
        setDraw(C.line);
        doc.setLineWidth(0.3);
        doc.roundedRect(x, y, cw, ch, 3, 3, 'FD');
        setFill(c.accent);
        doc.roundedRect(x, y, cw, 1.8, 0.9, 0.9, 'F');
        font('bold', 6.8);
        setText(C.muted);
        doc.text(c.label.toUpperCase(), x + 3.5, y + 7.5);
        font('bold', c.value.length > 14 ? 11 : 13);
        setText(C.ink);
        doc.text(c.value, x + 3.5, y + 15);
        let fx = x + 3.5;
        if (c.change !== undefined) {
          const good = c.change === null ? null : c.invert ? c.change <= 0 : c.change >= 0;
          const badge = pctText(c.change);
          font('bold', 6.8);
          const bw = doc.getTextWidth(badge) + 5;
          setFill(good === null ? C.goldSoft : good ? C.greenSoft : C.redSoft);
          doc.roundedRect(fx, y + ch - 8.5, bw, 5, 2.5, 2.5, 'F');
          setText(good === null ? C.goldDark : good ? C.green : C.red);
          doc.text(badge, fx + bw / 2, y + ch - 5, { align: 'center' });
          fx += bw + 2;
        }
        if (c.foot) {
          font('normal', 6.5);
          setText(C.muted);
          doc.text(doc.splitTextToSize(c.foot, cw - (fx - x) - 3)[0], fx, y + ch - 5);
        }
      });
      y += ch + 4;
    }
    y += 1;
  };

  // ── horizontal bars (one value per row) ──
  const hBars = (rows: { label: string; value: number }[], color: RGB = C.gold) => {
    if (!rows.length) return;
    const rowH = 6.2;
    const height = rows.length * rowH;
    ensure(height + 8);
    const labelW = 46;
    const x0 = M + labelW;
    const plotW = W - M - x0 - 22;
    const maxV = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
    rows.forEach((r, i) => {
      const by = y + i * rowH;
      doc.setFont(nameFont, 'normal');
      doc.setFontSize(8);
      setText(C.text);
      const label = doc.splitTextToSize(r.label, labelW - 3)[0];
      doc.text(label, x0 - 2, by + 4, { align: 'right' });
      setFill(C.soft);
      doc.rect(x0, by + 1, plotW, rowH - 2, 'F');
      const w = (Math.abs(r.value) / maxV) * plotW;
      setFill(r.value < 0 ? C.red : color);
      if (w > 0.2) doc.rect(x0, by + 1, w, rowH - 2, 'F');
      font('bold', 7);
      setText(C.ink);
      doc.text(shortMoney(r.value), x0 + plotW + 2, by + 4);
    });
    y += height + 6;
  };

  // ── tables ──
  const table = (opts: {
    title?: string;
    sub?: string;
    head: string[];
    body: any[][];
    foot?: any[];
    nameCols?: number[];
    boldCols?: number[];
    colWidths?: Record<number, number>;
    fontSize?: number;
    didParseCell?: (d: any) => void;
  }) => {
    // small tables stay in one piece; long ones start where they are and continue on the next page
    ensure(Math.min(55, 22 + (Math.max(opts.body.length, 1) + (opts.foot ? 2 : 1)) * 6.6));
    if (opts.title) sectionTitle(opts.title, opts.sub);
    const columnStyles: Record<number, any> = {};
    opts.head.forEach((_, i) => {
      columnStyles[i] = { halign: 'center' }; // every column centred (header and rows)
      if (opts.nameCols?.includes(i)) columnStyles[i].font = nameFont;
      if (opts.boldCols?.includes(i)) {
        columnStyles[i].fontStyle = 'bold';
        columnStyles[i].textColor = C.ink;
      }
      if (opts.colWidths?.[i]) columnStyles[i].cellWidth = opts.colWidths[i];
    });
    autoTable(doc, {
      startY: y,
      theme: 'plain',
      margin: { left: M, right: M, top: TOP, bottom: 16 },
      head: [opts.head],
      body: opts.body.length ? opts.body : [[{ content: 'No data', colSpan: opts.head.length, styles: { textColor: C.muted } }]],
      foot: opts.foot && opts.body.length ? [opts.foot] : undefined,
      showFoot: 'lastPage',
      styles: { fontSize: opts.fontSize ?? 7.6, cellPadding: 1.8, textColor: C.text, halign: 'center', valign: 'middle', lineWidth: 0, overflow: 'linebreak' },
      headStyles: { fillColor: C.ink, textColor: C.gold, fontStyle: 'bold', fontSize: (opts.fontSize ?? 7.6) - 0.4, halign: 'center' },
      footStyles: { fillColor: C.goldSoft, textColor: C.ink, fontStyle: 'bold', halign: 'center' },
      alternateRowStyles: { fillColor: C.soft },
      columnStyles,
      willDrawPage: () => header(),
      didParseCell: (d: any) => {
        if (d.section === 'body' && d.row.index > 0) {
          d.cell.styles.lineWidth = { top: 0.1 };
          d.cell.styles.lineColor = C.line;
        }
        opts.didParseCell?.(d);
      },
    });
    y = (doc.lastAutoTable?.finalY || y) + 8;
  };
  const growthCell = (col: number) => (d: any) => {
    if (d.section !== 'body' || d.column.index !== col) return;
    const raw = String(d.cell.raw ?? '');
    if (raw === 'NEW' || raw === '-') {
      d.cell.styles.textColor = C.goldDark;
    } else if (raw.startsWith('+')) d.cell.styles.textColor = C.green;
    else if (raw.startsWith('-')) d.cell.styles.textColor = C.red;
    d.cell.styles.fontStyle = 'bold';
  };
  const negCell = (cols: number[]) => (d: any) => {
    if (d.section !== 'body' || !cols.includes(d.column.index)) return;
    if (String(d.cell.raw ?? '').startsWith('-')) d.cell.styles.textColor = C.red;
  };

  // ── sales by day (several days only) ──
  const byDayTable = (ls: DailySalesLine[]) => {
    const byDay = groupBy(ls, (l) => l.date).sort((a, b) => a.key.localeCompare(b.key));
    table({
      title: 'Sales by Day',
      head: ['Date', 'Day', 'Invoices', 'Customers', 'Gross', 'Returns', 'Net'],
      body: byDay.map((g) => [fmtDay(g.key), weekday(g.key), whole(g.invoices), whole(g.customers), money(g.gross), g.returns ? `-${money(g.returns)}` : '0.00', money(g.net)]),
      boldCols: [6],
      didParseCell: negCell([5]),
    });
  };

  // ── KPI cards of a set of lines vs its previous period ──
  const kpiCards = (tot: ReturnType<typeof totalsOf>, pv: DailyTotals) => {
    const avgInv = tot.invoices ? tot.gross / tot.invoices : 0;
    const prevAvgInv = pv.invoices ? pv.gross / pv.invoices : 0;
    const curMargin = margin(tot);
    const prevMargin = margin(pv);
    const kpis: Card[] = [
      { label: 'Net Sales', value: `AED ${money(tot.net)}`, change: change(tot.net, pv.net), foot: `prev ${shortMoney(pv.net)}`, accent: C.gold },
      { label: 'Gross Sales', value: `AED ${money(tot.gross)}`, change: change(tot.gross, pv.gross), foot: `prev ${shortMoney(pv.gross)}`, accent: C.goldDark },
      {
        label: 'Returns',
        value: `AED ${money(tot.returns)}`,
        change: change(tot.returns, pv.returns),
        invert: true,
        foot: tot.gross ? `${((tot.returns / tot.gross) * 100).toFixed(1)}% of gross` : '',
        accent: C.red,
      },
      { label: 'Invoices', value: whole(tot.invoices), change: change(tot.invoices, pv.invoices), foot: `prev ${whole(pv.invoices)}`, accent: C.ink },
      { label: 'Avg Invoice', value: `AED ${money(avgInv)}`, change: change(avgInv, prevAvgInv), foot: 'gross / invoices', accent: C.ink },
      { label: 'Customers', value: whole(tot.customers), change: change(tot.customers, pv.customers), foot: `prev ${whole(pv.customers)}`, accent: C.ink },
      { label: 'Items Sold', value: whole(tot.qty), change: change(tot.qty, pv.qty), foot: `${whole(tot.products)} products`, accent: C.green },
    ];
    if (showCosts) {
      kpis.push(
        { label: 'Gross Profit', value: `AED ${money(tot.profit)}`, change: change(tot.profit, pv.profit), foot: `prev ${shortMoney(pv.profit)}`, accent: C.green },
        {
          label: 'Margin',
          value: curMargin === null ? '-' : `${curMargin.toFixed(1)}%`,
          foot: prevMargin === null ? '' : `prev ${prevMargin.toFixed(1)}%`,
          accent: C.green,
        },
      );
    }
    cards(kpis);
  };

  // ── the four breakdowns (city → customers → category → products) ──
  const cityTable = (ls: DailySalesLine[], tot: ReturnType<typeof totalsOf>) => {
    const byCity = groupBy(ls, (l) => custCity(l.customerId));
    table({
      title: 'Sales by City',
      head: ['City', 'Customers', 'Invoices', 'Net', 'Share'],
      body: byCity.slice(0, 12).map((g) => [g.key, whole(g.customers), whole(g.invoices), money(g.net), share(g.net, tot.net)]),
      nameCols: [0],
      boldCols: [3],
    });
  };

  const customersTable = (ls: DailySalesLine[], tot: ReturnType<typeof totalsOf>, withSp: boolean) => {
    const byCustomer = groupBy(ls, (l) => l.customerId);
    table({
      title: 'Top Customers',
      sub: `${byCustomer.length} customer${byCustomer.length === 1 ? '' : 's'} • top 15 by net sales`,
      head: ['#', 'Customer', 'City', ...(withSp ? ['Salesperson'] : []), 'Invoices', 'Net', 'Share'],
      body: byCustomer.slice(0, 15).map((g, i) => [
        String(i + 1),
        custName(g.key),
        custCity(g.key),
        ...(withSp ? [spName(g.lines[0].salespersonId)] : []),
        whole(g.invoices),
        money(g.net),
        share(g.net, tot.net),
      ]),
      nameCols: withSp ? [1, 3] : [1],
      boldCols: [withSp ? 5 : 4],
      colWidths: { 0: 7 },
    });
  };

  const categoryTable = (ls: DailySalesLine[], tot: ReturnType<typeof totalsOf>) => {
    const byCategory = groupBy(ls, (l) => shortCategory(data.products[l.productId]?.category || 'Uncategorized'));
    table({
      title: 'Sales by Category',
      head: ['Category', 'Products', 'Qty', 'Net', 'Share'],
      body: byCategory
        .slice(0, 12)
        .map((g) => [g.key, whole(new Set(g.lines.map((l) => l.productId)).size), whole(g.qty), money(g.net), share(g.net, tot.net)]),
      nameCols: [0],
      boldCols: [3],
    });
  };

  const productsTable = (ls: DailySalesLine[], tot: ReturnType<typeof totalsOf>) => {
    const byProduct = groupBy(ls, (l) => l.productId);
    table({
      title: 'Top Products',
      sub: `${byProduct.length} product${byProduct.length === 1 ? '' : 's'} • top 15 by net sales`,
      // GP (gross profit) + GP % after Share — for everyone (only lines that have a cost count)
      head: ['#', 'Barcode', 'Product', 'Qty', 'Net', 'Share', 'GP', 'GP %'],
      body: byProduct.slice(0, 15).map((g, i) => {
        const row = [String(i + 1), data.products[g.key]?.barcode || '-', prodName(g.key), whole(g.qty), money(g.net), share(g.net, tot.net)];
        const pt = totalsOf(g.lines);
        const m = margin(pt);
        row.push(m === null ? '-' : money(pt.profit), m === null ? '-' : `${m.toFixed(1)}%`);
        return row;
      }),
      nameCols: [2],
      boldCols: [4],
      colWidths: { 0: 7, 1: 26 },
      didParseCell: negCell([6, 7]),
    });
  };

  // ── returns (biggest 25 lines) ──
  const returnsTable = (ls: DailySalesLine[], tot: ReturnType<typeof totalsOf>, withSp: boolean) => {
    const returns = ls.filter((l) => l.amount < 0).sort((a, b) => a.amount - b.amount);
    const head = ['Invoice', ...(oneDay ? [] : ['Date']), 'Customer', ...(withSp ? ['Salesperson'] : []), 'Product', 'Qty', 'Amount'];
    table({
      title: 'Returns',
      sub: `${returns.length} return line${returns.length === 1 ? '' : 's'} • AED ${money(tot.returns)}${returns.length > 25 ? ' • biggest 25' : ''}`,
      head,
      body: returns
        .slice(0, 25)
        .map((l) => [
          l.invoice || '-',
          ...(oneDay ? [] : [fmtDay(l.date)]),
          custName(l.customerId),
          ...(withSp ? [spName(l.salespersonId)] : []),
          prodName(l.productId),
          whole(Math.abs(l.qty)),
          `-${money(Math.abs(l.amount))}`,
        ]),
      nameCols: ['Customer', 'Salesperson', 'Product'].map((h) => head.indexOf(h)).filter((i) => i >= 0),
      fontSize: 7,
      didParseCell: (d) => {
        if (d.section === 'body' && d.column.index === head.length - 1) {
          d.cell.styles.textColor = C.red;
          d.cell.styles.fontStyle = 'bold';
        }
      },
    });
  };

  // ── declining customers: bought in both periods, less now (top 10 by the drop) ──
  const decliningTable = (ls: DailySalesLine[], spId: string | null, withSp: boolean) => {
    const stats = data.customerStats || {};
    const rows = groupBy(ls, (l) => l.customerId)
      .map((g) => ({ id: g.key, cur: g.net, prev: stats[g.key]?.prevNet || 0, sp: g.lines[0].salespersonId }))
      .filter((r) => r.prev > 0 && r.cur > 0 && r.cur < r.prev && (!spId || r.sp === spId))
      .sort((a, b) => b.prev - b.cur - (a.prev - a.cur));
    const drop = rows.reduce((sum, r) => sum + (r.prev - r.cur), 0);
    table({
      title: 'Declining Customers',
      sub: `Bought less than in ${prevText} • ${rows.length} customer${rows.length === 1 ? '' : 's'} • AED ${money(drop)} less${rows.length > 10 ? ' • biggest 10' : ''}`,
      head: ['#', 'Customer', 'City', ...(withSp ? ['Salesperson'] : []), 'Previous', 'This Period', 'Change', 'Change %'],
      body: rows.slice(0, 10).map((r, i) => [
        String(i + 1),
        custName(r.id),
        custCity(r.id),
        ...(withSp ? [spName(r.sp)] : []),
        money(r.prev),
        money(r.cur),
        `-${money(r.prev - r.cur)}`,
        pctText(change(r.cur, r.prev)),
      ]),
      nameCols: withSp ? [1, 3] : [1],
      boldCols: [withSp ? 5 : 4],
      colWidths: { 0: 7 },
      didParseCell: (d) => {
        negCell([withSp ? 6 : 5])(d);
        growthCell(withSp ? 7 : 6)(d);
      },
    });
  };

  // ── missed customers: regular buyers whose usual gap has passed twice (top 10 by their average order) ──
  const missedTable = (spId: string | null, withSp: boolean) => {
    const rows = Object.entries(data.customerStats || {})
      .map(([id, st]) => ({ id, st, since: st.lastPurchase ? dayDiff(st.lastPurchase, period.end) : 0 }))
      .filter((r) => (!spId || r.st.salespersonId === spId) && r.st.purchaseDays >= 3 && r.st.avgGapDays > 0 && r.since > Math.max(2 * r.st.avgGapDays, 7))
      .sort((a, b) => b.st.avgOrder - a.st.avgOrder);
    table({
      title: 'Missed Customers',
      sub: `Buy regularly but no order for more than twice their usual gap (to ${fmtDay(period.end)}) • ${rows.length} customer${rows.length === 1 ? '' : 's'}${rows.length > 10 ? ' • top 10 by average order' : ''}`,
      head: ['#', 'Customer', 'City', ...(withSp ? ['Salesperson'] : []), 'Last Purchase', 'Days Since', 'Usually Every', 'Avg Order'],
      body: rows.slice(0, 10).map((r, i) => [
        String(i + 1),
        custName(r.id),
        custCity(r.id),
        ...(withSp ? [spName(r.st.salespersonId)] : []),
        fmtDay(r.st.lastPurchase),
        whole(r.since),
        `${Math.max(1, Math.round(r.st.avgGapDays))} days`,
        money(r.st.avgOrder),
      ]),
      nameCols: withSp ? [1, 3] : [1],
      boldCols: [withSp ? 8 : 7],
      colWidths: { 0: 7 },
      didParseCell: (d) => {
        if (d.section === 'body' && d.column.index === (withSp ? 5 : 4)) {
          d.cell.styles.textColor = C.red;
          d.cell.styles.fontStyle = 'bold';
        }
      },
    });
  };

  // ── one salesperson: cards → by day → city → customers → declining → missed → category → products → returns (each part starts a new page) ──
  const salespersonSection = (g: Group) => {
    const name = spName(g.key);
    const t = totalsOf(g.lines);
    const pv: DailyTotals =
      data.prevTotalsBySalesperson?.[g.key] ||
      (data.allSalespersons
        ? { gross: 0, returns: 0, net: data.prevNetBySalesperson[g.key] || 0, invoices: 0, customers: 0, qty: 0, profit: 0, costedSales: 0 }
        : prev);
    newPage(name);
    kpiCards(t, pv);
    if (!oneDay) {
      newPage(name);
      byDayTable(g.lines);
    }
    newPage(name);
    cityTable(g.lines, t);
    newPage(name);
    customersTable(g.lines, t, false);
    newPage(name);
    decliningTable(g.lines, g.key, false);
    newPage(name);
    missedTable(g.key, false);
    newPage(name);
    categoryTable(g.lines, t);
    newPage(name);
    productsTable(g.lines, t);
    if (g.lines.some((l) => l.amount < 0)) {
      newPage(name);
      returnsTable(g.lines, t, false);
    }
  };

  const bySp = groupBy(lines, (l) => l.salespersonId);

  if (!data.allSalespersons) {
    // ════════════════ ONE SALESPERSON ════════════════
    if (bySp[0]) salespersonSection(bySp[0]);
    else {
      newPage(spName(Object.keys(data.salespersons)[0] || ''));
      kpiCards(total, prev);
    }
  } else {
    // ════════════════ COMPANY OVERVIEW ════════════════
    newPage(companyLabel);
    kpiCards(total, prev);

    // ── salespersons ranking ──
    const curMargin = margin(total);
    const spIds = new Set([...bySp.map((g) => g.key), ...Object.keys(data.prevNetBySalesperson).filter((k) => data.salespersons[k])]);
    if (data.allSalespersons) {
      const head = ['#', 'Salesperson', 'Invoices', 'Customers', 'Gross', 'Returns', 'Net', 'Share', `vs ${oneDay ? 'Prev Day' : 'Prev'}`];
      if (showCosts) head.push('Profit', 'Margin');
      const body = bySp.map((g, i) => {
        const t = totalsOf(g.lines);
        const row: any[] = [
          String(i + 1),
          spName(g.key),
          whole(g.invoices),
          whole(g.customers),
          money(g.gross),
          g.returns ? `-${money(g.returns)}` : '0.00',
          money(g.net),
          share(g.net, total.net),
          pctText(change(g.net, data.prevNetBySalesperson[g.key] || 0)),
        ];
        if (showCosts) row.push(money(t.profit), margin(t) === null ? '-' : `${margin(t)!.toFixed(1)}%`);
        return row;
      });
      const foot: any[] = ['', 'Total', whole(total.invoices), whole(total.customers), money(total.gross), total.returns ? `-${money(total.returns)}` : '0.00', money(total.net), '100%', pctText(change(total.net, prev.net))];
      if (showCosts) foot.push(money(total.profit), curMargin === null ? '-' : `${curMargin.toFixed(1)}%`);
      table({
        title: 'Sales by Salesperson',
        sub: `${bySp.length} salesperson${bySp.length === 1 ? '' : 's'} sold in this period${spIds.size > bySp.length ? ` • ${spIds.size - bySp.length} sold in the previous period only` : ''}`,
        head,
        body,
        foot,
        nameCols: [1],
        boldCols: [6],
        colWidths: { 0: 7 },
        fontSize: showCosts ? 7 : 7.6,
        didParseCell: (d) => {
          growthCell(8)(d);
          negCell([5])(d);
        },
      });
      if (bySp.length > 1) {
        sectionTitle('Net Sales by Salesperson');
        hBars(bySp.map((g) => ({ label: spName(g.key), value: g.net })));
      }
    }

    // ── by day (several days only) ──
    if (!oneDay) {
      newPage(companyLabel);
      byDayTable(lines);
    }

    // each part on its own page so the sections never run into each other
    newPage(companyLabel);
    cityTable(lines, total);
    newPage(companyLabel);
    customersTable(lines, total, true);
    newPage(companyLabel);
    decliningTable(lines, null, true);
    newPage(companyLabel);
    missedTable(null, true);
    newPage(companyLabel);
    categoryTable(lines, total);
    newPage(companyLabel);
    productsTable(lines, total);

    // ── returns ──
    if (lines.some((l) => l.amount < 0)) {
      newPage(companyLabel);
      returnsTable(lines, total, true);
    }

    // ════════════════ ONE SECTION PER SALESPERSON (same layout as a salesperson's own report) ════════════════
    if (opts.includeSalespersonSections !== false) for (const g of bySp) salespersonSection(g);

  }

  // ── footer: page X of Y ──
  const pages = doc.internal.getNumberOfPages();
  for (let pg = 1; pg <= pages; pg++) {
    doc.setPage(pg);
    setDraw(C.line);
    doc.setLineWidth(0.2);
    doc.line(M, H - 10, W - M, H - 10);
    font('normal', 7);
    setText(C.muted);
    doc.text('ALMARAI ALARABIA TRADING', M, H - 6);
    doc.text(`Page ${pg} of ${pages}`, W - M, H - 6, { align: 'right' });
  }

  const name = oneDay ? `Daily_Sales_${period.start}` : `Sales_${period.start}_to_${period.end}`;
  return { doc, fileName: `${name}.pdf` };
}

// ════════════════ EMAIL ════════════════
export const DailySalesReport: Builder = async (range, reportName, salespersonIds) => {
  // a salesperson's own copy: his sales only, without the profit cards / columns (the product Margin columns still show)
  // several salespersons (a supervisor): the company part over them only + one PDF each, no profit
  const salespersonId = salespersonIds.length === 1 ? salespersonIds[0] : null;
  const multi = salespersonIds.length > 1;
  const data = await buildDailySalesReportData({
    start: range.start,
    end: range.end,
    onlySalespersonId: salespersonId,
    onlySalespersonIds: multi ? salespersonIds : undefined,
    showCosts: !salespersonIds.length,
  });
  const scope = salespersonIds.length ? scopeLabel(salespersonIds, await salespersonNames()) : 'All salespersons';
  if (!data.lines.length) return { scope, skip: 'No sales in this period' };

  // all salespersons: first PDF = the company part, then one PDF per salesperson (A-Z), all in the same email
  const toPdf = (d: any) => Buffer.from(d.output('arraybuffer') as ArrayBuffer);
  const { doc } = await buildDailySalesReportPdf(data, addArabicFontServer, { includeSalespersonSections: !!salespersonId, companyLabel: multi ? 'Selected Salespersons' : undefined });
  const fileName = attachmentName(salespersonId ? scope : multi ? 'Selected Salespersons' : 'All Salespersons', 'Daily_Sales');
  const pdf = toPdf(doc);
  const extraPdfs: { fileName: string; pdf: Buffer }[] = [];
  if (!salespersonId) {
    const spIds = [...new Set(data.lines.map((l) => l.salespersonId))].sort((a, b) =>
      (data.salespersons[a] || a).localeCompare(data.salespersons[b] || b, undefined, { sensitivity: 'base' }),
    );
    for (const id of spIds) {
      const spName = data.salespersons[id] || id;
      const one = await buildDailySalesReportPdf(
        {
          ...data,
          allSalespersons: false,
          lines: data.lines.filter((l) => l.salespersonId === id),
          prevTotals: data.prevTotalsBySalesperson?.[id] || { gross: 0, returns: 0, net: data.prevNetBySalesperson[id] || 0, invoices: 0, customers: 0, qty: 0, profit: 0, costedSales: 0 },
        },
        addArabicFontServer,
      );
      extraPdfs.push({ fileName: attachmentName(spName, 'Daily_Sales'), pdf: toPdf(one.doc) });
    }
  }

  // short summary in the email body
  let gross = 0;
  let returns = 0;
  const invoices = new Set<string>();
  const customers = new Set<string>();
  const bySp = new Map<string, number>();
  for (const l of data.lines) {
    if (l.amount > 0) {
      gross += l.amount;
      if (l.invoice) invoices.add(l.invoice);
      if (l.customerId) customers.add(l.customerId);
    } else returns += -l.amount;
    bySp.set(l.salespersonId, (bySp.get(l.salespersonId) || 0) + l.amount);
  }
  const net = gross - returns;
  const top = [...bySp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const when = periodText(range);
  const title = salespersonId ? `${reportName} — ${scope}` : multi ? `${reportName} — ${salespersonIds.length} salespersons` : reportName;

  const row = (label: string, value: string, extra = '') =>
    `<tr><td style="padding:6px 12px;color:#64748b;font-size:13px">${label}</td><td style="padding:6px 12px;font-weight:700;font-size:14px;color:#0f172a;text-align:right">${value}</td><td style="padding:6px 12px;font-size:12px;color:#64748b;text-align:right">${extra}</td></tr>`;
  const html = `
<div style="font-family:Segoe UI,Arial,sans-serif;max-width:620px;margin:0 auto;color:#0f172a">
  <div style="background:#0a0f1d;color:#fff;padding:18px 22px;border-radius:14px 14px 0 0">
    <div style="font-size:12px;letter-spacing:2px;color:#D4AF37;font-weight:700">BHS · SCHEDULED REPORT</div>
    <div style="font-size:20px;font-weight:700;margin-top:4px">${esc(title)}</div>
    <div style="font-size:13px;color:#cbd5e1;margin-top:2px">${esc(when)}</div>
  </div>
  <div style="border:1px solid #e2e8f0;border-top:none;border-radius:0 0 14px 14px;padding:16px 10px">
    <table style="width:100%;border-collapse:collapse">
      ${row('Net sales', `AED ${moneyText(net)}`, changeText(net, data.prevTotals.net))}
      ${row('Gross sales', `AED ${moneyText(gross)}`)}
      ${row('Returns', `AED ${moneyText(returns)}`)}
      ${row('Invoices', String(invoices.size), changeText(invoices.size, data.prevTotals.invoices))}
      ${row('Active customers', String(customers.size), changeText(customers.size, data.prevTotals.customers))}
    </table>
    ${salespersonId ? '' : `<div style="margin:14px 12px 6px;font-size:12px;font-weight:700;color:#64748b;letter-spacing:1px">TOP SALESPERSONS (NET)</div>
    <table style="width:100%;border-collapse:collapse">
      ${top.map(([id, v], i) => row(`${i + 1}. ${esc(data.salespersons[id] || id)}`, `AED ${moneyText(v)}`)).join('')}
    </table>`}
    <p style="margin:16px 12px 4px;font-size:12px;color:#94a3b8">${extraPdfs.length ? `Attached: the company PDF and one PDF per salesperson (${extraPdfs.length}).` : 'The full report is attached (PDF).'} Compared with ${esc(periodText(data.prevPeriod))}.</p>
  </div>
</div>`;
  const text = [
    `${title} — ${when}`,
    `Net sales: AED ${moneyText(net)}`,
    `Gross sales: AED ${moneyText(gross)}`,
    `Returns: AED ${moneyText(returns)}`,
    `Invoices: ${invoices.size}`,
    `Active customers: ${customers.size}`,
    '',
    extraPdfs.length ? `Attached: the company PDF and one PDF per salesperson (${extraPdfs.length}).` : 'The full report is attached (PDF).',
  ].join('\n');

  return { scope, fileName, pdf, extraPdfs, subject: `${title} — ${when}`, html, text };
};
