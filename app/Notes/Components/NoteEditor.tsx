'use client';

// Right pane of Notes: title, tags and a rich-text body that saves by itself.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Bold, CheckSquare, Code, Heading1, Heading2, Italic, Link2, List, ListOrdered, Loader2, Minus, Pin, Quote, Redo2, RemoveFormatting, RotateCcw, Star, Strikethrough, Trash2, Underline, Undo2, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { getNoteContent, saveNote } from '../Service/NotesService';
import Dropdown from './NotesDropdown';
import type { NoteMeta } from '../Utils/NotesTypes';

const NOTE_CSS = `
.note-body{outline:none;min-height:55vh;font-size:1.35rem;font-weight:400;line-height:1.7;color:#1e293b;word-break:break-word}
.note-body h1{font-size:1.75rem;font-weight:900;margin:1.1em 0 .4em;line-height:1.3}
.note-body h2{font-size:1.35rem;font-weight:800;margin:1em 0 .35em;line-height:1.35}
.note-body h3{font-size:1.1rem;font-weight:800;margin:.9em 0 .3em}
.note-body ul,.note-body ol{margin:.4em 0;padding-inline-start:1.6em}
.note-body ul{list-style:disc}.note-body ol{list-style:decimal}
.note-body li{margin:.15em 0}
.note-body blockquote{margin:.6em 0;padding:.2em 1em;border-inline-start:4px solid #D4AF37;background:#fffbeb;color:#475569;border-radius:0 .5rem .5rem 0}
.note-body pre,.note-body code{font-family:ui-monospace,Menlo,Consolas,monospace;background:#f1f5f9;border-radius:.4rem}
.note-body code{padding:.1em .35em;font-size:.9em}
.note-body pre{padding:.7em 1em;overflow-x:auto}
.note-body a{color:#B8860B;text-decoration:underline;cursor:pointer}
.note-body hr{border:0;border-top:2px solid #e2e8f0;margin:1.2em 0}
.note-body li[data-todo]{list-style:none;position:relative;padding-inline-start:1.7em;margin-inline-start:-1.6em}
.note-body li[data-todo]::before{content:'';position:absolute;inset-inline-start:0;top:.42em;width:1.05em;height:1.05em;border:2px solid #94a3b8;border-radius:.3em;background:#fff;cursor:pointer}
.note-body li[data-todo][data-done='1']::before{background:#0f172a;border-color:#0f172a;content:'\\2713';color:#D4AF37;font-size:.8em;line-height:1.05em;text-align:center;font-weight:900}
.note-body li[data-todo][data-done='1']{color:#94a3b8;text-decoration:line-through}
.note-body:empty::before{content:attr(data-placeholder);color:#94a3b8}
`;

interface Props {
  note: NoteMeta;
  roomLabels: string[];
  currentPath: string;
  onMovePath: (label: string) => void;
  onSaved: (n: NoteMeta) => void;
  onFlags: (id: string, flags: { pinned?: boolean; starred?: boolean }) => void;
  onTrash: (id: string) => void;
  onRestore: (id: string) => void;
  onForever: (id: string) => void;
  onBack: () => void;
}

type Status = 'saved' | 'dirty' | 'saving' | 'error';
const closestLi = (node: Node | null, root: HTMLElement | null) => {
  const el = node instanceof Element ? node : node?.parentElement;
  const li = el?.closest('li') ?? null;
  return li && root?.contains(li) ? li : null;
};

function ToolBtn({ title, onClick, active, children }: { title: string; onClick: () => void; active?: boolean; children?: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`h-8 w-8 shrink-0 flex items-center justify-center rounded-lg transition-all ${active ? 'bg-slate-900 text-[#D4AF37]' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'}`}
    >
      {children}
    </button>
  );
}

export default function NoteEditor({ note, roomLabels, currentPath, onMovePath, onSaved, onFlags, onTrash, onRestore, onForever, onBack }: Props) {
  const readOnly = !!note.deletedAt;
  const [title, setTitle] = useState(note.title);
  const [tags, setTags] = useState<string[]>(note.tags);
  const [tagInput, setTagInput] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const linkRange = useRef<Range | null>(null);
  const [status, setStatus] = useState<Status>('saved');
  const [active, setActive] = useState<Record<string, boolean>>({});

  const editorRef = useRef<HTMLDivElement>(null);
  const htmlRef = useRef('');
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ title: note.title, tags: note.tags });
  const noteId = note.id;
  const savedCb = useRef(onSaved);
  savedCb.current = onSaved;
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;

  const flush = useCallback(async () => {
    if (!dirty.current || readOnlyRef.current) return;
    dirty.current = false;
    setStatus('saving');
    const res = await saveNote({ id: noteId, title: latest.current.title, content: htmlRef.current, tags: latest.current.tags });
    if (res.success) {
      savedCb.current(res.note);
      setStatus(dirty.current ? 'dirty' : 'saved');
    } else {
      dirty.current = true;
      setStatus('error');
      toast.error(res.error);
    }
  }, [noteId]);

  const touch = useCallback(() => {
    if (readOnlyRef.current) return;
    dirty.current = true;
    setStatus('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
  }, [flush]);

  // load the body once; save whatever is pending when the note is left
  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await getNoteContent(noteId);
      if (!alive) return;
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      htmlRef.current = res.content;
      if (editorRef.current) editorRef.current.innerHTML = res.content;
      setLoaded(true);
    })();
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
      void flush();
    };
  }, [noteId, flush]);

  // which toolbar buttons are on at the cursor
  useEffect(() => {
    const onSel = () => {
      const ed = editorRef.current;
      const sel = window.getSelection();
      if (!ed || !sel || !sel.anchorNode || !ed.contains(sel.anchorNode)) return;
      const q = (c: string) => { try { return document.queryCommandState(c); } catch { return false; } };
      setActive({ bold: q('bold'), italic: q('italic'), underline: q('underline'), strike: q('strikeThrough'), ul: q('insertUnorderedList'), ol: q('insertOrderedList') });
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, []);

  const sync = () => {
    const ed = editorRef.current;
    if (!ed) return;
    // each block gets its own direction, so Arabic and English lines in one note both read correctly
    ed.querySelectorAll(':scope > *, li').forEach((el) => { if (!el.hasAttribute('dir')) el.setAttribute('dir', 'auto'); });
    htmlRef.current = ed.innerHTML;
    touch();
  };

  const exec = (cmd: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
    sync();
  };

  const toggleChecklist = () => {
    const ed = editorRef.current;
    if (!ed) return;
    ed.focus();
    let li = closestLi(window.getSelection()?.anchorNode ?? null, ed);
    if (!li) {
      document.execCommand('insertUnorderedList');
      li = closestLi(window.getSelection()?.anchorNode ?? null, ed);
    }
    if (li) {
      if (li.hasAttribute('data-todo')) {
        li.removeAttribute('data-todo');
        li.removeAttribute('data-done');
      } else {
        li.setAttribute('data-todo', '1');
        li.setAttribute('data-done', '0');
      }
    }
    sync();
  };

  const addLink = () => {
    const sel = window.getSelection();
    const ed = editorRef.current;
    linkRange.current = sel && sel.rangeCount && ed?.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
    setLinkUrl('https://');
    setLinkOpen(true);
  };

  const applyLink = () => {
    let url = linkUrl.trim();
    if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
    if (!/^(https?:\/\/|mailto:)/i.test(url) || url === 'https://') {
      toast.error('Enter a valid link, e.g. https://example.com');
      return;
    }
    setLinkOpen(false);
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (sel && linkRange.current) {
      sel.removeAllRanges();
      sel.addRange(linkRange.current);
    }
    exec('createLink', url);
  };

  const onEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const li = target.closest('li[data-todo]') as HTMLElement | null;
    if (li && !readOnly && editorRef.current?.contains(li)) {
      const r = li.getBoundingClientRect();
      const rtl = getComputedStyle(li).direction === 'rtl';
      const hit = rtl ? e.clientX > r.right - 28 : e.clientX < r.left + 28;
      if (hit) {
        li.setAttribute('data-done', li.getAttribute('data-done') === '1' ? '0' : '1');
        sync();
      }
      return;
    }
    const a = target.closest('a') as HTMLAnchorElement | null;
    if (a && (e.ctrlKey || e.metaKey || readOnly)) window.open(a.href, '_blank', 'noopener,noreferrer');
  };

  const addTag = (raw: string) => {
    const t = raw.trim().toLowerCase().slice(0, 30);
    if (!t || tags.includes(t) || tags.length >= 20) return;
    const next = [...tags, t];
    setTags(next);
    latest.current.tags = next;
    touch();
  };
  const removeTag = (t: string) => {
    const next = tags.filter((x) => x !== t);
    setTags(next);
    latest.current.tags = next;
    touch();
  };

  const statusText = readOnly ? '' : status === 'saving' ? 'Saving…' : status === 'dirty' ? 'Unsaved' : status === 'error' ? 'Not saved' : 'Saved';

  return (
    <div className="flex flex-col h-full bg-white">
      <style>{NOTE_CSS}</style>
      {linkOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && setLinkOpen(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-6 pt-7 pb-5 flex flex-col items-center text-center">
              <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center mb-4">
                <Link2 className="w-6 h-6 text-[#B8860B]" />
              </div>
              <h3 className="text-lg font-black text-slate-900 tracking-tight">Add link</h3>
              <input
                autoFocus
                dir="ltr"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applyLink();
                  if (e.key === 'Escape') setLinkOpen(false);
                }}
                placeholder="https://example.com"
                className="mt-4 w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-800 outline-none focus:border-[#D4AF37] focus:bg-white focus:ring-2 focus:ring-[#D4AF37]/20"
              />
            </div>
            <div className="flex gap-2 px-6 pb-6">
              <button onClick={() => setLinkOpen(false)} className="flex-1 h-11 rounded-xl text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-all">
                Cancel
              </button>
              <button onClick={applyLink} className="flex-1 h-11 rounded-xl text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 transition-all">
                Add
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 px-4 sm:px-6 py-3 border-b border-slate-100 shrink-0">
        <button onClick={onBack} className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-xl" aria-label="Back to the list">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <Dropdown value={currentPath} onChange={onMovePath} options={roomLabels} placeholder="Move to…" searchable className="max-w-[420px]" />
        </div>
        <span className={`hidden sm:flex items-center gap-1.5 text-xs font-bold w-20 justify-end ${status === 'error' ? 'text-rose-500' : 'text-slate-400'}`}>
          {status === 'saving' && <Loader2 className="w-3 h-3 animate-spin" />}
          {statusText}
        </span>
        {!readOnly && (
          <>
            <button onClick={() => onFlags(note.id, { pinned: !note.pinned })} className={`h-9 w-9 flex items-center justify-center rounded-xl transition-all ${note.pinned ? 'bg-amber-50 text-[#B8860B]' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'}`} title={note.pinned ? 'Unpin' : 'Pin'} aria-label="Pin">
              <Pin className={`w-4 h-4 ${note.pinned ? 'fill-[#D4AF37]' : ''}`} />
            </button>
            <button onClick={() => onFlags(note.id, { starred: !note.starred })} className={`h-9 w-9 flex items-center justify-center rounded-xl transition-all ${note.starred ? 'bg-amber-50 text-[#B8860B]' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'}`} title={note.starred ? 'Remove from favorites' : 'Add to favorites'} aria-label="Favorite">
              <Star className={`w-4 h-4 ${note.starred ? 'fill-[#D4AF37]' : ''}`} />
            </button>
            <button onClick={() => onTrash(note.id)} className="h-9 w-9 flex items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-500 transition-all" title="Move to trash" aria-label="Move to trash">
              <Trash2 className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {readOnly && (
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-2.5 bg-rose-50 border-b border-rose-100 shrink-0">
          <span className="text-sm font-bold text-rose-600">This note is in the trash.</span>
          <div className="flex items-center gap-2">
            <button onClick={() => onRestore(note.id)} className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50">
              <RotateCcw className="w-3.5 h-3.5" /> Restore
            </button>
            <button onClick={() => onForever(note.id)} className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl bg-rose-500 text-white text-xs font-bold hover:bg-rose-600">
              <Trash2 className="w-3.5 h-3.5" /> Delete forever
            </button>
          </div>
        </div>
      )}

      {!readOnly && (
        <div className="flex items-center gap-0.5 px-4 sm:px-6 py-2 border-b border-slate-100 overflow-x-auto no-scrollbar shrink-0">
          <ToolBtn title="Undo" onClick={() => exec('undo')}><Undo2 className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Redo" onClick={() => exec('redo')}><Redo2 className="w-4 h-4" /></ToolBtn>
          <span className="w-px h-5 bg-slate-200 mx-1.5" />
          <ToolBtn title="Heading 1" onClick={() => exec('formatBlock', 'H1')}><Heading1 className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Heading 2" onClick={() => exec('formatBlock', 'H2')}><Heading2 className="w-4 h-4" /></ToolBtn>
          <span className="w-px h-5 bg-slate-200 mx-1.5" />
          <ToolBtn title="Bold" active={active.bold} onClick={() => exec('bold')}><Bold className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Italic" active={active.italic} onClick={() => exec('italic')}><Italic className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Underline" active={active.underline} onClick={() => exec('underline')}><Underline className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Strikethrough" active={active.strike} onClick={() => exec('strikeThrough')}><Strikethrough className="w-4 h-4" /></ToolBtn>
          <span className="w-px h-5 bg-slate-200 mx-1.5" />
          <ToolBtn title="Bulleted list" active={active.ul} onClick={() => exec('insertUnorderedList')}><List className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Numbered list" active={active.ol} onClick={() => exec('insertOrderedList')}><ListOrdered className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Checklist" onClick={toggleChecklist}><CheckSquare className="w-4 h-4" /></ToolBtn>
          <span className="w-px h-5 bg-slate-200 mx-1.5" />
          <ToolBtn title="Quote" onClick={() => exec('formatBlock', 'BLOCKQUOTE')}><Quote className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Code block" onClick={() => exec('formatBlock', 'PRE')}><Code className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Link" onClick={addLink}><Link2 className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Divider" onClick={() => exec('insertHorizontalRule')}><Minus className="w-4 h-4" /></ToolBtn>
          <ToolBtn title="Clear formatting" onClick={() => { exec('removeFormat'); exec('formatBlock', 'DIV'); }}><RemoveFormatting className="w-4 h-4" /></ToolBtn>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-10 py-6">
          <input
            dir="auto"
            value={title}
            disabled={readOnly}
            placeholder="Title"
            onChange={(e) => {
              setTitle(e.target.value);
              latest.current.title = e.target.value;
              touch();
            }}
            className="w-full bg-transparent text-3xl font-black text-slate-900 placeholder:text-slate-300 outline-none disabled:opacity-70"
          />

          <div className="mt-3 flex items-center flex-wrap gap-1.5">
            {tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-lg bg-slate-100 text-xs font-bold text-slate-600">
                {t}
                {!readOnly && (
                  <button onClick={() => removeTag(t)} className="p-0.5 rounded text-slate-400 hover:text-rose-500" aria-label={`Remove ${t}`}>
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
            {!readOnly && (
              <input
                value={tagInput}
                placeholder="Add tag…"
                onChange={(e) => setTagInput(e.target.value.replace(/,/g, ''))}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ',') && tagInput.trim()) {
                    e.preventDefault();
                    addTag(tagInput);
                    setTagInput('');
                  } else if (e.key === 'Backspace' && !tagInput && tags.length) removeTag(tags[tags.length - 1]);
                }}
                onBlur={() => { if (tagInput.trim()) { addTag(tagInput); setTagInput(''); } }}
                className="w-28 px-2 py-1 bg-transparent text-xs font-bold text-slate-600 placeholder:text-slate-300 outline-none"
              />
            )}
          </div>

          <div className="mt-4 border-t border-slate-100 pt-5">
            {!loaded && (
              <div className="space-y-3 animate-pulse" aria-hidden>
                <div className="h-3 w-11/12 rounded bg-slate-100" />
                <div className="h-3 w-9/12 rounded bg-slate-100" />
                <div className="h-3 w-10/12 rounded bg-slate-100" />
              </div>
            )}
            <div
              ref={editorRef}
              dir="auto"
              className={`note-body ${loaded ? '' : 'hidden'}`}
              contentEditable={loaded && !readOnly}
              suppressContentEditableWarning
              data-placeholder="Start writing…"
              spellCheck
              onInput={sync}
              onClick={onEditorClick}
              onPaste={(e) => {
                e.preventDefault();
                document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
