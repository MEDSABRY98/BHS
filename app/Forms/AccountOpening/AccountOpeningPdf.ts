'use client';

// One-page New Customer / Supplier PDF — same look as the Supplier Payment form:
// navy/gold hairline, date + type strip, name card, the credit limit and payment term boxes, signatures.

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { COMPANY_NAME, formatAmount, formatLongDate } from '../Shared/FormsUtils';
import { kindLabel, type AccountOpening } from './AccountOpeningTypes';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';

type RGB = [number, number, number];
const C = {
  navy: [24, 46, 86] as RGB,
  accent: [196, 160, 82] as RGB,
  soft: [245, 247, 251] as RGB,
  border: [222, 227, 236] as RGB,
  ink: [17, 24, 39] as RGB,
  grey: [110, 117, 130] as RGB,
  white: [255, 255, 255] as RGB,
};

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const hasArabic = (s: string) => ARABIC.test(s || '');

const W = 210;
const M = 16;
const CW = W - M * 2;

export async function generateAccountOpeningPdf(form: AccountOpening) {
  const signers = await pickSignatures('account-opening', { title: 'New Customer / Supplier' });
  if (!signers) return null; // cancelled

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc); // Arabic + English + numbers in the right order, and Arabic lines that wrap at the real width
  if ([form.NAME, form.PAYMENT_TERM].some(hasArabic)) {
    try {
      await addArabicFont(doc);
    } catch {
      // continue without the Arabic font
    }
  }
  const kind = kindLabel(form.KIND);
  doc.setProperties({ title: `New ${kind} — ${form.NAME}`, author: COMPANY_NAME });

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
  const value = (v: string, x: number, y: number, w: number, size: number, right = false) => {
    textFont(v, 'bold');
    doc.setFontSize(size);
    doc.setTextColor(...C.ink);
    const shown = (doc.splitTextToSize(v, w)[0] as string) || '';
    if (hasArabic(v)) doc.text(shown, x + w, y, { align: 'right' });
    else doc.text(shown, right ? x + w : x, y, right ? { align: 'right' } : undefined);
  };

  // ── Top hairline ─────────────────────────────────────────
  doc.setFillColor(...C.navy);
  doc.rect(0, 0, W, 5, 'F');
  doc.setFillColor(...C.accent);
  doc.rect(0, 5, W, 0.6, 'F');

  // ── Company (left) ───────────────────────────────────────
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
  doc.text(`Forms  ·  New ${kind}`, M + 19, 24.5);

  // ── Title (right) ────────────────────────────────────────
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...C.navy);
  const sp = 1;
  const t1 = 'NEW';
  const t2 = kind.toUpperCase();
  doc.text(t1, W - M - (doc.getTextWidth(t1) + sp * (t1.length - 1)), 18.5, { charSpace: sp });
  doc.text(t2, W - M - (doc.getTextWidth(t2) + sp * (t2.length - 1)), 25, { charSpace: sp });

  // ── Date / Type strip ───────────────────────────────────
  let y = 36;
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.setFillColor(...C.soft);
  doc.roundedRect(M, y, CW, 15, 2.5, 2.5, 'FD');
  const cols: [string, string][] = [
    ['Date', formatLongDate(form.DATE)],
    ['Account Type', kind],
  ];
  cols.forEach(([l, v], i) => {
    const x = M + 6 + (i * CW) / 2;
    if (i) {
      doc.setDrawColor(...C.border);
      doc.line(x - 3.5, y + 3, x - 3.5, y + 12);
    }
    label(l, x, y + 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.6);
    doc.setTextColor(...(i === 1 ? C.navy : C.ink));
    doc.text(v, x, y + 11.6);
  });

  // ── Name card ───────────────────────────────────────────
  y += 15 + 7;
  const cardH = 19;
  doc.setDrawColor(...C.border);
  doc.setFillColor(...C.white);
  doc.roundedRect(M, y, CW, cardH, 2.5, 2.5, 'FD');
  doc.setFillColor(...C.navy);
  doc.rect(M, y + 4, 1.4, cardH - 8, 'F');
  label(`${kind} Name`, M + 6, y + 6.5, C.accent, 6.8);
  value(form.NAME, M + 6, y + 13.8, CW - 12, 11.5);
  y += cardH + 7;

  // ── Detail boxes: one row ─────────────────────────────────
  const dash = '—';
  const boxes: [string, string][] = [
    ['Credit Limit', form.CREDIT_LIMIT > 0 ? `AED ${formatAmount(form.CREDIT_LIMIT)}` : dash],
    ['Payment Term', form.PAYMENT_TERM || dash],
  ];
  const gap = 6;
  const bw = (CW - gap) / 2;
  boxes.forEach(([l, v], i) => {
    const x = M + (i % 2) * (bw + gap);
    const by = y;
    doc.setDrawColor(...C.border);
    doc.setFillColor(...C.white);
    doc.roundedRect(x, by, bw, 18, 2.5, 2.5, 'FD');
    label(l, x + 5, by + 6.5, C.navy);
    value(v, x + 5, by + 13.4, bw - 10, 10.5);
  });
  y += 18 + 8;

  // ── Signatures: the people chosen when exporting (bottom of the page) ──
  drawSignatures(doc, signers, { y, margin: M, bottom: true, footer: 16 });

  const safeName = (form.NAME || '').replace(/[^\w؀-ۿ -]+/g, '').trim().replace(/\s+/g, '_').slice(0, 40);
  const fileName = `New_${kind}_${safeName || kind}_${form.DATE}.pdf`;
  saveTrackedPdf(doc, fileName);
  return fileName;
}
