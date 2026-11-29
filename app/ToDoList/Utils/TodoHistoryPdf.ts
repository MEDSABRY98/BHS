'use client';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { addArabicFont } from '@/app/Components/Pdf/shared';
import { enableArabicBidi } from '@/app/Components/Pdf/bidi';
import { saveTrackedPdf } from '@/app/AdminControl/Code/Audit/TrackedDownload';
import { formatDateTime, formatDay, type TodoTask } from './TodoTypes';

/** One history card = the tasks of one day (of one person). */
export type TodoDayGroup = {
  id: string; // TD-20261129
  date: string; // yyyy-mm-dd
  assigneeName: string;
  tasks: TodoTask[];
};

type RGB = [number, number, number];
const ink: RGB = [15, 15, 15];
const gold: RGB = [212, 175, 55];
const gray: RGB = [100, 116, 139];
const line: RGB = [226, 232, 240];
const green: RGB = [21, 128, 61];
const red: RGB = [185, 28, 28];
const soft: RGB = [251, 248, 238];

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

export async function downloadTodoHistoryPdf(group: TodoDayGroup, showPerson: boolean, today: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let arabic = true;
  try {
    await addArabicFont(doc);
  } catch {
    arabic = false; // Arabic text falls back to the default font
  }
  enableArabicBidi(doc);

  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 16;

  // header band
  doc.setFillColor(...ink);
  doc.rect(0, 0, W, 27, 'F');
  doc.setFillColor(...gold);
  doc.rect(0, 27, W, 1.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(255, 255, 255);
  doc.text('ALMARAI ALARABIA TRADING', M, 15.6, { charSpace: 0.4 });
  doc.setFontSize(14);
  doc.setTextColor(...gold);
  doc.text('TASKS REPORT', W - M, 15, { align: 'right', charSpace: 0.9 });
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('TO DO LIST', W - M, 21, { align: 'right', charSpace: 0.8 });

  const done = group.tasks.filter((t) => t.IS_DONE).length;
  const open = group.tasks.length - done;
  // a task that is not done is 'Missed' once its day has passed, otherwise still 'Pending'
  const statusOf = (t: TodoTask) => (t.IS_DONE ? 'Done' : group.date < today ? 'Missed' : 'Pending');

  // details band
  const top = 35;
  doc.setFillColor(...soft);
  doc.roundedRect(M, top, W - 2 * M, 17, 2, 2, 'F');
  const cell = (label: string, value: string, x: number, color: RGB = ink, valueFont = 'helvetica') => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...gray);
    doc.text(label.toUpperCase(), x, top + 6, { charSpace: 0.5 });
    doc.setFont(valueFont, valueFont === 'Amiri' ? 'normal' : 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...color);
    doc.text(value, x, top + 12.5);
  };
  cell('Task ID', group.id, M + 5);
  cell('Date', formatDay(group.date), M + 50);
  if (showPerson && group.assigneeName) {
    cell('For', group.assigneeName, M + 112, ink, arabic && ARABIC.test(group.assigneeName) ? 'Amiri' : 'helvetica');
  }
  cell('Done / Not done', `${done} / ${open}`, W - M - 34);

  autoTable(doc, {
    startY: top + 23,
    head: [['#', 'Task', 'Status', 'Done At']],
    body: group.tasks.map((t, i) => [
      String(i + 1),
      t.NOTES ? `${t.TITLE}\n${t.NOTES}` : t.TITLE,
      statusOf(t),
      t.IS_DONE ? formatDateTime(t.DONE_AT) || '-' : '-',
    ]),
    theme: 'plain',
    styles: { halign: 'center', valign: 'middle', font: 'helvetica', fontSize: 8.5, cellPadding: 2.6, textColor: ink, lineColor: line, lineWidth: { bottom: 0.2 } as any },
    headStyles: { fillColor: ink, textColor: gold, fontStyle: 'bold', fontSize: 7.5 },
    columnStyles: { 0: { cellWidth: 10, textColor: gray }, 1: { halign: 'center' }, 2: { cellWidth: 24, fontStyle: 'bold' }, 3: { cellWidth: 36 } },
    margin: { left: M, right: M, bottom: 20 },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const raw = String(data.cell.raw ?? '');
      if (arabic && ARABIC.test(raw)) {
        data.cell.styles.font = 'Amiri';
        data.cell.styles.fontStyle = 'normal';
        data.cell.styles.fontSize = 9.5;
      }
      if (data.column.index === 2) data.cell.styles.textColor = raw === 'Done' ? green : raw === 'Missed' ? red : gray;
    },
  });

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(136, 136, 136);
    doc.text(`Page ${p} of ${pages}`, W - M, H - 8, { align: 'right' });
  }

  const person = showPerson && group.assigneeName ? `_${group.assigneeName.replace(/[\\/:*?"<>|\s]+/g, '_')}` : '';
  saveTrackedPdf(doc, `${group.id}${person}.pdf`);
}
