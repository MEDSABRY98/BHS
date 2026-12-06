'use client';

// Middle pane of Notes: search + the notes of the chosen filter.

import { Loader2, Menu, Pin, Search, Star, Trash2, X } from 'lucide-react';
import NoData from '@/app/Components/DataState/NoDataTab';
import { fmtNoteDate, type NoteMeta } from '../Utils/NotesTypes';

interface Props {
  title: string;
  notes: NoteMeta[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  query: string;
  onQuery: (q: string) => void;
  searching: boolean;
  isTrash: boolean;
  onEmptyTrash: () => void;
  pathOf: (roomId: string) => string;
  showPath: boolean;
  onOpenTree: () => void;
}

export default function NotesList({ title, notes, selectedId, onSelect, query, onQuery, searching, isTrash, onEmptyTrash, pathOf, showPath, onOpenTree }: Props) {
  return (
    <div className="flex flex-col h-full bg-white">
      <div className="px-4 pt-5 pb-3 border-b border-slate-100 shrink-0 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button onClick={onOpenTree} className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-xl" aria-label="Open folders">
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-lg font-black text-slate-900 tracking-tight truncate">{query.trim() ? 'Search results' : title}</h2>
              <p className="text-[11px] font-bold text-slate-400">{notes.length} {notes.length === 1 ? 'note' : 'notes'}</p>
            </div>
          </div>
          {isTrash && notes.length > 0 && (
            <button onClick={onEmptyTrash} className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-rose-100 bg-rose-50 text-rose-500 text-xs font-bold hover:bg-rose-100 transition-all">
              <Trash2 className="w-3.5 h-3.5" /> Empty
            </button>
          )}
        </div>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Search all notes…"
            className="w-full pl-9 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
          />
          {searching ? (
            <Loader2 className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 animate-spin" />
          ) : query ? (
            <button onClick={() => onQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700" aria-label="Clear search">
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {notes.length === 0 ? (
          <NoData title={query.trim() ? 'No results' : isTrash ? 'Trash is empty' : 'No notes here'} message={query.trim() ? 'Try other words.' : isTrash ? '' : 'Press New Note to write the first one.'} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {notes.map((n) => {
              const active = n.id === selectedId;
              return (
                <li key={n.id}>
                  <button onClick={() => onSelect(n.id)} className={`w-full text-left px-4 py-3.5 transition-all border-l-4 ${active ? 'bg-amber-50/70 border-[#D4AF37]' : 'border-transparent hover:bg-slate-50'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <h3 dir="auto" className="text-sm font-black text-slate-900 truncate">{n.title || 'Untitled'}</h3>
                      <span className="shrink-0 flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                        {n.pinned && <Pin className="w-3 h-3 text-[#B8860B]" />}
                        {n.starred && <Star className="w-3 h-3 text-[#B8860B] fill-[#D4AF37]" />}
                        {fmtNoteDate(n.updatedAt)}
                      </span>
                    </div>
                    <p dir="auto" className="mt-1 text-xs text-slate-500 line-clamp-2 min-h-[1rem]">{n.snippet || 'No content'}</p>
                    {(showPath || n.tags.length > 0) && (
                      <div className="mt-2 flex items-center flex-wrap gap-1.5">
                        {showPath && <span className="text-[10px] font-bold text-slate-400 truncate max-w-full">{pathOf(n.roomId)}</span>}
                        {n.tags.slice(0, 3).map((t) => (
                          <span key={t} className="px-1.5 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold text-slate-500">{t}</span>
                        ))}
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
