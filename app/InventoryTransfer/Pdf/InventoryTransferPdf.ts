import autoTable from 'jspdf-autotable';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import type { Signer } from '@/app/Components/Signatures/SignatureTypes';
import { drawSignatures } from '@/app/Components/Signatures/DrawSignatures';
import type { TransferRecord } from '../Utils/InventoryTransferTypes';
import { prepareArabicDoc } from '@/app/Components/Pdf/shared';

/** Fixed signatures of the sending company's copy. */
const SENDER_SIGNERS: Signer[] = [
  { title: 'Warehouse Manager', name: '' },
  { title: 'Supply Chain Department', name: '' },
];


const RECEIVER_COMPANY = 'Almarai Alarabia Trading Sole Proprietorship L.L.C.';

const fmt2 = (n: number) => String(n).padStart(2, '0');
const qtyText = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000));

/** Receiver copy: one signature box (same look as the shared signatures) on the right-hand side. */
function drawReceiverSignature(doc: any, y: number, margin: number) {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  let top = y + 14;
  if (top + 30 > H - 14) {
    doc.addPage();
    top = 30;
  }
  const boxW = 64;
  const x = W - margin - boxW;
  const cx = x + boxW / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  doc.setTextColor(15, 23, 42);
  doc.text('Receiver', cx, top, { align: 'center' });
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.3);
  doc.line(x + 3, top + 19, x + boxW - 3, top + 19);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('Signature & Date', cx, top + 23.5, { align: 'center' });
}

type RGB = [number, number, number];
const navy: RGB = [22, 50, 92];
const teal: RGB = [14, 116, 144];
const ink: RGB = [30, 41, 59];
const gray: RGB = [100, 116, 139];
const line: RGB = [203, 213, 225];
const soft: RGB = [241, 245, 249];

/** Draws one full copy (header, details, table, signatures) on the current page. */
function drawCopy(doc: any, rec: TransferRecord, copyLabel: string, signers: Signer[] | null) {
  const W = doc.internal.pageSize.getWidth();
  const M = 16;

  // light header: navy rule + title on the left, copy label on the right
  doc.setFillColor(...navy);
  doc.rect(0, 0, W, 5, 'F');
  doc.setFillColor(...teal);
  doc.rect(0, 5, W, 1, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...gray);
  doc.text('ALMARAI ALARABIA TRADING', M, 16, { charSpace: 0.6 });
  doc.setFontSize(20);
  doc.setTextColor(...navy);
  doc.text('Inventory Transfer', M, 26);

  doc.setFontSize(8);
  const lw = doc.getTextWidth(copyLabel) + 8;
  doc.setDrawColor(...teal);
  doc.setLineWidth(0.4);
  doc.roundedRect(W - M - lw, 12, lw, 7, 1.5, 1.5, 'S');
  doc.setTextColor(...teal);
  doc.text(copyLabel, W - M - lw / 2, 16.8, { align: 'center' });

  // details band
  const d = rec.createdAt ? new Date(rec.createdAt) : new Date();
  const dateStr = `${fmt2(d.getDate())}/${fmt2(d.getMonth() + 1)}/${d.getFullYear()}`;
  const top = 33;
  doc.setFillColor(...soft);
  doc.roundedRect(M, top, W - 2 * M, 17, 2, 2, 'F');
  const cell = (label: string, value: string, x: number, size = 10) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...gray);
    doc.text(label.toUpperCase(), x, top + 6, { charSpace: 0.5 });
    doc.setFontSize(size);
    doc.setTextColor(...ink);
    doc.text(value, x, top + 12.5);
  };
  cell('Transfer No.', rec.transferId, M + 5);
  cell('Date', dateStr, M + 48);
  cell('To', RECEIVER_COMPANY, M + 78, 8.5);

  autoTable(doc, {
    startY: top + 23,
    head: [['#', 'Barcode', 'Product Name', 'Qty']],
    body: rec.items.map((it, i) => [String(i + 1), it.barcode || '—', it.name || 'Unknown Product', qtyText(it.qty)]),
    foot: [['', '', 'TOTAL', qtyText(rec.totalQty)]],
    showFoot: 'lastPage',
    theme: 'plain',
    headStyles: { fillColor: navy, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', fontSize: 8 },
    footStyles: { fillColor: soft, textColor: navy, fontStyle: 'bold', halign: 'center', fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 2.6, halign: 'center', valign: 'middle', textColor: ink, lineColor: line, lineWidth: { bottom: 0.2 } as any },
    columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 42 }, 3: { cellWidth: 26 } },
    margin: { left: M, right: M, bottom: 22 },
  });

  const endY = (doc as any).lastAutoTable?.finalY ?? top + 23;
  if (signers) drawSignatures(doc, signers, { y: endY + 12, margin: M, heading: 'Authorized Signatures', footer: 14 });
  else drawReceiverSignature(doc, endY, M);
}

export async function downloadInventoryTransferPDF(rec: TransferRecord) {
  const jsPDFModule = await import('jspdf');
  const doc: any = new jsPDFModule.default({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await prepareArabicDoc(doc); // Arabic font + order

  // copy 1 — stays with us
  drawCopy(doc, rec, 'SENDER COPY', SENDER_SIGNERS);
  // copy 2 — same report on its own page(s), for the Sister Company's receiver to sign
  doc.addPage();
  drawCopy(doc, rec, 'RECEIVER COPY', null);

  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(136, 136, 136);
    doc.text(`Page ${p} of ${pages}`, W - 16, H - 8, { align: 'right' });
  }
  saveTrackedPdf(doc, `${rec.transferId.replace(/[\\/:*?"<>|]+/g, '_')}.pdf`);
}
