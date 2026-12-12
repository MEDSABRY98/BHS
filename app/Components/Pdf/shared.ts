'use client';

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
