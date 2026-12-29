'use client';

// Monthly purchases of one supplier — PDF (landscape, navy/gold like the other supplier reports).

import jsPDF from 'jspdf';
import { addArabicFont } from '@/app/Components/Pdf/Shared';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { enableArabicBidi, hasArabicText } from '@/app/Components/Pdf/Bidi';

export interface MonthlyPdfData {
  name: string;
  term: string | number;
  year: number;
  months: { month: string; previous: number; current: number }[];
  cards: { label: string; value: string; average?: number }[];
}

type RGB = [number, number, number];
const C = {
  navy: [24, 46, 86] as RGB,
  accent: [196, 160, 82] as RGB,
  soft: [245, 247, 251] as RGB,
  border: [222, 227, 236] as RGB,
  grey: [110, 117, 130] as RGB,
  previous: [148, 163, 184] as RGB,
  current: [184, 134, 11] as RGB,
};
const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (n: number) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/** One supplier on the current page. */
function drawSupplierPage(doc: jsPDF, { name, term, year, months, cards }: MonthlyPdfData) {
  const W = 297;
  const M = 12;
  const text = (value: string, x: number, y: number, size: number, color: RGB, bold = false, align: 'left' | 'center' | 'right' = 'left') => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    doc.text(value, x, y, { align });
  };

  doc.setFillColor(...C.navy);
  doc.rect(0, 0, W, 5, 'F');
  doc.setFillColor(...C.accent);
  doc.rect(0, 5, W, 0.6, 'F');
  text(name, M, 18, 15, C.navy, true);
  text(`Payment Term: ${term} Days`, M, 24.5, 9, C.grey);
  text('MONTHLY PURCHASES', W - M, 18, 13, C.navy, true, 'right');
  text(`${year - 1} / ${year}`, W - M, 24.5, 9, C.grey, false, 'right');

  const gap = 4;
  const cardW = (W - 2 * M - gap * (cards.length - 1)) / cards.length;
  cards.forEach((c, i) => {
    const x = M + i * (cardW + gap);
    doc.setFillColor(...C.soft);
    doc.setDrawColor(...C.border);
    doc.roundedRect(x, 31, cardW, 25, 3, 3, 'FD');
    text(c.label.toUpperCase(), x + cardW / 2, 38, 7.5, C.grey, true, 'center');
    text(c.value, x + cardW / 2, 46, 13, C.navy, true, 'center');
    if (c.average !== undefined) text(`Monthly Avg: ${money(c.average)}`, x + cardW / 2, 52, 7.5, C.grey, false, 'center');
  });

  // chart
  const left = M + 14;
  const right = W - M;
  const top = 68;
  const bottom = 185;
  const values = months.flatMap((m) => [m.previous, m.current]);
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const range = max - min || 1;
  const yOf = (v: number) => top + ((max - v) / range) * (bottom - top);
  doc.setLineWidth(0.2);
  for (let i = 0; i <= 4; i++) {
    const v = min + (range * i) / 4;
    doc.setDrawColor(...C.border);
    doc.line(left, yOf(v), right, yOf(v));
    text(short(v), left - 2, yOf(v) + 1, 7, C.grey, false, 'right');
  }
  const slot = (right - left) / months.length;
  const barW = slot * 0.36;
  months.forEach((m, i) => {
    const center = left + slot * i + slot / 2;
    ([['previous', C.previous, -barW], ['current', C.current, 0]] as const).forEach(([key, color, offset]) => {
      const v = m[key];
      if (!v) return;
      const x = center + offset;
      doc.setFillColor(...color);
      doc.rect(x, Math.min(yOf(v), yOf(0)), barW - 0.4, Math.abs(yOf(v) - yOf(0)), 'F');
      // two bars of about the same height: lift this year's number so the two don't overlap
      const lift = key === 'current' && m.previous > 0 && v > 0 && Math.abs(yOf(v) - yOf(m.previous)) < 4 ? Math.max(0, yOf(v) - yOf(m.previous) + 4) : 0;
      text(short(v), x + barW / 2, v > 0 ? yOf(v) - 1.8 - lift : yOf(v) + 4.5, 9, C.navy, true, 'center');
    });
    text(m.month, center, bottom + (min < 0 ? 9 : 6), 8, C.grey, true, 'center'); // room for a number under a negative bar
  });

  [[C.previous, String(year - 1), W / 2 - 18], [C.current, String(year), W / 2 + 6]].forEach(([color, label, x]) => {
    doc.setFillColor(...(color as RGB));
    doc.rect(x as number, 196, 3.5, 3.5, 'F');
    text(label as string, (x as number) + 5, 199, 8.5, C.grey, true);
  });
}

async function createDoc(names: string[]) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  enableArabicBidi(doc);
  if (names.some(hasArabicText)) {
    try {
      await addArabicFont(doc);
    } catch {
      // continue without the Arabic font
    }
  }
  return doc;
}

export async function generateMonthlyChartPdf(data: MonthlyPdfData) {
  const doc = await createDoc([data.name]);
  drawSupplierPage(doc, data);
  const safeName = data.name.replace(/[\\/:*?"<>|]+/g, ' ').trim();
  saveTrackedPdf(doc, `${safeName} Monthly Purchases ${data.year - 1}-${data.year}.pdf`);
}

/** One file, a page for each supplier, in the order given. */
export async function generateAllMonthlyChartsPdf(list: MonthlyPdfData[]) {
  if (!list.length) return;
  const doc = await createDoc(list.map((d) => d.name));
  list.forEach((data, i) => {
    if (i) doc.addPage();
    drawSupplierPage(doc, data);
  });
  const { year } = list[0];
  saveTrackedPdf(doc, `Suppliers Monthly Purchases ${year - 1}-${year}.pdf`);
}
