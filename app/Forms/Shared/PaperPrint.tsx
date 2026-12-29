'use client';

// PDF of a paper form = the very same sheet that is on screen (Cairo font, logo header, bilingual labels), drawn to an image and placed on A4.
// So the PDF always looks exactly like the form.

import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import jsPDF from 'jspdf';
import { saveTrackedPdf } from '@/app/Admin/Audit/TrackedDownload';
import { COMPANY_NAME } from './FormsUtils';

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export async function paperSheetToPdf(sheet: ReactElement, title: string, fileName: string) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff;z-index:-1;';
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    root.render(sheet);
    await nextFrame();
    await nextFrame();
    try {
      await Promise.all([document.fonts.load('400 13px Cairo', 'Aa'), document.fonts.load('700 13px Cairo', 'Aa'), document.fonts.load('400 13px Cairo', 'نموذج'), document.fonts.load('700 13px Cairo', 'نموذج')]);
      await document.fonts.ready;
    } catch {
      // fall back to the system font
    }
    await Promise.all(Array.from(host.querySelectorAll('img')).map((img) => (img.complete ? Promise.resolve() : new Promise<void>((r) => { img.onload = () => r(); img.onerror = () => r(); }))));
    const node = host.firstElementChild as HTMLElement;
    let canvas: HTMLCanvasElement;
    try {
      // the browser's own layout (SVG snapshot): text and Arabic come out exactly as on screen
      const { toCanvas } = await import('html-to-image');
      canvas = await toCanvas(node, { pixelRatio: 2.5, backgroundColor: '#ffffff', cacheBust: true });
    } catch (e) {
      console.warn('html-to-image failed, using html2canvas', e);
      const html2canvas = (await import('html2canvas')).default;
      canvas = await html2canvas(node, { scale: 2.5, backgroundColor: '#ffffff', useCORS: true, logging: false });
    }

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setProperties({ title, author: COMPANY_NAME });
    let w = 210;
    let h = (210 * canvas.height) / canvas.width;
    if (h > 297) {
      h = 297;
      w = (297 * canvas.width) / canvas.height;
    }
    doc.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', (210 - w) / 2, 0, w, h);
    saveTrackedPdf(doc, fileName);
  } finally {
    root.unmount();
    host.remove();
  }
}

