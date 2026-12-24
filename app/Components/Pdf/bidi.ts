// Plain functions with no React or browser code: shared by the browser downloads and the server (mail attachments, scheduled reports).

// Arabic / mixed text in jsPDF.
// By default jsPDF orders mixed lines wrongly (brackets flip, English words jump to the wrong side).
// Its built-in Bidi engine does it right when told that the text is logical, the paragraph is right-to-left
// and the output must be visual (with mirrored brackets). Call enableArabicBidi(doc) once after creating the document:
// every doc.text() / autoTable cell that contains Arabic is then ordered correctly; text without Arabic is untouched.

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

export const BIDI_OPTIONS = {
  isInputVisual: false,
  isOutputVisual: true,
  isInputRtl: true,
  isOutputRtl: false,
  isSymmetricSwapping: true,
};

export const hasArabicText = (s: unknown): boolean => ARABIC.test(Array.isArray(s) ? (s as unknown[]).flat(2).join('') : String(s ?? ''));

export function enableArabicBidi<T extends { text: any }>(doc: T): T {
  const flag = '__arabicBidi';
  if ((doc as any)[flag]) return doc;
  const original = doc.text.bind(doc);
  // Arabic text is drawn (and measured) with Amiri when the doc has it, even if the file sets helvetica for everything else
  const withAmiri = <R,>(text: any, fn: () => R): R => {
    const d: any = doc;
    if (!hasArabicText(text) || !d.getFontList?.()?.Amiri) return fn();
    const f = d.getFont?.();
    if (!f || f.fontName === 'Amiri') return fn();
    d.setFont('Amiri', 'normal');
    try {
      return fn();
    } finally {
      d.setFont(f.fontName, f.fontStyle);
    }
  };
  (doc as any).text = (text: any, x: any, y: any, options?: any, ...rest: any[]) =>
    withAmiri(text, () =>
      hasArabicText(text) ? original(text, x, y, { ...(options || {}), ...BIDI_OPTIONS }, ...rest) : original(text, x, y, options, ...rest)
    );
  const width = (doc as any).getTextWidth?.bind(doc);
  if (width) (doc as any).getTextWidth = (text: any) => withAmiri(text, () => width(text));
  // every line break of the document (its own splitTextToSize calls and autoTable cells) measures Arabic the way it is drawn
  const split = (doc as any).splitTextToSize?.bind(doc);
  if (split) {
    (doc as any).splitTextToSize = (text: any, maxlen: number, options?: any) => {
      if (typeof text !== 'string' || !hasArabicText(text)) return split(text, maxlen, options);
      const size = options?.fontSize;
      const before = size && (doc as any).getFontSize ? (doc as any).getFontSize() : 0;
      if (size) (doc as any).setFontSize(size);
      try {
        return wrapText(doc, text, maxlen);
      } finally {
        if (size && before) (doc as any).setFontSize(before);
      }
    };
  }
  (doc as any)[flag] = true;
  return doc;
}

/**
 * Wraps text to a width, measuring each line the way it is drawn. jsPDF's splitTextToSize measures Arabic letter by letter
 * (every letter in its wide stand-alone shape), but the text is drawn joined, which is narrower, so its lines break far too early.
 * Here the line is joined first (doc.processArabic) and then measured. Set the font and size before calling it.
 */
export function wrapText(doc: any, text: string, maxWidth: number): string[] {
  const shape = (s: string) => (hasArabicText(s) && typeof doc.processArabic === 'function' ? doc.processArabic(s) : s);
  const out: string[] = [];
  for (const para of String(text ?? '').split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && doc.getTextWidth(shape(next)) > maxWidth) {
        out.push(line);
        line = w;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}
