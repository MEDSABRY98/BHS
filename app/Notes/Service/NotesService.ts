'use server';

// Notes: buildings > apartments > rooms > notes, private to each user.
// Tables: web_NOTES_FOLDERS, web_NOTES (RLS on, only reachable through these actions; every query is limited to the signed-in user).

import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError } from '@/app/Admin/Utils/session';
import { sanitizeNoteHtml, noteHtmlToText } from '../Utils/NotesSanitize';
import { CHILD_KIND, NOTES_SYSTEM_ID, type FolderKind, type NoteFolder, type NoteMeta, type NotesData } from '../Utils/NotesTypes';

const FOLDERS = 'web_NOTES_FOLDERS';
const NOTES = 'web_NOTES';
const META_COLS = 'ID, ROOM_ID, TITLE, SNIPPET, TAGS, PINNED, STARRED, DELETED_AT, UPDATED_AT';
type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

async function requireUser() {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!isAdminUser(user, NOTES_SYSTEM_ID)) {
    const raw = String(user.role || '').trim();
    if (raw) {
      try {
        const perms = JSON.parse(raw);
        if (Array.isArray(perms.systems) && !perms.systems.includes(NOTES_SYSTEM_ID)) throw new UnauthorizedError("You don't have access to Notes.");
        const tabs = perms[NOTES_SYSTEM_ID];
        if (Array.isArray(tabs) && !tabs.includes('notes')) throw new UnauthorizedError("You don't have permission for Notes.");
      } catch (e) {
        if (e instanceof UnauthorizedError) throw e;
      }
    }
  }
  return { uid: String(user.id ?? '') };
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fail = (e: any, fallback: string): { success: false; error: string } => ({ success: false, error: e?.message || fallback });

const toFolder = (r: any): NoteFolder => ({ id: String(r.ID), kind: r.KIND as FolderKind, parentId: r.PARENT_ID ? String(r.PARENT_ID) : null, name: String(r.NAME || '') });
const toMeta = (r: any): NoteMeta => ({
  id: String(r.ID),
  roomId: String(r.ROOM_ID),
  title: String(r.TITLE || ''),
  snippet: String(r.SNIPPET || ''),
  tags: Array.isArray(r.TAGS) ? r.TAGS.map(String) : [],
  pinned: !!r.PINNED,
  starred: !!r.STARRED,
  deletedAt: r.DELETED_AT ? String(r.DELETED_AT) : null,
  updatedAt: String(r.UPDATED_AT || ''),
});

async function readAll(table: string, columns: string, uid: string, orderBy: string): Promise<any[]> {
  const out: any[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await getSupabaseAdmin().from(table).select(columns).eq('USER_ID', uid).order(orderBy, { ascending: true }).range(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return out;
}

async function ownedFolder(uid: string, id: string) {
  const { data, error } = await getSupabaseAdmin().from(FOLDERS).select('ID, KIND, PARENT_ID').eq('ID', id).eq('USER_ID', uid).maybeSingle();
  if (error) throw new Error(error.message);
  return data as { ID: string; KIND: FolderKind; PARENT_ID: string | null } | null;
}

/** First visit: Personal and Work, each with one apartment and one room, so there is somewhere to write straight away. */
async function seedDefaults(uid: string) {
  const db = getSupabaseAdmin();
  for (const [i, name] of ['Personal', 'Work'].entries()) {
    const { data: b, error } = await db.from(FOLDERS).insert({ USER_ID: uid, KIND: 'building', NAME: name, SORT: i }).select('ID').single();
    if (error || !b) throw new Error(error?.message || 'Could not create the building.');
    const { data: a, error: aErr } = await db.from(FOLDERS).insert({ USER_ID: uid, KIND: 'apartment', PARENT_ID: b.ID, NAME: 'General', SORT: 0 }).select('ID').single();
    if (aErr || !a) throw new Error(aErr?.message || 'Could not create the apartment.');
    const { error: rErr } = await db.from(FOLDERS).insert({ USER_ID: uid, KIND: 'room', PARENT_ID: a.ID, NAME: 'Notes', SORT: 0 });
    if (rErr) throw new Error(rErr.message);
  }
}

export async function getNotesData(): Promise<NotesData> {
  const { uid } = await requireUser();
  let folders = await readAll(FOLDERS, 'ID, KIND, PARENT_ID, NAME, SORT', uid, 'SORT');
  if (folders.length === 0) {
    await seedDefaults(uid);
    folders = await readAll(FOLDERS, 'ID, KIND, PARENT_ID, NAME, SORT', uid, 'SORT');
  }
  const notes = await readAll(NOTES, META_COLS, uid, 'UPDATED_AT');
  return { folders: folders.map(toFolder), notes: notes.map(toMeta) };
}

export async function createNotesFolder(input: { kind: FolderKind; parentId: string | null; name: string }): Promise<Result<{ folder: NoteFolder }>> {
  try {
    const { uid } = await requireUser();
    const kind = input.kind;
    const name = clean(input.name, 80);
    if (!name) return { success: false, error: 'Enter a name.' };
    if (!['building', 'apartment', 'room'].includes(kind)) return { success: false, error: 'Invalid type.' };
    let parentId: string | null = null;
    if (kind !== 'building') {
      const parent = input.parentId ? await ownedFolder(uid, input.parentId) : null;
      if (!parent || CHILD_KIND[parent.KIND] !== kind) return { success: false, error: 'Choose where to add it.' };
      parentId = parent.ID;
    }
    const { data, error } = await getSupabaseAdmin().from(FOLDERS).insert({ USER_ID: uid, KIND: kind, PARENT_ID: parentId, NAME: name, SORT: Date.now() }).select('ID, KIND, PARENT_ID, NAME').single();
    if (error || !data) throw new Error(error?.message || 'Could not create it.');
    return { success: true, folder: toFolder(data) };
  } catch (e: any) {
    return fail(e, 'Failed to create it.');
  }
}

export async function renameNotesFolder(id: string, name: string): Promise<Result> {
  try {
    const { uid } = await requireUser();
    const next = clean(name, 80);
    if (!next) return { success: false, error: 'Enter a name.' };
    const { error } = await getSupabaseAdmin().from(FOLDERS).update({ NAME: next }).eq('ID', id).eq('USER_ID', uid);
    if (error) throw new Error(error.message);
    return { success: true };
  } catch (e: any) {
    return fail(e, 'Failed to rename it.');
  }
}

/** Deletes the folder with everything under it (its apartments, rooms and notes). */
export async function deleteNotesFolder(id: string): Promise<Result> {
  try {
    const { uid } = await requireUser();
    const { error } = await getSupabaseAdmin().from(FOLDERS).delete().eq('ID', id).eq('USER_ID', uid);
    if (error) throw new Error(error.message);
    return { success: true };
  } catch (e: any) {
    return fail(e, 'Failed to delete it.');
  }
}

export async function createNote(roomId: string): Promise<Result<{ note: NoteMeta }>> {
  try {
    const { uid } = await requireUser();
    const room = await ownedFolder(uid, roomId);
    if (!room || room.KIND !== 'room') return { success: false, error: 'Choose a room first.' };
    const { data, error } = await getSupabaseAdmin().from(NOTES).insert({ USER_ID: uid, ROOM_ID: room.ID }).select(META_COLS).single();
    if (error || !data) throw new Error(error?.message || 'Could not create the note.');
    return { success: true, note: toMeta(data) };
  } catch (e: any) {
    return fail(e, 'Failed to create the note.');
  }
}

export async function getNoteContent(id: string): Promise<Result<{ content: string }>> {
  try {
    const { uid } = await requireUser();
    const { data, error } = await getSupabaseAdmin().from(NOTES).select('CONTENT').eq('ID', id).eq('USER_ID', uid).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { success: false, error: 'Note not found.' };
    return { success: true, content: String(data.CONTENT || '') };
  } catch (e: any) {
    return fail(e, 'Failed to open the note.');
  }
}

export async function saveNote(input: { id: string; title: string; content: string; tags: string[] }): Promise<Result<{ note: NoteMeta }>> {
  try {
    const { uid } = await requireUser();
    const content = sanitizeNoteHtml(input.content);
    const text = noteHtmlToText(content);
    const tags = Array.from(new Set((Array.isArray(input.tags) ? input.tags : []).map((t) => clean(t, 30).toLowerCase()).filter(Boolean))).slice(0, 20);
    const { data, error } = await getSupabaseAdmin()
      .from(NOTES)
      .update({ TITLE: clean(input.title, 200), CONTENT: content, TEXT: text, SNIPPET: text.slice(0, 160), TAGS: tags, UPDATED_AT: new Date().toISOString() })
      .eq('ID', input.id)
      .eq('USER_ID', uid)
      .select(META_COLS)
      .single();
    if (error || !data) throw new Error(error?.message || 'Could not save the note.');
    return { success: true, note: toMeta(data) };
  } catch (e: any) {
    return fail(e, 'Failed to save the note.');
  }
}

async function patchNote(id: string, patch: Record<string, unknown>): Promise<Result> {
  try {
    const { uid } = await requireUser();
    const { error } = await getSupabaseAdmin().from(NOTES).update(patch).eq('ID', id).eq('USER_ID', uid);
    if (error) throw new Error(error.message);
    return { success: true };
  } catch (e: any) {
    return fail(e, 'Failed to update the note.');
  }
}

export async function setNoteFlags(input: { id: string; pinned?: boolean; starred?: boolean }): Promise<Result> {
  const patch: Record<string, unknown> = {};
  if (typeof input.pinned === 'boolean') patch.PINNED = input.pinned;
  if (typeof input.starred === 'boolean') patch.STARRED = input.starred;
  if (Object.keys(patch).length === 0) return { success: true };
  return patchNote(input.id, patch);
}

export async function moveNote(id: string, roomId: string): Promise<Result> {
  try {
    const { uid } = await requireUser();
    const room = await ownedFolder(uid, roomId);
    if (!room || room.KIND !== 'room') return { success: false, error: 'Choose a room.' };
    return patchNote(id, { ROOM_ID: room.ID });
  } catch (e: any) {
    return fail(e, 'Failed to move the note.');
  }
}

export async function trashNote(id: string): Promise<Result> {
  return patchNote(id, { DELETED_AT: new Date().toISOString(), PINNED: false });
}

export async function restoreNote(id: string): Promise<Result> {
  return patchNote(id, { DELETED_AT: null });
}

export async function deleteNoteForever(id: string): Promise<Result> {
  try {
    const { uid } = await requireUser();
    const { error } = await getSupabaseAdmin().from(NOTES).delete().eq('ID', id).eq('USER_ID', uid).not('DELETED_AT', 'is', null);
    if (error) throw new Error(error.message);
    return { success: true };
  } catch (e: any) {
    return fail(e, 'Failed to delete the note.');
  }
}

export async function emptyNotesTrash(): Promise<Result> {
  try {
    const { uid } = await requireUser();
    const { error } = await getSupabaseAdmin().from(NOTES).delete().eq('USER_ID', uid).not('DELETED_AT', 'is', null);
    if (error) throw new Error(error.message);
    return { success: true };
  } catch (e: any) {
    return fail(e, 'Failed to empty the trash.');
  }
}

/** Ids of the notes (not in the trash) whose title or text contains every word of the query. */
export async function searchNotes(query: string): Promise<Result<{ ids: string[] }>> {
  try {
    const { uid } = await requireUser();
    const words = clean(query, 100).split(' ').filter(Boolean).slice(0, 5);
    if (words.length === 0) return { success: true, ids: [] };
    let q = getSupabaseAdmin().from(NOTES).select('ID').eq('USER_ID', uid).is('DELETED_AT', null);
    for (const w of words) {
      const safe = w.replace(/[%_,()\\]/g, ' ').trim();
      if (safe) q = q.or(`TITLE.ilike.%${safe}%,TEXT.ilike.%${safe}%`);
    }
    const { data, error } = await q.limit(300);
    if (error) throw new Error(error.message);
    return { success: true, ids: (data || []).map((r: any) => String(r.ID)) };
  } catch (e: any) {
    return fail(e, 'Search failed.');
  }
}

export async function getNotesAccess(): Promise<{ allowed: boolean }> {
  try {
    await requireUser();
    return { allowed: true };
  } catch {
    return { allowed: false };
  }
}
