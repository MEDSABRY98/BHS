// Reads the text of a PDF in the browser, line by line (the words of one visual row joined left to right).
// pdf.js is loaded the first time a PDF is read (it is not bundled): only the library is downloaded, never the file.

const PDFJS_VERSION = '4.10.38';
const PDFJS_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build`;
let pdfjsPromise: Promise<any> | null = null;

async function loadPdfJs(): Promise<any> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const lib: any = await import(/* webpackIgnore: true */ `${PDFJS_BASE}/pdf.min.mjs`);
      const worker = await (await fetch(`${PDFJS_BASE}/pdf.worker.min.mjs`)).text();
      lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' }));
      return lib;
    })().catch((e) => {
      pdfjsPromise = null;
      throw new Error('Could not load the PDF reader (check the internet connection). ' + (e?.message || ''));
    });
  }
  return pdfjsPromise;
}

export async function readPdfLines(file: File): Promise<string[]> {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  const lines: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = content.items
      .map((it: any) => ({ str: String(it.str), x: it.transform[4] as number, y: Math.round(it.transform[5]) as number }))
      .filter((it: { str: string }) => it.str.trim() !== '');

    // words within 3 points of each other vertically are on the same row
    const rows = new Map<number, { str: string; x: number }[]>();
    items.forEach((it: { str: string; x: number; y: number }) => {
      let key: number | null = null;
      for (const k of rows.keys()) {
        if (Math.abs(k - it.y) <= 3) {
          key = k;
          break;
        }
      }
      if (key === null) key = it.y;
      rows.set(key, [...(rows.get(key) || []), it]);
    });
    [...rows.keys()]
      .sort((a, b) => b - a)
      .forEach((y) => {
        const line = rows.get(y)!.sort((a, b) => a.x - b.x).map((r) => r.str).join(' ').replace(/\s+/g, ' ').trim();
        if (line) lines.push(line);
      });
  }
  return lines;
}
