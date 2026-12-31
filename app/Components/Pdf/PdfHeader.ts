// The one header of the system's PDFs (the customer statement design):
// logo on the left, title over the company name on the right, closed by an orange line.
// Plain functions, no browser code: also used on the server (mail attachments, scheduled reports).

import { STATEMENT_LOGO, STATEMENT_LOGO_RATIO } from '@/app/SuppliersAnalysis/SuppliersTab/Statement/StatementLogo';
import { hasArabicText } from './Bidi';

type RGB = [number, number, number];
const NAVY: RGB = [17, 29, 54];
const ORANGE: RGB = [232, 84, 30];
const MUTED: RGB = [128, 135, 150];
const COMPANY = 'Al Marai Al Arabia Trading  |  Sole Proprietorship L.L.C';
const M = 14; // mm

export type PdfHeaderOptions = {
  /** short lines under the company name (period, filter, copy label …) */
  details?: (string | null | undefined | false)[];
  company?: string;
  /** shorter band, for pages whose content starts high */
  compact?: boolean;
};

/** how many of the document's units make one millimetre (some documents are in points) */
const unit = (doc: any) => 72 / 25.4 / doc.internal.scaleFactor;

/** Sets the font for the text and shrinks it until it fits; returns its width. */
function fit(doc: any, text: string, size: number, style: 'normal' | 'bold', maxWidth: number): number {
  if (hasArabicText(text) && doc.getFontList?.()?.Amiri) doc.setFont('Amiri', 'normal');
  else doc.setFont('helvetica', style);
  let s = size;
  doc.setFontSize(s);
  while (s > 6 && doc.getTextWidth(text) > maxWidth) doc.setFontSize((s -= 0.5));
  return Math.min(doc.getTextWidth(text), maxWidth);
}

type Line = { text: string; size: number; style: 'normal' | 'bold'; color: RGB; y: number };

function draw(doc: any, lineY: number, logoW: number, logoMid: number, lines: Line[]) {
  const u = unit(doc);
  const pageWidth = doc.internal.pageSize.getWidth();
  const right = pageWidth - M * u;

  doc.setFillColor(...ORANGE);
  doc.rect(0, lineY * u, pageWidth, u, 'F');
  const logoH = logoW / STATEMENT_LOGO_RATIO;
  doc.addImage(STATEMENT_LOGO, 'PNG', M * u, (logoMid - logoH / 2) * u, logoW * u, logoH * u, 'logo', 'FAST');

  // every line is centred on the widest one, against the right margin
  const maxWidth = pageWidth - (M * 2 + logoW + 8) * u;
  const center = right - Math.max(...lines.map((l) => fit(doc, l.text, l.size, l.style, maxWidth))) / 2;
  lines.forEach((l) => {
    fit(doc, l.text, l.size, l.style, maxWidth);
    doc.setTextColor(...l.color);
    doc.text(l.text, center, l.y * u, { align: 'center' });
  });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(0, 0, 0);
}

/** The first-page header. Returns the y (in the document's units) just under its line. */
export function drawPdfHeader(doc: any, title: string, { details = [], company = COMPANY, compact = false }: PdfHeaderOptions = {}): number {
  const extra = details.filter(Boolean).slice(0, compact ? 1 : 2) as string[];
  const lineY = compact ? 23 : 29;
  const titleY = compact ? (extra.length ? 9 : 11.5) : extra.length ? 11.5 : 14.5;
  const companyY = titleY + (compact ? 5 : 6);
  const firstDetail = companyY + (compact ? 4.8 : 5);
  draw(doc, lineY, compact ? 46 : 58, lineY / 2, [
    { text: title, size: compact ? 15 : 18, style: 'bold', color: NAVY, y: titleY },
    { text: company, size: 8.5, style: 'normal', color: MUTED, y: companyY },
    ...extra.map((text, i): Line => ({ text, size: 7.5, style: 'normal', color: MUTED, y: firstDetail + i * 4 })),
  ]);
  return (lineY + 1) * unit(doc);
}

/** The slim header of the following pages. Returns the y just under its line. */
export function drawPdfRunningHeader(doc: any, title: string, detail?: string): number {
  draw(doc, 17, 36, 8.5, [
    { text: title, size: 12, style: 'bold', color: NAVY, y: detail ? 8 : 10.5 },
    ...(detail ? [{ text: detail, size: 7.5, style: 'normal' as const, color: MUTED, y: 13 }] : []),
  ]);
  return 18 * unit(doc);
}
