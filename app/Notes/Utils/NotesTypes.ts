// Shared (client + server safe) types and helpers for Notes.

export const NOTES_SYSTEM_ID = 'notes';

export type FolderKind = 'building' | 'apartment' | 'room';

export interface NoteFolder {
  id: string;
  kind: FolderKind;
  parentId: string | null;
  name: string;
}

export interface NoteMeta {
  id: string;
  roomId: string;
  title: string;
  snippet: string;
  tags: string[];
  pinned: boolean;
  starred: boolean;
  deletedAt: string | null;
  updatedAt: string;
}

export interface NotesData {
  folders: NoteFolder[];
  notes: NoteMeta[];
}

export type NotesFilter =
  | { type: 'all' }
  | { type: 'pinned' }
  | { type: 'starred' }
  | { type: 'trash' }
  | { type: 'room'; id: string }
  | { type: 'apartment'; id: string }
  | { type: 'building'; id: string }
  | { type: 'tag'; tag: string };

export const CHILD_KIND: Record<FolderKind, FolderKind | null> = { building: 'apartment', apartment: 'room', room: null };
export const KIND_LABEL: Record<FolderKind, string> = { building: 'Building', apartment: 'Apartment', room: 'Room' };

export const fmtNoteDate = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('en-GB', sameYear ? { day: '2-digit', month: 'short' } : { day: '2-digit', month: 'short', year: 'numeric' });
};
