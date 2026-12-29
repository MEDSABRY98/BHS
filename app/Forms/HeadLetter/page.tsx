'use client';

// Head Letter: write the letter like in Word, then print it on a plain white A4 page
// that fits the company letterhead paper (top / bottom space left empty on every page),
// or with the letterhead itself drawn on the page (the "company paper" button).
// Save puts the letter in the archive (DATA = { HTML, DIR, SIGNATURES, ALIGN }); the draft and
// the margins also stay in this browser.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { pickSignatures } from '@/app/Components/Signatures/SignaturePicker';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  Eraser,
  FileSignature,
  Image as ImageIcon,
  Italic,
  Languages,
  List,
  ListOrdered,
  Minus,
  Redo2,
  Ruler,
  Trash2,
  Type,
  Underline,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import { uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext } from '../Shared/FormsArchiveTypes';
import {
  DEFAULT_MARGINS,
  FIXED_TOP_MM,
  LETTERHEAD_BOTTOM_MM,
  LETTERHEAD_IMAGE,
  LETTER_CONTENT_CSS,
  printLetter,
  type LetterMargins,
  type LetterSignature,
  type LetterPrintOptions,
  type SignatureAlign,
} from '@/app/Components/Letterhead/LetterPrint';

const LETTERHEAD_FORM_ID = 'letterhead';

const DRAFT_KEY = 'companyLetterDraft';
const MARGINS_KEY = 'companyLetterMargins';
const PAPER_KEY = 'companyLetterWithPaper';
const PAGE_H = 297; // mm (A4)
const FONT_SIZES = [9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32];
const FONTS = ['Arial', 'Tahoma', 'Times New Roman', 'Calibri', 'Segoe UI'];

type Draft = { html: string; dir: 'rtl' | 'ltr' };
/** what is saved in the archive */
type LetterData = { HTML: string; DIR: 'rtl' | 'ltr'; SIGNATURES: LetterSignature[]; ALIGN: SignatureAlign };

const readJson = <T,>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const writeJson = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage not available
  }
};
const clampMm = (v: number, max: number) => (Number.isFinite(v) ? Math.min(Math.max(Math.round(v), 0), max) : 0);
/** asks who signs (like every other form), then prints; cancelled = no print */
const printWithSignatures = async (opts: Omit<LetterPrintOptions, 'signatures' | 'signatureAlign'>) => {
  const signers = await pickSignatures('letterhead', { title: 'Head Letter' });
  if (!signers) return;
  printLetter({ ...opts, letterhead: readJson<boolean>(PAPER_KEY) === true, signatures: signers.map((x, i) => ({ id: String(i), name: x.name, title: x.title })), signatureAlign: 'center' });
};

/** first words of the letter, for the archive list ('' when empty) */
const letterTitle = (html: string) => {
  if (typeof document === 'undefined') return '';
  const div = document.createElement('div');
  div.innerHTML = html;
  const text = (div.innerText || div.textContent || '').replace(/\s+/g, ' ').trim();
  return text.length > 90 ? `${text.slice(0, 90)}…` : text;
};

export default function CompanyLetterPage() {
  return (
    <FormShell<LetterData>
      formId={LETTERHEAD_FORM_ID}
      title="Head Letter"
      icon={FileSignature}
      renderNew={(ctx) => <LetterEditor ctx={ctx} />}
      saveLabel="Save & Print"
      downloadLabel="Print / Save PDF"
      onDownload={async (r) => {
        const m = readJson<LetterMargins>(MARGINS_KEY); // this browser's paper margins
        await printWithSignatures({
          html: r.DATA.HTML || '',
          dir: r.DATA.DIR === 'ltr' ? 'ltr' : 'rtl',
          margins: m ? { ...DEFAULT_MARGINS, ...m, top: FIXED_TOP_MM } : DEFAULT_MARGINS,
          title: r.REF_NO || 'Head Letter',
        });
      }}
    />
  );
}

function LetterEditor({ ctx }: { ctx: FormEditorContext<LetterData> }) {
  const saved = ctx.editing?.DATA; // a saved letter opened for edit (the browser draft is left as it is)
  const editorRef = useRef<HTMLDivElement>(null);
  const [dir, setDir] = useState<'rtl' | 'ltr'>('rtl');
  const [margins, setMargins] = useState<LetterMargins>(DEFAULT_MARGINS);
  const [showMargins, setShowMargins] = useState(false);
  const [withPaper, setWithPaper] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [ready, setReady] = useState(false);
  const [font, setFont] = useState('');
  const [size, setSize] = useState('');
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // restore the draft + margins of this browser
  useEffect(() => {
    const m = readJson<LetterMargins>(MARGINS_KEY);
    if (m) setMargins({ ...DEFAULT_MARGINS, ...m, top: FIXED_TOP_MM });
    setWithPaper(readJson<boolean>(PAPER_KEY) === true);
    if (ctx.startEmpty) writeJson(DRAFT_KEY, null); // just saved: start a new letter
    const d: Draft | null = saved
      ? { html: saved.HTML || '', dir: saved.DIR }
      : ctx.startEmpty
        ? null
        : readJson<Draft>(DRAFT_KEY);
    if (d) {
      if (editorRef.current) editorRef.current.innerHTML = d.html || '';
      setDir(d.dir === 'ltr' ? 'ltr' : 'rtl');
    }
    try {
      document.execCommand('styleWithCSS', false, 'true');
    } catch {
      // older browsers
    }
    setReady(true);
  }, []);

  const saveDraft = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (saved) return; // editing a saved letter: keep the browser draft
    saveTimer.current = setTimeout(() => {
      writeJson(DRAFT_KEY, { html: editorRef.current?.innerHTML ?? '', dir } satisfies Draft);
    }, 400);
  }, [dir, saved]);

  useEffect(() => {
    if (ready) saveDraft();
  }, [ready, saveDraft]);

  useEffect(() => {
    if (ready) writeJson(MARGINS_KEY, margins);
  }, [ready, margins]);

  const exec = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    saveDraft();
  };

  // execCommand only knows sizes 1-7: mark with 7, then turn it into a real pt size
  const setFontSize = (pt: number) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand('fontSize', false, '7');
    el.querySelectorAll('font[size="7"]').forEach((f) => {
      const span = document.createElement('span');
      span.style.fontSize = `${pt}pt`;
      span.innerHTML = (f as HTMLElement).innerHTML;
      f.replaceWith(span);
    });
    el.querySelectorAll<HTMLElement>('[style*="xxx-large"]').forEach((s) => (s.style.fontSize = `${pt}pt`));
    document.execCommand('styleWithCSS', false, 'true');
    saveDraft();
  };

  const clearAll = () => {
    if (editorRef.current) editorRef.current.innerHTML = '';
    setConfirmClear(false);
    saveDraft();
  };

  // Save (shell header button)
  useEffect(() => {
    ctx.registerSave(() => {
      const html = editorRef.current?.innerHTML ?? '';
      const title = letterTitle(html);
      if (!title) {
        toast.error('Write the letter first');
        return null;
      }
      return {
        TITLE: title,
        DOC_DATE: ctx.editing?.DOC_DATE || uaeToday(),
        AMOUNT: null,
        DATA: { HTML: html, DIR: dir, SIGNATURES: [], ALIGN: 'center' },
        afterSave: (saved) =>
          printWithSignatures({ html, dir, margins, title: saved.REF_NO || 'Head Letter' }),
      };
    });
  });

  const bottomMm = withPaper ? Math.max(margins.bottom, LETTERHEAD_BOTTOM_MM) : margins.bottom;
  const contentH = Math.max(PAGE_H - margins.top - bottomMm, 20);
  const togglePaper = () => {
    writeJson(PAPER_KEY, !withPaper);
    setWithPaper(!withPaper);
  };
  const tool = 'w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors';
  const keep = (e: React.MouseEvent) => e.preventDefault(); // keep the text selection

  const iconBtn = 'w-10 h-10 rounded-xl flex items-center justify-center transition-colors';

  return (
    <div className="space-y-5">
      {ctx.actionsEl && createPortal(<>
        <button
          type="button"
          onClick={() => setDir((d) => (d === 'rtl' ? 'ltr' : 'rtl'))}
          className={`${iconBtn} border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900`}
          title={dir === 'rtl' ? 'Arabic (RTL) - switch to English' : 'English (LTR) - switch to Arabic'}
        >
          <Languages className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => setShowMargins((v) => !v)}
          className={`${iconBtn} ${showMargins ? 'bg-[#0f0f0f] text-[#D4AF37]' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}
          title="Paper margins"
        >
          <Ruler className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={togglePaper}
          className={`${iconBtn} ${withPaper ? 'bg-[#0f0f0f] text-[#D4AF37]' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}
          title={withPaper ? 'Printing WITH the company letterhead - click for pre-printed paper' : 'Printing on pre-printed paper - click to print the company letterhead too'}
          aria-pressed={withPaper}
        >
          <ImageIcon className="w-5 h-5" />
        </button>
      </>, ctx.actionsEl)}
      <style>{`${LETTER_CONTENT_CSS}
.lh-editor:empty:before { content: attr(data-placeholder); color: #94a3b8; pointer-events: none; }
.lh-editor:focus { outline: none; }`}</style>

      {/* toolbar */}
      <div className="sticky top-2 z-20 bg-white rounded-2xl border border-slate-200/60 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.08)] p-2 flex flex-wrap items-center gap-1">
        <Dropdown
          title="Font"
          icon={Type}
          width="w-44"
          value={font}
          placeholder="Font"
          options={FONTS.map((f) => ({ value: f, label: f, style: { fontFamily: f } }))}
          onChange={(f) => {
            setFont(f);
            exec('fontName', f);
          }}
        />
        <Dropdown
          title="Font size"
          width="w-24"
          value={size}
          placeholder="Size"
          options={FONT_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
          onChange={(v) => {
            setSize(v);
            setFontSize(Number(v));
          }}
        />
        <span className="w-px h-6 bg-slate-200 mx-1" />
        <button type="button" onMouseDown={keep} onClick={() => exec('bold')} className={tool} title="Bold"><Bold className="w-4 h-4" /></button>
        <button type="button" onMouseDown={keep} onClick={() => exec('italic')} className={tool} title="Italic"><Italic className="w-4 h-4" /></button>
        <button type="button" onMouseDown={keep} onClick={() => exec('underline')} className={tool} title="Underline"><Underline className="w-4 h-4" /></button>
        <label className={`${tool} relative cursor-pointer`} title="Text color">
          <span className="text-sm font-black underline decoration-2 decoration-[#D4AF37]">A</span>
          <input type="color" className="absolute inset-0 opacity-0 cursor-pointer" onChange={(e) => exec('foreColor', e.target.value)} />
        </label>
        <span className="w-px h-6 bg-slate-200 mx-1" />
        <button type="button" onMouseDown={keep} onClick={() => exec('justifyRight')} className={tool} title="Align right"><AlignRight className="w-4 h-4" /></button>
        <button type="button" onMouseDown={keep} onClick={() => exec('justifyCenter')} className={tool} title="Center"><AlignCenter className="w-4 h-4" /></button>
        <button type="button" onMouseDown={keep} onClick={() => exec('justifyLeft')} className={tool} title="Align left"><AlignLeft className="w-4 h-4" /></button>
        <button type="button" onMouseDown={keep} onClick={() => exec('justifyFull')} className={tool} title="Justify"><AlignJustify className="w-4 h-4" /></button>
        <span className="w-px h-6 bg-slate-200 mx-1" />
        <button type="button" onMouseDown={keep} onClick={() => exec('insertUnorderedList')} className={tool} title="Bullets"><List className="w-4 h-4" /></button>
        <button type="button" onMouseDown={keep} onClick={() => exec('insertOrderedList')} className={tool} title="Numbering"><ListOrdered className="w-4 h-4" /></button>
        <button type="button" onMouseDown={keep} onClick={() => exec('insertHorizontalRule')} className={tool} title="Line"><Minus className="w-4 h-4" /></button>
        <button type="button" onMouseDown={keep} onClick={() => exec('removeFormat')} className={tool} title="Clear formatting"><Eraser className="w-4 h-4" /></button>
        <span className="w-px h-6 bg-slate-200 mx-1" />
        <button type="button" onMouseDown={keep} onClick={() => exec('undo')} className={tool} title="Undo"><Undo2 className="w-4 h-4" /></button>
        <button type="button" onMouseDown={keep} onClick={() => exec('redo')} className={tool} title="Redo"><Redo2 className="w-4 h-4" /></button>
        <span className="w-px h-6 bg-slate-200 mx-1" />
        <div className="flex-1" />
        <button type="button" onClick={() => setConfirmClear(true)} className="h-9 px-3 rounded-lg text-xs font-black uppercase tracking-wider text-red-600 hover:bg-red-50 inline-flex items-center gap-1.5" title="Clear the letter">
          <Trash2 className="w-4 h-4" /> Clear
        </button>
      </div>

      {showMargins && (
        <div className="bg-white rounded-2xl border border-slate-200/60 p-4 flex flex-wrap items-end gap-4">
          {([
            ['top', 'Top (letterhead)', 150],
            ['bottom', 'Bottom (footer)', 150],
            ['right', 'Right', 60],
            ['left', 'Left', 60],
          ] as const).map(([key, label, max]) => (
            <label key={key} className="flex flex-col gap-1">
              <span className="text-[11px] font-black text-slate-400 uppercase tracking-widest">{label} · mm</span>
              <input
                type="number"
                min={0}
                max={max}
                value={key === 'top' ? FIXED_TOP_MM : margins[key]}
                disabled={key === 'top'}
                title={key === 'top' ? 'Fixed for the company letterhead' : undefined}
                onChange={(e) =>
                  key !== 'top' && setMargins((m) => ({ ...m, [key]: clampMm(Number(e.target.value), max) }))
                }
                className="w-32 h-10 px-3 rounded-xl border border-slate-200 text-sm font-bold outline-none focus:border-[#D4AF37] focus:ring-4 focus:ring-[#D4AF37]/15 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed"
              />
            </label>
          ))}
          <button
            type="button"
            onClick={() => setMargins(DEFAULT_MARGINS)}
            className="h-10 px-4 rounded-xl text-xs font-black uppercase tracking-wider bg-slate-100 text-slate-700 hover:bg-slate-200"
          >
            Reset
          </button>
          <p className="text-xs font-semibold text-slate-400 basis-full">
            Measure the printed logo and footer on the company paper once. The empty space is kept on every page, and it is saved in this browser.
          </p>
        </div>
      )}

      {/* the A4 paper */}
      <div className="overflow-x-auto pb-2">
        <div className="mx-auto bg-white shadow-[0_10px_40px_-12px_rgba(15,23,42,0.25)] border border-slate-200" style={{ width: '210mm', minHeight: `${PAGE_H}mm`, ...(withPaper ? { backgroundImage: `url(${LETTERHEAD_IMAGE})`, backgroundSize: '210mm 297mm', backgroundRepeat: 'repeat-y' } : {}) }}>
          <div
            className="flex items-center justify-center text-[11px] font-black uppercase tracking-[0.2em] text-slate-300 border-b border-dashed border-slate-200"
            style={{ height: `${margins.top}mm`, background: withPaper ? undefined : 'repeating-linear-gradient(135deg,#f8fafc 0 8px,#f1f5f9 8px 16px)' }}
          >
            {withPaper ? '' : 'Letterhead space'}
          </div>
          <div
            dir={dir}
            style={{
              padding: `0 ${margins.right}mm 0 ${margins.left}mm`,
              minHeight: `${contentH}mm`,
              backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent calc(${contentH}mm - 1px), #fca5a5 calc(${contentH}mm - 1px), #fca5a5 ${contentH}mm)`,
            }}
          >
            <div
              ref={editorRef}
              className="lh-content lh-editor"
              contentEditable
              suppressContentEditableWarning
              data-placeholder={dir === 'rtl' ? 'اكتب الخطاب هنا...' : 'Write the letter here...'}
              onInput={saveDraft}
              style={{ minHeight: `${contentH}mm` }}
            />
          </div>
          <div
            className="flex items-center justify-center text-[11px] font-black uppercase tracking-[0.2em] text-slate-300 border-t border-dashed border-slate-200"
            style={{ height: `${bottomMm}mm`, background: withPaper ? undefined : 'repeating-linear-gradient(135deg,#f8fafc 0 8px,#f1f5f9 8px 16px)' }}
          >
            {withPaper ? '' : 'Footer space'}
          </div>
        </div>
        <p className="text-center text-[11px] font-semibold text-slate-400 mt-2">
          The red line marks where a new page starts. Every page keeps the same empty top and bottom space.
        </p>
      </div>

      {confirmClear && (
        <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-xl space-y-4">
            <h3 className="text-lg font-black text-slate-900">Clear the letter?</h3>
            <p className="text-sm font-semibold text-slate-500">The text will be removed. The margins are kept.</p>
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => setConfirmClear(false)} className="flex-1 h-11 rounded-xl text-xs font-black uppercase tracking-wider bg-slate-100 text-slate-700 hover:bg-slate-200">Cancel</button>
              <button type="button" onClick={clearAll} className="flex-1 h-11 rounded-xl text-xs font-black uppercase tracking-wider bg-red-600 text-white hover:bg-red-700">Clear</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type DropdownOption = { value: string; label: string; style?: React.CSSProperties };

/** Modern dropdown. Uses mousedown + preventDefault so the text selection in the letter is kept. */
function Dropdown({
  value,
  options,
  onChange,
  placeholder = 'Select',
  title,
  icon: Icon,
  width = 'w-40',
}: {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  title?: string;
  icon?: LucideIcon;
  width?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={`relative ${width}`}>
      <button
        type="button"
        title={title}
        onMouseDown={(e) => {
          e.preventDefault();
          setOpen((v) => !v);
        }}
        className={`w-full h-9 flex items-center gap-2 px-3 rounded-lg border bg-white text-sm font-semibold text-left transition-all duration-200 ${
          open ? 'border-[#D4AF37] ring-4 ring-[#D4AF37]/15 text-slate-900' : 'border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
        }`}
      >
        {Icon && <Icon className={`w-4 h-4 shrink-0 ${open ? 'text-[#D4AF37]' : 'text-slate-400'}`} />}
        <span className={`flex-1 min-w-0 truncate ${selected ? '' : 'text-slate-400'}`} style={selected?.style}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180 text-[#D4AF37]' : ''}`} />
      </button>
      {open && (
        <div className="absolute left-0 mt-2 min-w-full z-50 bg-white rounded-2xl border border-slate-200/80 shadow-[0_12px_40px_-8px_rgba(15,23,42,0.25)] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="max-h-72 overflow-y-auto p-1.5">
            {options.map((o) => {
              const isSel = o.value === value;
              return (
                <button
                  key={o.value}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-sm whitespace-nowrap transition-colors ${
                    isSel ? 'bg-amber-50 text-amber-800 font-bold' : 'text-slate-600 font-semibold hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex-1" style={o.style}>{o.label}</span>
                  {isSel && <Check className="w-4 h-4 text-[#D4AF37] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
