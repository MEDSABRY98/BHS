'use client';

// Left pane of Notes: quick filters, the buildings > apartments > rooms tree, and tags.

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Building2, Check, ChevronDown, ChevronRight, DoorOpen, Home, NotebookPen, Pencil, Pin, Plus, Star, StickyNote, Tag, Trash2, X } from 'lucide-react';
import { CHILD_KIND, KIND_LABEL, type FolderKind, type NoteFolder, type NoteMeta, type NotesFilter } from '../Utils/NotesTypes';

interface Props {
  folders: NoteFolder[];
  notes: NoteMeta[];
  filter: NotesFilter;
  onFilter: (f: NotesFilter) => void;
  onCreate: (kind: FolderKind, parentId: string | null, name: string) => Promise<boolean>;
  onRename: (id: string, name: string) => Promise<boolean>;
  onDelete: (folder: NoteFolder) => void;
  onNewNote: () => void;
}

const KIND_ICON = { building: Building2, apartment: Home, room: DoorOpen } as const;

function InlineInput({ initial = '', placeholder, onSubmit, onCancel }: { initial?: string; placeholder: string; onSubmit: (v: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(initial);
  const finished = useRef(false);
  const submit = () => {
    if (finished.current) return;
    finished.current = true;
    if (v.trim()) onSubmit(v.trim());
    else onCancel();
  };
  const cancel = () => {
    if (finished.current) return;
    finished.current = true;
    onCancel();
  };
  return (
    <div className="flex-1 min-w-0 flex items-center gap-1">
      <input
        autoFocus
        value={v}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
          if (e.key === 'Escape') cancel();
        }}
        onBlur={submit}
        className="flex-1 min-w-0 px-2 py-1 bg-white border border-[#D4AF37] ring-2 ring-[#D4AF37]/20 rounded-lg text-sm font-semibold text-slate-800 outline-none"
      />
      <button onMouseDown={(e) => e.preventDefault()} onClick={submit} className="p-1 rounded-md text-emerald-600 hover:bg-emerald-50 shrink-0" title="Save" aria-label="Save">
        <Check className="w-4 h-4" />
      </button>
      <button onMouseDown={(e) => e.preventDefault()} onClick={cancel} className="p-1 rounded-md text-slate-400 hover:bg-slate-100 shrink-0" title="Cancel" aria-label="Cancel">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export default function NotesTree({ folders, notes, filter, onFilter, onCreate, onRename, onDelete, onNewNote }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const seen = useRef<Set<string>>(new Set());
  const [adding, setAdding] = useState<{ kind: FolderKind; parentId: string | null } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  // new buildings / apartments start open
  useEffect(() => {
    const fresh = folders.filter((f) => f.kind !== 'room' && !seen.current.has(f.id));
    if (fresh.length === 0) return;
    fresh.forEach((f) => seen.current.add(f.id));
    setExpanded((prev) => new Set([...prev, ...fresh.map((f) => f.id)]));
  }, [folders]);

  const live = useMemo(() => notes.filter((n) => !n.deletedAt), [notes]);
  const trashCount = notes.length - live.length;
  const tags = useMemo(() => {
    const m = new Map<string, number>();
    live.forEach((n) => n.tags.forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [live]);

  const children = (parentId: string | null) => folders.filter((f) => f.parentId === parentId);
  const countOf = useMemo(() => {
    const byRoom = new Map<string, number>();
    live.forEach((n) => byRoom.set(n.roomId, (byRoom.get(n.roomId) || 0) + 1));
    const total = (f: NoteFolder): number => (f.kind === 'room' ? byRoom.get(f.id) || 0 : folders.filter((c) => c.parentId === f.id).reduce((t, c) => t + total(c), 0));
    return total;
  }, [live, folders]);

  const toggle = (id: string) => setExpanded((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const startAdd = (kind: FolderKind, parentId: string | null) => {
    if (parentId) setExpanded((p) => new Set(p).add(parentId));
    setRenaming(null);
    setAdding({ kind, parentId });
  };

  const quick = (type: 'all' | 'pinned' | 'starred' | 'trash', label: string, Icon: typeof StickyNote, count: number) => {
    const active = filter.type === type;
    return (
      <button
        key={type}
        onClick={() => onFilter({ type } as NotesFilter)}
        className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-bold transition-all ${active ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'}`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#D4AF37]' : 'text-slate-400'}`} />
        <span className="flex-1 text-left truncate">{label}</span>
        <span className={`text-xs font-mono ${active ? 'text-slate-300' : 'text-slate-400'}`}>{count}</span>
      </button>
    );
  };

  const renderFolder = (f: NoteFolder, depth: number): React.ReactNode => {
    const Icon = KIND_ICON[f.kind];
    const kids = children(f.id);
    const canExpand = f.kind !== 'room';
    const open = expanded.has(f.id);
    const active = filter.type === f.kind && (filter as { id?: string }).id === f.id;
    const childKind = CHILD_KIND[f.kind];
    return (
      <div key={f.id}>
        <div
          className={`group flex items-center gap-1.5 rounded-xl pr-1.5 transition-all ${active ? 'bg-amber-50 text-[#B8860B]' : 'text-slate-700 hover:bg-slate-100'}`}
          style={{ paddingLeft: 6 + depth * 14 }}
        >
          {canExpand ? (
            <button onClick={() => toggle(f.id)} className="p-1 rounded-md text-slate-400 hover:text-slate-700 shrink-0" aria-label={open ? 'Collapse' : 'Expand'}>
              {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          ) : (
            <span className="w-[22px] shrink-0" />
          )}
          {renaming === f.id ? (
            <div className="flex-1 min-w-0 flex items-center gap-2 py-1">
              <Icon className="w-4 h-4 shrink-0 text-slate-400" />
              <InlineInput
                initial={f.name}
                placeholder="Name"
                onSubmit={async (v) => { setRenaming(null); if (v !== f.name) await onRename(f.id, v); }}
                onCancel={() => setRenaming(null)}
              />
            </div>
          ) : (
            <>
              <button onClick={() => onFilter({ type: f.kind, id: f.id } as NotesFilter)} className="flex-1 min-w-0 flex items-center gap-2 py-2 text-left">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#B8860B]' : f.kind === 'building' ? 'text-slate-500' : 'text-slate-400'}`} />
                <span className={`truncate text-sm ${f.kind === 'building' ? 'font-black' : 'font-bold'}`}>{f.name}</span>
              </button>
              <span className="text-[11px] font-mono text-slate-400 group-hover:hidden [@media(hover:none)]:hidden">{countOf(f) || ''}</span>
              <span className="hidden group-hover:flex [@media(hover:none)]:flex items-center">
                {childKind && (
                  <button onClick={() => startAdd(childKind, f.id)} className="p-1 rounded-md text-slate-400 hover:text-[#B8860B] hover:bg-white" title={`Add ${KIND_LABEL[childKind].toLowerCase()}`}>
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
                <button onClick={() => { setAdding(null); setRenaming(f.id); }} className="p-1 rounded-md text-slate-400 hover:text-[#B8860B] hover:bg-white" title="Rename">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => onDelete(f)} className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-white" title="Delete">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </span>
            </>
          )}
        </div>
        {canExpand && open && (
          <div>
            {kids.map((c) => renderFolder(c, depth + 1))}
            {adding && adding.parentId === f.id && (
              <div className="flex items-center gap-2 py-1 pr-1.5" style={{ paddingLeft: 6 + (depth + 1) * 14 + 22 }}>
                {(() => { const I = KIND_ICON[adding.kind]; return <I className="w-4 h-4 shrink-0 text-slate-400" />; })()}
                <InlineInput placeholder={`${KIND_LABEL[adding.kind]} name`} onSubmit={async (v) => { const k = adding.kind; const p = adding.parentId; setAdding(null); await onCreate(k, p, v); }} onCancel={() => setAdding(null)} />
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="px-4 pt-5 pb-3 shrink-0">
        <button
          onClick={() => (window.location.href = '/')}
          className="flex items-center justify-center gap-3 py-2.5 text-[#B8860B] hover:text-[#D4AF37] transition-all group w-full bg-slate-50 rounded-xl border border-slate-100 hover:bg-slate-100"
        >
          <ArrowLeft className="w-5 h-5 shrink-0 group-hover:-translate-x-1 transition-transform" />
          <span className="text-xs font-black uppercase tracking-[0.2em]">Back Home</span>
        </button>
      </div>

      <div className="px-4 pb-5 shrink-0 flex flex-col items-center justify-center text-center border-b border-slate-100">
        <div className="w-12 h-12 bg-gradient-to-br from-[#D4AF37] to-[#B8860B] rounded-2xl flex items-center justify-center mb-3 shadow-lg shadow-[#D4AF37]/30">
          <NotebookPen className="w-6 h-6 text-white" />
        </div>
        <h2 className="text-lg font-bold tracking-tight text-slate-900 leading-tight">Notes</h2>
      </div>

      <div className="px-4 pt-4 shrink-0">
        <button onClick={onNewNote} className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-white rounded-xl text-sm font-bold shadow-md shadow-[#D4AF37]/25 hover:brightness-105 transition-all">
          <Plus className="w-4 h-4" /> New Note
        </button>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar px-3 py-4 space-y-5">
        <div className="space-y-1">
          {quick('all', 'All Notes', StickyNote, live.length)}
          {quick('pinned', 'Pinned', Pin, live.filter((n) => n.pinned).length)}
          {quick('starred', 'Favorites', Star, live.filter((n) => n.starred).length)}
          {quick('trash', 'Trash', Trash2, trashCount)}
        </div>

        <div>
          <div className="flex items-center justify-between px-3 pb-1.5">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Buildings</span>
            <button onClick={() => startAdd('building', null)} className="p-1 rounded-md text-slate-400 hover:text-[#B8860B] hover:bg-slate-100" title="Add building">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {children(null).map((b) => renderFolder(b, 0))}
            {adding && adding.parentId === null && (
              <div className="flex items-center gap-2 py-1 pl-7 pr-1.5">
                <Building2 className="w-4 h-4 shrink-0 text-slate-400" />
                <InlineInput placeholder="Building name" onSubmit={async (v) => { setAdding(null); await onCreate('building', null, v); }} onCancel={() => setAdding(null)} />
              </div>
            )}
          </div>
        </div>

        {tags.length > 0 && (
          <div>
            <div className="px-3 pb-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Tags</div>
            <div className="flex flex-wrap gap-1.5 px-2">
              {tags.map(([t, c]) => {
                const active = filter.type === 'tag' && filter.tag === t;
                return (
                  <button key={t} onClick={() => onFilter({ type: 'tag', tag: t })} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                    <Tag className="w-3 h-3" /> {t} <span className="font-mono opacity-60">{c}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
