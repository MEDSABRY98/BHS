// Keeps only simple formatting tags in a note's HTML (so stored notes can never carry scripts). Runs on the server before saving.

const TAGS = new Set(['p', 'div', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'a', 'code', 'pre', 'hr', 'span']);
const VOID = new Set(['br', 'hr']);

const escapeText = (s: string) => s.replace(/</g, '&lt;').replace(/>/g, '&gt;');

function attrsOf(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z][a-zA-Z0-9:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? '';
  return out;
}

/** The browser un-bolds part of a bold text with <span style="font-weight: normal">: keep that (and italic / underline / strike), nothing else. */
const STYLE_TAGS = new Set(['span', 'b', 'strong', 'i', 'em', 'u', 's', 'strike']);
function safeStyle(raw: string): string {
  const keep: string[] = [];
  for (const part of String(raw || '').split(';')) {
    const [k, ...rest] = part.split(':');
    const prop = (k || '').trim().toLowerCase();
    const val = rest.join(':').trim().toLowerCase();
    if (prop === 'font-weight' && /^(normal|bold|bolder|lighter|[1-9]00)$/.test(val)) keep.push(`font-weight: ${val}`);
    else if (prop === 'font-style' && /^(normal|italic)$/.test(val)) keep.push(`font-style: ${val}`);
    else if ((prop === 'text-decoration' || prop === 'text-decoration-line') && /^(none|underline|line-through)$/.test(val)) keep.push(`${prop}: ${val}`);
  }
  return keep.join('; ');
}

export function sanitizeNoteHtml(html: string): string {
  const input = String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|svg|math)\b[\s\S]*?<\/\1\s*>/gi, '');
  const tag = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = tag.exec(input))) {
    out += escapeText(input.slice(last, m.index));
    last = m.index + m[0].length;
    const name = m[2].toLowerCase();
    if (!TAGS.has(name)) continue;
    if (m[1]) {
      if (!VOID.has(name)) out += `</${name}>`;
      continue;
    }
    const a = attrsOf(m[3]);
    let attrs = '';
    if (a.dir === 'rtl' || a.dir === 'ltr' || a.dir === 'auto') attrs += ` dir="${a.dir}"`;
    if (STYLE_TAGS.has(name) && a.style) {
      const st = safeStyle(a.style);
      if (st) attrs += ` style="${st}"`;
    }
    if (name === 'li' && a['data-todo'] === '1') attrs += ` data-todo="1" data-done="${a['data-done'] === '1' ? '1' : '0'}"`;
    if (name === 'a') {
      const href = (a.href || '').trim();
      if (/^(https?:\/\/|mailto:)/i.test(href)) attrs += ` href="${href.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer"`;
    }
    out += `<${name}${attrs}>`;
  }
  out += escapeText(input.slice(last));
  return out;
}

/** Plain text of a note (for the search and the list preview). */
export function noteHtmlToText(html: string): string {
  return String(html ?? '')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-3]|\/blockquote|hr)\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}
