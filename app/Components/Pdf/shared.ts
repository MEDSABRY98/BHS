'use client';

import { enableArabicBidi } from './bidi';

export async function addArabicFont(doc: any): Promise<void> {
  const fontUrls = [
    'https://raw.githubusercontent.com/google/fonts/main/ofl/amiri/Amiri-Regular.ttf',
    'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/amiri/Amiri-Regular.ttf'
  ];

  for (const url of fontUrls) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Status ${response.status}`);

      const fontArrayBuffer = await response.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(fontArrayBuffer);
      const len = bytes.byteLength;
      for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const fontBase64 = btoa(binary);

      doc.addFileToVFS('Amiri-Regular.ttf', fontBase64);
      doc.addFont('Amiri-Regular.ttf', 'Amiri', 'normal');
      doc.setFont('Amiri');

      console.log(`Arabic font loaded from ${url}`);
      return;
    } catch (e) {
      console.warn(`Failed to load font from ${url}`, e);
    }
  }

  throw new Error('Failed to load Arabic font from all sources');
}

// Arabic support for PDFs that draw with helvetica: loads Amiri once (cached), registers it on the doc and turns on the Arabic ordering.
// Text without Arabic keeps its font; any text with Arabic is drawn with Amiri automatically. If the font can't be downloaded the PDF is still made.
let arabicFontData: string | null = null;

export async function loadArabicFontData(): Promise<string | null> {
  if (arabicFontData) return arabicFontData;
  const urls = [
    'https://raw.githubusercontent.com/google/fonts/main/ofl/amiri/Amiri-Regular.ttf',
    'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/amiri/Amiri-Regular.ttf',
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Status ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
      arabicFontData = btoa(binary);
      return arabicFontData;
    } catch (e) {
      console.warn(`Failed to load font from ${url}`, e);
    }
  }
  return null;
}

export function applyArabicFont(doc: any, data: string | null): void {
  if (data) {
    doc.addFileToVFS('Amiri-Regular.ttf', data);
    doc.addFont('Amiri-Regular.ttf', 'Amiri', 'normal');
  }
  enableArabicBidi(doc);
}

export async function prepareArabicDoc(doc: any): Promise<void> {
  applyArabicFont(doc, await loadArabicFontData());
}
