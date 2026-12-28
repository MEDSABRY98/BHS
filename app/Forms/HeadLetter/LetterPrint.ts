'use client';

// Head Letter: prints the letter on a plain white A4 page, or with the company letterhead drawn on it.
// The top / bottom margins stay empty on EVERY page (repeating table header / footer),
// so the text lands inside the pre-printed letterhead paper.
// @page margin is 0, so the browser has no room to add its own date / URL lines.

export interface LetterMargins {
  top: number; // mm
  bottom: number; // mm
  left: number; // mm
  right: number; // mm
}

export interface LetterSignature {
  id: string;
  name: string;
  title: string;
}

export type SignatureAlign = 'start' | 'center' | 'end';

/** The letterhead space at the top is fixed (the company paper), it can not be changed from the page. */
export const FIXED_TOP_MM = 50;

/** The company paper as a full A4 picture (public folder), for printing on plain paper / saving a ready PDF. */
export const LETTERHEAD_IMAGE = '/Company-Letterhead.jpg?v=2';
/** the drawn footer needs at least this much empty space under the text */
export const LETTERHEAD_BOTTOM_MM = 40;

export const DEFAULT_MARGINS: LetterMargins = { top: FIXED_TOP_MM, bottom: 30, left: 20, right: 20 };

/** Shared look of the letter text, used by the editor on screen and by the printout. */
export const LETTER_CONTENT_CSS = `
.lh-content { font-family: Arial, Tahoma, sans-serif; font-size: 12pt; line-height: 1.5; color: #000; word-wrap: break-word; }
.lh-content p, .lh-content div { margin: 0; }
/* each line / paragraph follows the language of its own text: Arabic from the right, English from the left */
.lh-content p, .lh-content div, .lh-content li, .lh-content h1, .lh-content h2, .lh-content h3 { unicode-bidi: plaintext; }
.lh-sigs, .lh-sigs div { unicode-bidi: normal; }
.lh-content ul { list-style: disc; padding-inline-start: 1.6em; margin: 0.3em 0; }
.lh-content ol { list-style: decimal; padding-inline-start: 1.6em; margin: 0.3em 0; }
.lh-content b, .lh-content strong { font-weight: bold; }
.lh-content i, .lh-content em { font-style: italic; }
.lh-content u { text-decoration: underline; }
.lh-content table { border-collapse: collapse; }
.lh-content td, .lh-content th { border: 1px solid #000; padding: 2px 6px; }
.lh-content hr { border: 0; border-top: 1px solid #000; margin: 0.6em 0; }
.lh-sigs { display: flex; flex-direction: column; gap: 4mm; margin-top: 14mm; break-inside: avoid; page-break-inside: avoid; }
.lh-sigs-head { direction: ltr; text-align: left; border-top: 1px solid #222; }
.lh-sigs-head span { display: inline-block; margin-top: -1px; padding-top: 2mm; border-top: 3px solid #E8541E; font-size: 9pt; font-weight: bold; letter-spacing: 0.25em; text-transform: uppercase; color: #222; }
.lh-sig-row { display: flex; gap: 8mm; direction: ltr; } /* first chosen = left, whatever the letter's text direction */
.lh-sig-row.lh-fill .lh-sig { flex: 1 1 0; min-width: 0; }
.lh-sig { min-width: 55mm; text-align: center; break-inside: avoid; page-break-inside: avoid; }
.lh-sig-space { height: 16mm; }
.lh-sig-line { border-top: 1px solid #000; margin-bottom: 2mm; }
.lh-sig-name { font-weight: bold; }
.lh-sig-title { font-size: 0.92em; }
`;

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const JUSTIFY: Record<SignatureAlign, string> = { start: 'flex-start', center: 'center', end: 'flex-end' };

export function signaturesHtml(signatures: LetterSignature[], align: SignatureAlign): string {
  const list = signatures.filter((s) => s.name.trim() || s.title.trim());
  if (!list.length) return '';
  const card = (s: LetterSignature) =>
    `<div class="lh-sig"><div class="lh-sig-space"></div><div class="lh-sig-line"></div>` +
    `<div class="lh-sig-name">${esc(s.name.trim())}</div>` +
    (s.title.trim() ? `<div class="lh-sig-title">${esc(s.title.trim())}</div>` : '') +
    `</div>`;
  // everything in ONE row, like the PDFs: 3 or more share the width equally, 1-2 follow the chosen position
  const fill = list.length >= 3;
  const justify = fill ? 'center' : JUSTIFY[align];
  return `<div class="lh-sigs"><div class="lh-sigs-head"><span>Signatures</span></div><div class="lh-sig-row${fill ? ' lh-fill' : ''}" style="justify-content:${justify}">${list.map(card).join('')}</div></div>`;
}

export interface LetterPrintOptions {
  html: string;
  dir: 'rtl' | 'ltr';
  margins: LetterMargins;
  signatures: LetterSignature[];
  signatureAlign: SignatureAlign;
  title?: string;
  letterhead?: boolean; // true = draw the company paper behind every page
}

/** The full printable page (plain white A4). */
export function buildLetterDocument(opts: LetterPrintOptions): string {
  const { html, dir, margins, signatures, signatureAlign, letterhead } = opts;
  const bottom = letterhead ? Math.max(margins.bottom, LETTERHEAD_BOTTOM_MM) : margins.bottom;
  // a fixed element is repeated by the browser on every printed page
  const paper = letterhead ? `<img class="lh-paper" alt="" src="${window.location.origin}${LETTERHEAD_IMAGE}">` : '';
  return `<!doctype html><html dir="${dir}"><head><meta charset="utf-8"><title>${esc(opts.title || 'Letter')}</title>
<style>
@page { size: A4; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
body { padding: 0 ${margins.right}mm 0 ${margins.left}mm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.lh-paper { position: fixed; left: 0; top: 0; width: 210mm; height: 296.5mm; z-index: 0; }
table.lh-frame { position: relative; z-index: 1; width: 100%; border-collapse: collapse; }
/* signatures follow the text, a little below it */
.lh-page > .lh-sigs { margin-top: 14mm; }
table.lh-frame > thead > tr > td, table.lh-frame > tfoot > tr > td, table.lh-frame > tbody > tr > td { padding: 0; border: 0; }
${LETTER_CONTENT_CSS}
</style></head><body>${paper}
<table class="lh-frame">
<thead><tr><td><div style="height:${margins.top}mm"></div></td></tr></thead>
<tfoot><tr><td><div style="height:${bottom}mm"></div></td></tr></tfoot>
<tbody><tr><td><div class="lh-content lh-page">
<div class="lh-text">${html}</div>${signaturesHtml(signatures, signatureAlign)}
</div></td></tr></tbody>
</table>
</body></html>`;
}

/** Moves the signatures down to the bottom of the last page, just above the footer. */
export function pinSignatures(idoc: Document, pageContentMm: number): void {
  const sigs = idoc.querySelector<HTMLElement>('.lh-page > .lh-sigs');
  const text = idoc.querySelector<HTMLElement>('.lh-page > .lh-text');
  if (!sigs || !text) return;
  const pageH = (pageContentMm * 96) / 25.4;
  const base = text.getBoundingClientRect().top;
  // a line never splits between two pages: add up the space each page break leaves
  let shift = 0;
  const walker = idoc.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const range = idoc.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    range.selectNodeContents(node);
    for (const line of Array.from(range.getClientRects())) {
      const top = line.top - base + shift;
      const bottom = top + line.height;
      if (line.height < pageH && Math.floor(top / pageH) !== Math.floor((bottom - 0.5) / pageH)) shift += Math.floor(bottom / pageH) * pageH - top;
    }
  }
  const box = sigs.getBoundingClientRect();
  let top = box.top - base + shift;
  let page = Math.floor(top / pageH);
  const gap = 30; // about 8mm clear of the footer and its QR codes
  if (top + box.height + gap > (page + 1) * pageH) top = ++page * pageH; // does not fit: the whole block starts a new page
  const extra = (page + 1) * pageH - box.height - top - gap;
  // padding, not margin: the browser drops a margin at a page break
  if (extra > 0) sigs.style.paddingTop = `${extra}px`;
}

export function printLetter(opts: LetterPrintOptions): void {
  const doc = buildLetterDocument(opts);
  const iframe = document.createElement('iframe');
  // A4 sized but off screen, so the text wraps exactly like on paper and can be measured
  iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0';
  document.body.appendChild(iframe);
  const win = iframe.contentWindow;
  const idoc = iframe.contentDocument;
  if (!win || !idoc) {
    iframe.remove();
    return;
  }
  idoc.open();
  idoc.write(doc);
  idoc.close();

  const cleanup = () => setTimeout(() => iframe.remove(), 1000);
  const go = async () => {
    // print only after the company paper picture has loaded
    const img = idoc.querySelector<HTMLImageElement>('img.lh-paper');
    if (img) await img.decode().catch(() => {});
    const bottom = opts.letterhead ? Math.max(opts.margins.bottom, LETTERHEAD_BOTTOM_MM) : opts.margins.bottom;
    pinSignatures(idoc, 297 - opts.margins.top - bottom);
    win.focus();
    win.onafterprint = cleanup;
    win.print();
    setTimeout(() => iframe.isConnected && iframe.remove(), 300000);
  };
  const fonts = (idoc as Document & { fonts?: FontFaceSet }).fonts;
  if (fonts?.ready) fonts.ready.then(() => setTimeout(go, 50)).catch(go);
  else setTimeout(go, 200);
}
