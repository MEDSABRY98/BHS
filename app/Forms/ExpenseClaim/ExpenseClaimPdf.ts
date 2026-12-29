'use client';

// Expense Claim PDF: navy/gold header, date + employee strip, the invoices grouped by account (subtotal per account) and the grand total.
// Part 2 (new page): the claim analysis — KPIs, spend by account bars, spend by invoice month, account breakdown table.

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/Shared';
import { enableArabicBidi } from '@/app/Components/Pdf/Bidi';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { COMPANY_NAME, formatAmount, formatDate, formatLongDate } from '../Shared/FormsUtils';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';
import { groupByAccount, linesTotal, type ExpenseClaim } from './ExpenseClaimTypes';

type RGB = [number, number, number];
const C = {
  navy: [24, 46, 86] as RGB,
  accent: [196, 160, 82] as RGB,
  soft: [245, 247, 251] as RGB,
  gold: [250, 244, 230] as RGB,
  border: [222, 227, 236] as RGB,
  ink: [17, 24, 39] as RGB,
  grey: [110, 117, 130] as RGB,
  white: [255, 255, 255] as RGB,
};
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const hasArabic = (s: string) => ARABIC.test(s || '');

export async function generateExpenseClaimPdf(form: ExpenseClaim, refNo?: string) {
  // who signs (Data Base → Signatories DB); cancelled = no PDF, nobody = no signature part
  const signers = await pickSignatures('expense-claim', { title: 'Expense Claim' });
  if (!signers) return null;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc); // Arabic + English + brackets in the right order
  if (hasArabic(form.EMPLOYEE_NAME) || form.LINES.some((l) => hasArabic(l.BENEFICIARY || '') || hasArabic(l.MEMO || '') || hasArabic(l.ACCOUNT))) {
    try {
      await addArabicFont(doc);
    } catch {
      // continue without the Arabic font
    }
  }
  const autoTableModule: any = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  const W = 210;
  const M = 16;
  const CW = W - M * 2;
  doc.setProperties({ title: `Expense Claim — ${form.EMPLOYEE_NAME}`, author: COMPANY_NAME });

  doc.setFillColor(...C.navy);
  doc.rect(0, 0, W, 5, 'F');
  doc.setFillColor(...C.accent);
  doc.rect(0, 5, W, 0.6, 'F');
  doc.setFillColor(...C.navy);
  doc.roundedRect(M, 13, 15, 15, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...C.accent);
  doc.text('AM', M + 7.5, 22.3, { align: 'center' });
  doc.setTextColor(...C.navy);
  doc.setFontSize(12.5);
  doc.text(COMPANY_NAME, M + 19, 19, { charSpace: 0.3 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...C.grey);
  doc.text('Forms  ·  Expense Claim', M + 19, 24.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...C.navy);
  const t1 = 'EXPENSE';
  const t2 = 'CLAIM';
  doc.text(t1, W - M - (doc.getTextWidth(t1) + (t1.length - 1)), 18.5, { charSpace: 1 });
  doc.text(t2, W - M - (doc.getTextWidth(t2) + (t2.length - 1)), 25, { charSpace: 1 });

  // date + employee strip
  const y = 36;
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.setFillColor(...C.soft);
  doc.roundedRect(M, y, CW, 15, 2.5, 2.5, 'FD');
  // every item is centred in its own equal column of the strip
  const cell = (label: string, value: string, cx: number, arabic = false) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...C.grey);
    doc.text(label, cx, y + 6, { charSpace: 0.55, align: 'center' });
    doc.setFont(arabic ? 'Amiri' : 'helvetica', arabic ? 'normal' : 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...C.ink);
    doc.text(value, cx, y + 12, { align: 'center' });
  };
  const ref = String(refNo || '').trim();
  const items: [string, string, boolean][] = [];
  // the saved form number first, then the date, then the employee
  if (ref) items.push(['FORM No.', ref, false]);
  items.push(['CLAIM DATE', formatLongDate(form.DATE), false]);
  items.push(['EMPLOYEE', form.EMPLOYEE_NAME, hasArabic(form.EMPLOYEE_NAME)]);
  const colW = CW / items.length;
  items.forEach(([label, value, ar], i) => cell(label, value, M + colW * i + colW / 2, ar));

  // table: one block per account (heading row, its invoices, subtotal)
  const groups = groupByAccount(form.LINES);
  const total = linesTotal(form.LINES);
  // the Beneficiary column only for old claims that still have one
  const withBen = form.LINES.some((l) => String(l.BENEFICIARY || '').trim());
  const withMemo = form.LINES.some((l) => String(l.MEMO || '').trim());
  const cols = 3 + (withBen ? 1 : 0) + (withMemo ? 1 : 0);
  const body: any[] = [];
  groups.forEach((g) => {
    body.push([{ content: g.account || '-', colSpan: cols, styles: { halign: 'left', fontStyle: 'bold', fillColor: C.gold, textColor: C.navy, fontSize: 9.5, cellPadding: { top: 3.2, bottom: 3.2, left: 4, right: 3 }, _acct: true } }]);
    g.lines.forEach((l, i) => body.push([String(i + 1), formatDate(l.INVOICE_DATE), ...(withBen ? [l.BENEFICIARY || '-'] : []), ...(withMemo ? [l.MEMO || '-'] : []), formatAmount(l.AMOUNT)]));
    body.push([{ content: `Subtotal · ${g.account || '-'}`, colSpan: cols - 1, styles: { halign: 'right', fontStyle: 'bold', fillColor: C.soft, textColor: C.navy, _sub: true } }, { content: formatAmount(g.total), styles: { fontStyle: 'bold', fillColor: C.soft, textColor: C.navy, _sub: true } }]);
  });

  const options: any = {
    startY: y + 15 + 7,
    margin: { left: M, right: M, bottom: 16 },
    head: [['#', 'INVOICE DATE', ...(withBen ? ['BENEFICIARY'] : []), ...(withMemo ? ['MEMO'] : []), 'INVOICE AMOUNT (AED)']],
    body,
    foot: [[{ content: 'TOTAL CLAIM', colSpan: cols - 1, styles: { halign: 'right' } }, formatAmount(total)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9.5, halign: 'center', valign: 'middle', cellPadding: 3, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 10, lineWidth: 0 },
    tableWidth: CW,
    // with no Beneficiary / Memo column the date takes the rest, so the table always fills the page
    columnStyles: { 0: { cellWidth: 12, textColor: C.grey }, 1: { cellWidth: cols === 3 ? CW - 12 - 46 : 32 }, [cols - 1]: { cellWidth: 46, fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if ((data.section === 'body' || data.section === 'foot') && hasArabic(String(data.cell.text?.join(' ') || ''))) {
        data.cell.styles.font = 'Amiri';
        data.cell.styles.fontStyle = 'normal';
      }
    },
  };
  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(options);
  else autoTable(doc, options);

  // ── Note section (after the table) ──
  let afterY: number = (doc as any).lastAutoTable?.finalY ?? y + 40;
  const noteText = (form.NOTE || '').trim();
  if (noteText) {
    const noteArabic = hasArabic(noteText);
    const pageH = doc.internal.pageSize.getHeight();
    doc.setFont(noteArabic ? 'Amiri' : 'helvetica', 'normal');
    doc.setFontSize(10.5);
    const lines = doc.splitTextToSize(noteText, CW - 12) as string[];
    const boxH = 12 + lines.length * 5.2;
    let top = afterY + 8;
    if (top + boxH > pageH - 16) { doc.addPage(); top = M; }
    doc.setFillColor(...C.soft);
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(M, top, CW, boxH, 2.5, 2.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...C.grey);
    doc.text('NOTE', M + 6, top + 6);
    doc.setFont(noteArabic ? 'Amiri' : 'helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(...C.navy);
    lines.forEach((ln, i) => {
      if (noteArabic) doc.text(ln, M + CW - 6, top + 12 + i * 5.2, { align: 'right' });
      else doc.text(ln, M + 6, top + 12 + i * 5.2);
    });
    afterY = top + boxH;
  }

  // ── Signatures: the people chosen when exporting (right under the table + note, never pinned to the page bottom) ──
  drawSignatures(doc, signers, { y: afterY, margin: M, bottom: false, footer: 16 });

  // ── Part 2: the claim analysis (its own page) ──
  drawClaimAnalysis(doc, form, groups, total, autoTable, { W, M, CW });

  const pages = doc.getNumberOfPages();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.grey);
    doc.text(`Page ${i} of ${pages}`, W - M, h - 7, { align: 'right' });
  }
  const fileName = `Expense_Claim_${form.EMPLOYEE_NAME.replace(/[^\p{L}\p{N}]+/gu, '_')}_${form.DATE}.pdf`;
  saveTrackedPdf(doc, fileName);
  return fileName;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1] || ym.slice(5, 7)} ${ym.slice(2, 4)}`;
const pct = (v: number, t: number) => (t > 0 ? (v / t) * 100 : 0);
const pctText = (v: number) => `${v >= 10 || v === 0 ? v.toFixed(0) : v.toFixed(1)}%`;

type Group = { account: string; lines: ExpenseClaim['LINES']; total: number };

function drawClaimAnalysis(doc: jsPDF, form: ExpenseClaim, groups: Group[], total: number, autoTable: any, dims: { W: number; M: number; CW: number }) {
  const { W, M, CW } = dims;
  const pageH = doc.internal.pageSize.getHeight();
  const lines = form.LINES.filter((l) => Number(l.AMOUNT) || l.INVOICE_DATE);
  if (!lines.length) return;

  doc.addPage();
  doc.setFillColor(...C.navy);
  doc.rect(0, 0, W, 5, 'F');
  doc.setFillColor(...C.accent);
  doc.rect(0, 5, W, 0.6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...C.navy);
  doc.text('CLAIM ANALYSIS', M, 19, { charSpace: 1 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.grey);
  doc.text(`Expense Claim  ·  ${formatLongDate(form.DATE)}`, M, 25);
  const emp = form.EMPLOYEE_NAME || '-';
  doc.setFont(hasArabic(emp) ? 'Amiri' : 'helvetica', hasArabic(emp) ? 'normal' : 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...C.navy);
  doc.text(emp, W - M, 22, { align: 'right' });

  let y = 32;
  const ensure = (h: number) => {
    if (y + h > pageH - 18) {
      doc.addPage();
      y = 16;
    }
  };
  const sectionTitle = (t: string) => {
    ensure(14);
    doc.setFillColor(...C.accent);
    doc.rect(M, y, 1.2, 5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...C.navy);
    doc.text(t, M + 4, y + 4, { charSpace: 0.5 });
    y += 9;
  };
  const fitText = (t: string, width: number, size: number, bold = true) => {
    const ar = hasArabic(t);
    doc.setFont(ar ? 'Amiri' : 'helvetica', ar ? 'normal' : bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    if (doc.getTextWidth(t) <= width) return t;
    for (let fs = size - 0.5; fs >= Math.max(7, size - 3.5); fs -= 0.5) {
      doc.setFontSize(fs);
      if (doc.getTextWidth(t) <= width) return t;
    }
    let s = t;
    while (s.length > 1 && doc.getTextWidth(s + '…') > width) s = s.slice(0, -1);
    return s + '…';
  };

  // ── KPIs ──
  const amounts = lines.map((l) => Number(l.AMOUNT) || 0);
  const largest = lines.reduce((a, b) => ((Number(b.AMOUNT) || 0) > (Number(a.AMOUNT) || 0) ? b : a), lines[0]);
  const dates = lines.map((l) => l.INVOICE_DATE).filter(Boolean).sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  const spanDays = first && last ? Math.round((Date.parse(last) - Date.parse(first)) / 86400000) + 1 : 0;
  const avg = amounts.length ? total / amounts.length : 0;
  const byTotal = [...groups].sort((a, b) => b.total - a.total);
  const top = byTotal[0];
  const kpis: [string, string, string][] = [
    ['INVOICE PERIOD', first ? `${formatDate(first)}${last && last !== first ? ` - ${formatDate(last)}` : ''}` : '-', spanDays ? `${spanDays} day${spanDays === 1 ? '' : 's'}` : ''],
    ['TOTAL CLAIM', `AED ${formatAmount(total)}`, `${groups.length} account${groups.length === 1 ? '' : 's'}`],
    ['INVOICES', String(lines.length), `avg AED ${formatAmount(avg)}`],
    ['LARGEST INVOICE', `AED ${formatAmount(Number(largest.AMOUNT) || 0)}`, `${pctText(pct(Number(largest.AMOUNT) || 0, total))} of the claim`],
    ['TOP ACCOUNT', top?.account || '-', top ? `AED ${formatAmount(top.total)} · ${pctText(pct(top.total, total))}` : ''],
    ['SMALLEST INVOICE', `AED ${formatAmount(Math.min(...amounts))}`, `median AED ${formatAmount(median(amounts))}`],
  ];
  const gap = 4;
  const tw = (CW - gap * 2) / 3;
  const th = 20;
  kpis.forEach(([label, value, sub], i) => {
    const x = M + (i % 3) * (tw + gap);
    const ty = y + Math.floor(i / 3) * (th + gap);
    const hero = label === 'TOTAL CLAIM';
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.3);
    doc.setFillColor(...(hero ? C.navy : C.soft));
    doc.roundedRect(x, ty, tw, th, 2.5, 2.5, hero ? 'F' : 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(...(hero ? C.accent : C.grey));
    doc.text(label, x + 4, ty + 5.5, { charSpace: 0.5 });
    const v = fitText(value, tw - 8, 11.5);
    doc.setTextColor(...(hero ? C.white : C.navy));
    doc.text(v, x + 4, ty + 12.3);
    if (sub) {
      const sv = fitText(sub, tw - 8, 7, false);
      doc.setTextColor(...(hero ? C.gold : C.grey));
      doc.text(sv, x + 4, ty + 17);
    }
  });
  y += th * 2 + gap + 9;

  // ── spend by account (horizontal bars) ──
  sectionTitle('SPEND BY ACCOUNT');
  const nameW = 52;
  const valW = 42;
  const barX = M + nameW + 3;
  const barW = CW - nameW - valW - 6;
  const maxT = Math.max(...byTotal.map((g) => g.total), 0) || 1;
  byTotal.forEach((g, i) => {
    ensure(8);
    const nm = fitText(g.account || '-', nameW, 8.5);
    doc.setTextColor(...C.ink);
    doc.text(nm, M, y + 4.3);
    doc.setFillColor(...C.soft);
    doc.roundedRect(barX, y + 0.8, barW, 4.6, 1.2, 1.2, 'F');
    const w = Math.max((g.total / maxT) * barW, g.total > 0 ? 1.5 : 0);
    if (w > 0) {
      doc.setFillColor(...(i === 0 ? C.navy : C.accent));
      doc.roundedRect(barX, y + 0.8, w, 4.6, 1.2, 1.2, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...C.navy);
    doc.text(formatAmount(g.total), W - M - 13, y + 4.3, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...C.grey);
    doc.text(pctText(pct(g.total, total)), W - M, y + 4.3, { align: 'right' });
    y += 7.5;
  });
  y += 5;

  // ── spend by invoice month (vertical bars; only when the invoices span 2+ months) ──
  const monthMap = new Map<string, { total: number; count: number }>();
  lines.forEach((l) => {
    const ym = (l.INVOICE_DATE || '').slice(0, 7);
    if (!ym) return;
    const m = monthMap.get(ym) || { total: 0, count: 0 };
    m.total += Number(l.AMOUNT) || 0;
    m.count += 1;
    monthMap.set(ym, m);
  });
  const months = Array.from(monthMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  if (months.length >= 2) {
    sectionTitle('SPEND BY INVOICE MONTH');
    const chartH = 38;
    ensure(chartH + 14);
    const top0 = y + 4;
    const base = top0 + chartH;
    const maxM = Math.max(...months.map(([, m]) => m.total)) || 1;
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.2);
    [0, 0.5, 1].forEach((f) => doc.line(M, base - chartH * f, W - M, base - chartH * f));
    const slot = CW / months.length;
    const bw = Math.min(16, slot * 0.6);
    months.forEach(([ym, m], i) => {
      const cx = M + slot * i + slot / 2;
      const h = (m.total / maxM) * chartH;
      doc.setFillColor(...(m.total === maxM ? C.navy : C.accent));
      if (h > 0) doc.roundedRect(cx - bw / 2, base - h, bw, h, 1, 1, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(months.length > 8 ? 5.8 : 6.8);
      doc.setTextColor(...C.navy);
      doc.text(formatAmount(m.total), cx, base - h - 1.6, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...C.grey);
      doc.text(monthLabel(ym), cx, base + 4.5, { align: 'center' });
      doc.setFontSize(6);
      doc.text(`${m.count} inv.`, cx, base + 8, { align: 'center' });
    });
    y = base + 15;
  }

  // ── account breakdown table ──
  sectionTitle('ACCOUNT BREAKDOWN');
  const body = byTotal.map((g) => {
    const amts = g.lines.map((l) => Number(l.AMOUNT) || 0);
    return [g.account || '-', String(g.lines.length), formatAmount(g.total), pctText(pct(g.total, total)), formatAmount(amts.length ? g.total / amts.length : 0), formatAmount(Math.max(...amts, 0))];
  });
  const options: any = {
    startY: y,
    margin: { left: M, right: M, bottom: 18 },
    head: [['ACCOUNT', 'INVOICES', 'TOTAL (AED)', 'SHARE', 'AVERAGE', 'LARGEST']],
    body,
    foot: [['TOTAL', String(lines.length), formatAmount(total), '100%', formatAmount(avg), formatAmount(Math.max(...amounts, 0))]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 8.8, halign: 'center', valign: 'middle', cellPadding: 2.6, lineColor: C.border, lineWidth: { top: 0.2, bottom: 0.2, left: 0, right: 0 }, overflow: 'linebreak' },
    headStyles: { fillColor: C.navy, textColor: C.accent, fontStyle: 'bold', fontSize: 7.8, lineWidth: 0 },
    footStyles: { fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: 9, lineWidth: 0 },
    columnStyles: { 0: { fontStyle: 'bold', textColor: C.navy }, 2: { fontStyle: 'bold' } },
    didParseCell: (data: any) => {
      if (data.section === 'body' && hasArabic(String(data.cell.text?.join(' ') || ''))) {
        data.cell.styles.font = 'Amiri';
        data.cell.styles.fontStyle = 'normal';
      }
    },
  };
  if (typeof (doc as any).autoTable === 'function') (doc as any).autoTable(options);
  else autoTable(doc, options);
}

function median(vals: number[]) {
  if (!vals.length) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
