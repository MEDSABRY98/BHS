import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import { Check, Clock, Pencil, Plus, StickyNote, Trash2, X } from 'lucide-react';
import { SharedTabProps } from '../Types';
import { renderNoteWithLinks, autoResizeTextarea } from '../Utils';
import { useModuleRights } from '@/app/Components/Auth/useModuleRights';

const CARD = 'bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden';
const textareaCls =
  'w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 placeholder:text-slate-300 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052] transition-all resize-y min-h-24 max-h-[360px]';

export default function NotesTab(props: SharedTabProps) {
  const rights = useModuleRights('debit');
  const {
    newNoteRef,
    newNote,
    setNewNote,
    handleAddNote,
    loadingNotes,
    notes,
    editingNoteId,
    setEditingNoteId,
    editingNoteContent,
    setEditingNoteContent,
    editNoteRef,
    handleUpdateNote,
    handleDeleteNote
  } = props;

  // Permission Check: only the admin (ROLE column) can edit/delete/mark solved
  let canManageNotes = false;
  try {
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    canManageNotes = isAdminRole(currentUser, 'debit', 'edit');
  } catch {
    canManageNotes = false;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* new note */}
      <div className={CARD}>
        <div className="h-1.5 bg-[#182E56]" />
        <div className="h-[2px] bg-[#C4A052]" />
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-[#182E56] text-[#C4A052] flex items-center justify-center">
              <StickyNote className="w-5 h-5" />
            </span>
            <h3 className="text-sm font-black uppercase tracking-[0.18em] text-[#182E56]">New Note</h3>
          </div>
          <textarea
            ref={newNoteRef}
            value={newNote}
            onChange={(e) => {
              setNewNote(e.target.value);
              autoResizeTextarea(e.currentTarget);
            }}
            placeholder="Type your note here..."
            className={textareaCls}
          />
          <div className="flex justify-end">
            <button
              onClick={handleAddNote}
              disabled={!newNote.trim()}
              className="h-11 px-6 rounded-xl bg-black text-[#C4A052] text-sm font-black flex items-center gap-2 shadow-sm hover:brightness-125 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" /> Add Note
            </button>
          </div>
        </div>
      </div>

      {/* the notes */}
      {/* no loading look: the notes simply appear when they arrive */}
      {!loadingNotes && notes.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 px-1">
              <h3 className="text-sm font-black uppercase tracking-[0.18em] text-[#182E56]">Notes</h3>
              <span className="px-2.5 py-0.5 rounded-full bg-[#182E56] text-[#C4A052] text-[11px] font-black">{notes.length}</span>
            </div>

            {notes.map((note, index) => {
              const editing = editingNoteId === note.rowIndex;
              return (
                <div key={index} className="relative bg-white rounded-3xl border border-slate-100 shadow-sm hover:shadow-md transition-shadow p-5 sm:p-6 overflow-hidden">
                  <span className={`absolute left-0 top-5 bottom-5 w-1 rounded-r-full ${note.isSolved ? 'bg-emerald-500' : 'bg-gradient-to-b from-[#182E56] to-[#C4A052]'}`} />

                  <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 shrink-0 rounded-full bg-[#182E56] text-[#C4A052] flex items-center justify-center text-sm font-black uppercase">
                        {String(note.user || '?').trim().charAt(0) || '?'}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-black text-slate-900 truncate">{note.user}</p>
                        {note.timestamp && (
                          <p className="text-xs font-semibold text-slate-400">
                            {new Date(note.timestamp).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {note.isSolved ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-black uppercase tracking-wider">
                          <Check className="w-3 h-3" /> Solved
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-black uppercase tracking-wider">
                          <Clock className="w-3 h-3" /> Pending
                        </span>
                      )}

                      {canManageNotes && !editing && (
                        <>
                          {rights.canEdit && (
                            <button
                              onClick={() => {
                                setEditingNoteId(note.rowIndex);
                                setEditingNoteContent(note.content);
                              }}
                              className="w-8 h-8 rounded-lg text-slate-400 hover:text-[#182E56] hover:bg-slate-100 flex items-center justify-center transition-colors"
                              title="Edit"
                              aria-label="Edit"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {rights.canDelete && (
                            <button
                              onClick={() => handleDeleteNote(note.rowIndex)}
                              className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors"
                              title="Delete"
                              aria-label="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {editing ? (
                    <div className="space-y-3">
                      <textarea
                        ref={editNoteRef}
                        value={editingNoteContent}
                        onChange={(e) => {
                          setEditingNoteContent(e.target.value);
                          autoResizeTextarea(e.currentTarget);
                        }}
                        className={textareaCls}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-600 hover:bg-slate-50 transition-colors">
                          <input
                            type="checkbox"
                            checked={note.isSolved || false}
                            onChange={(e) => handleUpdateNote(note.rowIndex, editingNoteContent, e.target.checked)}
                            className="w-4 h-4 accent-emerald-600 cursor-pointer"
                          />
                          Mark as Solved
                        </label>
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              setEditingNoteId(null);
                              setEditingNoteContent('');
                              requestAnimationFrame(() => autoResizeTextarea(editNoteRef.current));
                            }}
                            className="h-10 px-4 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
                          >
                            <X className="w-4 h-4" /> Cancel
                          </button>
                          <button
                            onClick={() => handleUpdateNote(note.rowIndex, editingNoteContent, note.isSolved)}
                            className="h-10 px-5 rounded-xl bg-black text-[#C4A052] text-sm font-black flex items-center gap-1.5 shadow-sm hover:brightness-125 transition"
                          >
                            <Check className="w-4 h-4" /> Save Changes
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-4">
                      <div className="text-slate-700 whitespace-pre-wrap text-[15px] leading-relaxed flex-1 min-w-0 break-words">{renderNoteWithLinks(note.content)}</div>
                      {/* quick toggle of the solved status */}
                      {canManageNotes && (
                        <label className="flex items-center cursor-pointer opacity-60 hover:opacity-100 transition-opacity" title="Toggle Solved">
                          <input
                            type="checkbox"
                            checked={note.isSolved || false}
                            onChange={(e) => handleUpdateNote(note.rowIndex, note.content, e.target.checked)}
                            className="w-5 h-5 accent-emerald-600 cursor-pointer"
                          />
                        </label>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
      )}
    </div>
  );
}
