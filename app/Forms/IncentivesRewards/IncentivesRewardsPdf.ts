'use client';

// Incentives & Rewards PDF — same look as the Supplier Payment form: navy/gold hairline header,
// date/type/currency strip, employees table (paged), total box + amount in words, notes, signatures.

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { saveTrackedPdf } from '@/app/AdminControl/Code/Audit/TrackedDownload';
import { COMPANY_NAME, formatAmount, formatLongDate } from '../Shared/FormsUtils';
import { amountWordsIn, currencyOf, rowsTotal, type IncentivesRewards } from './IncentivesRewardsTypes';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';

type RGB = [number, number, number];
const C = {
  navy: [24, 46, 86] as RGB,
  accent: [196, 160, 82] as RGB,
  soft: [245, 247, 251] as RGB,
  border: [222, 227, 236] as RGB,
  ink: [17, 24, 39] as RGB,
  text: [55, 65, 81] as RGB,
  grey: [110, 117, 130] as RGB,
  white: [255, 255, 255] as RGB,
};

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const hasArabic = (s: string) => ARABIC.test(s || '');

const W = 210;
const PH = 297;
const M = 16;
const CW = W - M * 2;

export async function generateIncentivesRewardsPdf(form: IncentivesRewards) {
  const cur = currencyOf(form.CURRENCY);
  const signers = await pickSignatures('incentives-rewards', { title: `Incentives & Rewards` });
  if (!signers) return null; // cancelled

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const texts = [form.NOTES, form.PERIOD, ...form.ROWS.flatMap((r) => [r.NAME, r.DEPARTMENT, r.REASON])];
  if (texts.some(hasArabic)) {
    try {
      await addArabicFont(doc);
    } catch {
      // continue without the Arabic font
    }
  }
  doc.setProperties({ title: `Incentives & Rewards — ${form.DATE}`, author: COMPANY_NAME });

  const label = (t: string, x: number, y: number, c: RGB = C.grey, size = 6.6) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(size);
    doc.setTextColor(...c);
    doc.text(t.toUpperCase(), x, y, { charSpace: 0.55 });
  };
  const textFont = (s: string, style: 'normal' | 'bold' = 'normal') => {
    if (hasArabic(s)) doc.setFont('Amiri', 'normal');
    else doc.setFont('helvetica', style);
  };
  /** one line of text in a cell, cut to the width, Arabic aligned right */
  const cell = (s: string, x: number, w: number, y: number, bold = false) => {
    if (!s) return;
    textFont(s, bold ? 'bold' : 'normal');
    const shown = (doc.splitTextToSize(s, w) as string[])[0];
    if (hasArabic(s)) doc.text(shown, x + w, y, { align: 'right' });
    else doc.text(shown, x, y);
  };

  const header = () => {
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
    doc.text('Forms  ·  Incentives & Rewards', M + 19, 24.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(...C.navy);
    const sp = 1;
    const t1 = 'INCENTIVES';
    const t2 = '& REWARDS';
    doc.text(t1, W - M - (doc.getTextWidth(t1) + sp * (t1.length - 1)), 18.5, { charSpace: sp });
    doc.text(t2, W - M - (doc.getTextWidth(t2) + sp * (t2.length - 1)), 25, { charSpace: sp });
  };
  header();

  // ── Date / Currency / Period strip ────────────────────────
  let y = 36;
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.setFillColor(...C.soft);
  doc.roundedRect(M, y, CW, 15, 2.5, 2.5, 'FD');
  const cols: [string, string][] = [
    ['Date', formatLongDate(form.DATE)],
    ['Currency', cur.name],
    ['Period', form.PERIOD || '—'],
  ];
  cols.forEach(([l, v], i) => {
    const x = M + 6 + (i * CW) / 3;
    if (i) {
      doc.setDrawColor(...C.border);
      doc.line(x - 3.5, y + 3, x - 3.5, y + 12);
    }
    label(l, x, y + 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.6);
    doc.setTextColor(...C.ink);
    textFont(v, 'bold');
    if (hasArabic(v)) doc.text(v, x + CW / 3 - 12, y + 11.6, { align: 'right' });
    else doc.text(v, x, y + 11.6);
  });
  y += 15 + 7;

  // ── Employees table ─────────────────────────────────────
  // the Reason column only when at least one row has a reason; otherwise its space goes to the other columns
  const hasReason = form.ROWS.some((r) => r.REASON.trim());
  const colW = hasReason ? { n: 10, name: 46, dept: 36, amount: 34 } : { n: 12, name: 66, dept: 56, amount: 44 };
  const reasonW = CW - colW.n - colW.name - colW.dept - colW.amount;
  const x0 = M;
  const xName = x0 + colW.n;
  const xDept = xName + colW.name;
  const xAmt = xDept + colW.dept;
  const xReason = xAmt + colW.amount;
  const headH = 10;
  const minRowH = 11;
  const bottomLimit = PH - 20;
  /** centre of each column */
  const cx = { n: x0 + colW.n / 2, name: xName + colW.name / 2, dept: xDept + colW.dept / 2, amt: xAmt + colW.amount / 2, reason: xReason + reasonW / 2 };

  const tableHead = () => {
    doc.setFillColor(...C.navy);
    doc.roundedRect(x0, y, CW, headH, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...C.accent);
    const hy = y + headH / 2 + 1;
    const head = (t: string, x: number) => doc.text(t, x, hy, { align: 'center', charSpace: 0.4 });
    head('#', cx.n);
    head('EMPLOYEE', cx.name);
    head('JOB TITLE', cx.dept);
    head(`AMOUNT (${cur.code})`, cx.amt);
    if (hasReason) head('REASON', cx.reason);
    y += headH;
  };
  tableHead();

  /** text centred in a column; long text wraps (up to 3 lines) and is centred vertically in the row */
  const center = (s: string, x: number, w: number, rowTop: number, rowH: number, bold = false) => {
    if (!s) return;
    textFont(s, bold ? 'bold' : 'normal');
    const lines = (doc.splitTextToSize(s, w) as string[]).slice(0, 3);
    const lh = 3.9;
    const top = rowTop + rowH / 2 - (lines.length * lh) / 2 + lh * 0.78;
    lines.forEach((ln, k) => doc.text(ln, x, top + k * lh, { align: 'center' }));
  };

  form.ROWS.forEach((r, i) => {
    doc.setFontSize(8.6);
    textFont(r.REASON);
    const reasonLines = r.REASON ? Math.min(3, (doc.splitTextToSize(r.REASON, reasonW - 6) as string[]).length) : 1;
    const rowH = Math.max(minRowH, reasonLines * 3.9 + 6);
    if (y + rowH > bottomLimit) {
      doc.addPage();
      header();
      y = 36;
      tableHead();
    }
    if (i % 2 === 0) {
      doc.setFillColor(...C.soft);
      doc.rect(x0, y, CW, rowH, 'F');
    }
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.2);
    doc.line(x0, y + rowH, x0 + CW, y + rowH);
    doc.setFontSize(8.6);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...C.grey);
    center(String(i + 1), cx.n, colW.n - 2, y, rowH);
    doc.setTextColor(...C.ink);
    center(r.NAME, cx.name, colW.name - 4, y, rowH, true);
    doc.setTextColor(...C.text);
    center(r.DEPARTMENT, cx.dept, colW.dept - 4, y, rowH);
    doc.setTextColor(...C.ink);
    center(formatAmount(r.AMOUNT), cx.amt, colW.amount - 4, y, rowH, true);
    doc.setTextColor(...C.text);
    if (hasReason) center(r.REASON, cx.reason, reasonW - 6, y, rowH);
    y += rowH;
  });
  y += 7;

  // ── Total (right) + amount in words (left) ──────────────
  const total = rowsTotal(form.ROWS);
  const tw = 70;
  const tx = W - M - tw;
  const ww = CW - tw - 6;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.8);
  const words = doc.splitTextToSize(amountWordsIn(total, cur.code), ww - 12) as string[];
  const boxH = Math.max(22, 14 + words.length * 4.2);
  if (y + boxH > bottomLimit) {
    doc.addPage();
    header();
    y = 36;
  }

  doc.setFillColor(...C.navy);
  doc.roundedRect(tx, y, tw, boxH, 2.5, 2.5, 'F');
  label(`Total (${form.ROWS.length} employee${form.ROWS.length === 1 ? '' : 's'})`, tx + 5, y + 7, C.accent, 6.8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...C.white);
  doc.text(`${cur.code} ${formatAmount(total)}`, W - M - 5, y + boxH - 6, { align: 'right' });

  doc.setFillColor(...C.white);
  doc.setDrawColor(...C.border);
  doc.roundedRect(M, y, ww, boxH, 2.5, 2.5, 'FD');
  doc.setFillColor(...C.accent);
  doc.rect(M, y + 4, 1.2, boxH - 8, 'F');
  label('Amount in words', M + 6, y + 6.5, C.navy);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.8);
  doc.setTextColor(...C.ink);
  doc.text(words, M + 6, y + 12, { lineHeightFactor: 1.35 });
  y += boxH + 8;

  // ── Notes (only when written) ───────────────────────────
  if (form.NOTES.trim()) {
    textFont(form.NOTES);
    doc.setFontSize(9.2);
    const lines = doc.splitTextToSize(form.NOTES.trim(), CW - 12) as string[];
    const lineH = 9.2 * 1.45 * 0.3528;
    const notesH = Math.max(16, 8 + lines.length * lineH + 3);
    if (y + notesH + 4 > bottomLimit) {
      doc.addPage();
      header();
      y = 36;
    }
    label('Notes', M, y, C.navy, 7);
    y += 3;
    doc.setDrawColor(...C.border);
    doc.setFillColor(...C.white);
    doc.roundedRect(M, y, CW, notesH, 2.5, 2.5, 'FD');
    textFont(form.NOTES);
    doc.setFontSize(9.2);
    doc.setTextColor(...C.text);
    if (hasArabic(form.NOTES)) doc.text(lines, W - M - 6, y + 7, { align: 'right', lineHeightFactor: 1.45 });
    else doc.text(lines, M + 6, y + 7, { lineHeightFactor: 1.45 });
    y += notesH + 7;
  }

  // ── Signatures: the people chosen when exporting (bottom of the last page) ──
  if (signers.length && y > PH - 70) {
    doc.addPage();
    header();
    y = 36;
  }
  drawSignatures(doc, signers, { y, margin: M, bottom: true, footer: 16 });

  // ── Page numbers ────────────────────────────────────────
  const pages = doc.getNumberOfPages();
  if (pages > 1) {
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...C.grey);
      doc.text(`Page ${p} of ${pages}`, W - M, PH - 8, { align: 'right' });
    }
  }

  const fileName = `Incentives_Rewards_${form.DATE}.pdf`;
  saveTrackedPdf(doc, fileName);
  return fileName;
}
