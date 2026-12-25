'use client';

import { Menu } from 'lucide-react';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import { toast } from '@/app/Components/Notification';
import { restoreSessionUser } from '@/app/Components/Auth/sessionClient';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import NotesTree from './Components/NotesTree';
import NotesList from './Components/NotesList';
import NoteEditor from './Components/NoteEditor';
import ConfirmDialog, { type ConfirmState } from './Components/ConfirmDialog';
import {
  createNote, createNotesFolder, deleteNoteForever, deleteNotesFolder, emptyNotesTrash, getNotesAccess, getNotesData, moveNote,
  renameNotesFolder, restoreNote, searchNotes, setNoteFlags, trashNote,
} from './Service/NotesService';
import type { FolderKind, NoteFolder, NoteMeta, NotesData, NotesFilter } from './Utils/NotesTypes';
import NoPermission from '@/app/Components/DataState/NoPermission';

type MobileView = 'tree' | 'list' | 'editor';

export default function NotesPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);
  const [allowed, setAllowed] = useState<boolean | null>(null);

  const [data, setData] = useState<NotesData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [filter, setFilter] = useState<NotesFilter>({ type: 'all' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<MobileView>('list');
  const [query, setQuery] = useState('');
  const [searchIds, setSearchIds] = useState<string[] | null>(null);
  const [searching, setSearching] = useState(false);
  const searchSeq = useRef(0);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const askConfirm = (c: Omit<ConfirmState, 'onConfirm'> & { run: () => Promise<void> }) =>
    setConfirm({
      ...c,
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await c.run();
        } finally {
          setConfirmBusy(false);
          setConfirm(null);
        }
      },
    });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getNotesData());
      setLoadError(null);
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load the notes');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const user = await restoreSessionUser();
        if (user) {
          setCurrentUser(user);
          setIsAuthenticated(true);
          const access = await getNotesAccess();
          setAllowed(access.allowed);
          if (access.allowed) await load();
        }
      } catch (error) {
        console.error('Error validating user:', error);
      } finally {
        setIsChecking(false);
      }
    })();
  }, [load]);

  const handleLogin = async (user: any) => {
    setIsAuthenticated(true);
    setCurrentUser(user);
    localStorage.setItem('currentUser', JSON.stringify(user));
    const access = await getNotesAccess();
    setAllowed(access.allowed);
    if (access.allowed) await load();
  };

  // search across every note (title and text), a moment after typing stops
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchIds(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const seq = ++searchSeq.current;
    const t = setTimeout(async () => {
      const res = await searchNotes(q);
      if (seq !== searchSeq.current) return;
      setSearching(false);
      if (res.success) setSearchIds(res.ids);
      else toast.error(res.error);
    }, 350);
    return () => clearTimeout(t);
  }, [query]);

  const folders = data?.folders ?? [];
  const notes = data?.notes ?? [];
  const folderById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const rooms = useMemo(() => folders.filter((f) => f.kind === 'room'), [folders]);

  const pathOfFolder = useCallback((id: string) => {
    const parts: string[] = [];
    let cur = folderById.get(id);
    while (cur) {
      parts.unshift(cur.name);
      cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
    }
    return parts.join(' › ');
  }, [folderById]);

  const roomIdsOf = useCallback((f: NoteFolder): string[] => {
    if (f.kind === 'room') return [f.id];
    return folders.filter((c) => c.parentId === f.id).flatMap((c) => roomIdsOf(c));
  }, [folders]);

  const roomOptions = useMemo(() => rooms.map((r) => ({ id: r.id, label: pathOfFolder(r.id) })).sort((a, b) => a.label.localeCompare(b.label)), [rooms, pathOfFolder]);

  const filterTitle = useMemo(() => {
    switch (filter.type) {
      case 'all': return 'All Notes';
      case 'pinned': return 'Pinned';
      case 'starred': return 'Favorites';
      case 'trash': return 'Trash';
      case 'tag': return `#${filter.tag}`;
      default: return pathOfFolder(filter.id) || 'Notes';
    }
  }, [filter, pathOfFolder]);

  const visible = useMemo(() => {
    let list: NoteMeta[];
    if (searchIds) {
      const ids = new Set(searchIds);
      list = notes.filter((n) => !n.deletedAt && ids.has(n.id));
    } else if (filter.type === 'trash') list = notes.filter((n) => n.deletedAt);
    else {
      const live = notes.filter((n) => !n.deletedAt);
      if (filter.type === 'all') list = live;
      else if (filter.type === 'pinned') list = live.filter((n) => n.pinned);
      else if (filter.type === 'starred') list = live.filter((n) => n.starred);
      else if (filter.type === 'tag') list = live.filter((n) => n.tags.includes(filter.tag));
      else {
        const f = folderById.get(filter.id);
        const ids = new Set(f ? roomIdsOf(f) : []);
        list = live.filter((n) => ids.has(n.roomId));
      }
    }
    return [...list].sort((a, b) => (filter.type === 'trash' || searchIds ? 0 : Number(b.pinned) - Number(a.pinned)) || (a.updatedAt < b.updatedAt ? 1 : -1));
  }, [notes, filter, searchIds, folderById, roomIdsOf]);

  const selected = notes.find((n) => n.id === selectedId) ?? null;

  const patchNoteLocal = (id: string, patch: Partial<NoteMeta>) => setData((d) => (d ? { ...d, notes: d.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)) } : d));

  const chooseFilter = (f: NotesFilter) => {
    setQuery('');
    setFilter(f);
    setMobileView('list');
  };
  const chooseNote = (id: string) => {
    setSelectedId(id);
    setMobileView('editor');
  };

  // ── folders ──
  const onCreateFolder = async (kind: FolderKind, parentId: string | null, name: string) => {
    const res = await createNotesFolder({ kind, parentId, name });
    if (!res.success) {
      toast.error(res.error);
      return false;
    }
    setData((d) => (d ? { ...d, folders: [...d.folders, res.folder] } : d));
    return true;
  };
  const onRenameFolder = async (id: string, name: string) => {
    const res = await renameNotesFolder(id, name);
    if (!res.success) {
      toast.error(res.error);
      return false;
    }
    setData((d) => (d ? { ...d, folders: d.folders.map((f) => (f.id === id ? { ...f, name: name.trim() } : f)) } : d));
    return true;
  };
  const onDeleteFolder = (f: NoteFolder) => {
    const ids = new Set(roomIdsOf(f));
    const count = notes.filter((n) => ids.has(n.roomId)).length;
    const label = f.kind === 'room' ? 'room' : f.kind === 'apartment' ? 'apartment' : 'building';
    const subject = f.kind === 'room' ? `This room` : f.kind === 'apartment' ? 'This apartment and its rooms' : 'This building with its apartments and rooms';
    const notesPart = count ? ` and its ${count} note${count === 1 ? '' : 's'}` : '';
    askConfirm({
      title: `Delete this ${label}?`,
      message: `${subject}${notesPart} will be deleted permanently. This cannot be undone.`,
      detail: pathOfFolder(f.id),
      confirmLabel: 'Delete',
      run: async () => {
        const res = await deleteNotesFolder(f.id);
        if (!res.success) {
          toast.error(res.error);
          return;
        }
        if (selected && ids.has(selected.roomId)) setSelectedId(null);
        if ('id' in filter && filter.id === f.id) setFilter({ type: 'all' });
        await load();
      },
    });
  };

  // ── notes ──
  const onNewNote = async () => {
    let roomId: string | null = null;
    if (filter.type === 'room') roomId = filter.id;
    else if (filter.type === 'apartment' || filter.type === 'building') {
      const f = folderById.get(filter.id);
      roomId = f ? roomIdsOf(f)[0] ?? null : null;
    }
    if (!roomId && selected && !selected.deletedAt) roomId = selected.roomId;
    if (!roomId) roomId = rooms[0]?.id ?? null;
    if (!roomId) {
      toast.error('Add a room first (Building › Apartment › Room).');
      return;
    }
    const res = await createNote(roomId);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    setQuery('');
    setData((d) => (d ? { ...d, notes: [res.note, ...d.notes] } : d));
    if (!['room', 'apartment', 'building', 'all'].includes(filter.type)) setFilter({ type: 'room', id: roomId });
    chooseNote(res.note.id);
  };

  const onSaved = useCallback((n: NoteMeta) => {
    setData((d) => (d ? { ...d, notes: d.notes.map((x) => (x.id === n.id ? { ...x, ...n, pinned: x.pinned, starred: x.starred, roomId: x.roomId, deletedAt: x.deletedAt } : x)) } : d));
  }, []);

  const onFlags = async (id: string, flags: { pinned?: boolean; starred?: boolean }) => {
    patchNoteLocal(id, flags);
    const res = await setNoteFlags({ id, ...flags });
    if (!res.success) {
      toast.error(res.error);
      await load();
    }
  };

  const onTrash = async (id: string) => {
    const res = await trashNote(id);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    patchNoteLocal(id, { deletedAt: new Date().toISOString(), pinned: false });
    setSelectedId(null);
    setMobileView('list');
    toast.success('Moved to trash.');
  };
  const onRestore = async (id: string) => {
    const res = await restoreNote(id);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    patchNoteLocal(id, { deletedAt: null });
    setSelectedId(null);
    setMobileView('list');
    toast.success('Note restored.');
  };
  const onForever = (id: string) => {
    const n = notes.find((x) => x.id === id);
    askConfirm({
      title: 'Delete this note forever?',
      message: 'It will be removed from the trash and cannot be recovered.',
      detail: n?.title || 'Untitled',
      confirmLabel: 'Delete forever',
      run: async () => {
        const res = await deleteNoteForever(id);
        if (!res.success) {
          toast.error(res.error);
          return;
        }
        setData((d) => (d ? { ...d, notes: d.notes.filter((x) => x.id !== id) } : d));
        setSelectedId(null);
        setMobileView('list');
      },
    });
  };
  const onEmptyTrash = () => {
    const count = notes.filter((n) => n.deletedAt).length;
    askConfirm({
      title: 'Empty the trash?',
      message: `${count} note${count === 1 ? '' : 's'} will be deleted forever and cannot be recovered.`,
      confirmLabel: 'Empty trash',
      run: async () => {
        const res = await emptyNotesTrash();
        if (!res.success) {
          toast.error(res.error);
          return;
        }
        setData((d) => (d ? { ...d, notes: d.notes.filter((n) => !n.deletedAt) } : d));
        setSelectedId(null);
      },
    });
  };
  const onMovePath = async (label: string) => {
    if (!selected) return;
    const target = roomOptions.find((r) => r.label === label);
    if (!target || target.id === selected.roomId) return;
    const res = await moveNote(selected.id, target.id);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    patchNoteLocal(selected.id, { roomId: target.id });
    toast.success('Note moved.');
  };

  if (isChecking) return <MainLoader message="Loading Notes..." />;
  if (!isAuthenticated) return <Login onLogin={handleLogin} />;
  if (allowed === false) return <NoPermission message="You don't have permission to use Notes." fullScreen />;
  if (!data) {
    return loadError ? (
      <TabFetchError message={loadError} onRetry={() => void load()} isRetrying={loading} className="min-h-screen" />
    ) : (
      <TabLoader className="!min-h-screen" />
    );
  }

  const pane = (view: MobileView) => (mobileView === view ? 'flex' : 'hidden') + ' lg:flex';

  return (
    <div className="notes-page flex flex-col lg:flex-row h-screen bg-[#F8F9FA] text-black overflow-hidden">
      <header className="lg:hidden shrink-0 h-16 px-4 flex items-center bg-white border-b border-slate-200 shadow-sm">
        <button type="button" onClick={() => setMobileView('tree')} aria-label="Open Sidebar" className="p-2.5 -ml-2.5 text-slate-600 rounded-xl hover:bg-slate-100">
          <Menu className="w-6 h-6" />
        </button>
        <span className="ml-3 text-lg font-extrabold text-slate-800 tracking-tight">Notes</span>
      </header>

      <aside className={`${pane('tree')} flex-col min-h-0 max-lg:flex-1 w-full lg:w-72 shrink-0 border-r border-slate-200 shadow-[4px_0_24px_-8px_rgba(0,0,0,0.08)] z-10`}>
        <NotesTree folders={folders} notes={notes} filter={filter} onFilter={chooseFilter} onCreate={onCreateFolder} onRename={onRenameFolder} onDelete={onDeleteFolder} onNewNote={() => void onNewNote()} />
      </aside>

      <section className={`${pane('list')} flex-col min-h-0 max-lg:flex-1 w-full lg:w-80 shrink-0 border-r border-slate-200`}>
        <NotesList
          title={filterTitle}
          notes={visible}
          selectedId={selectedId}
          onSelect={chooseNote}
          query={query}
          onQuery={setQuery}
          searching={searching}
          isTrash={filter.type === 'trash'}
          onEmptyTrash={onEmptyTrash}
          pathOf={pathOfFolder}
          showPath={filter.type === 'all' || filter.type === 'tag' || filter.type === 'pinned' || filter.type === 'starred' || filter.type === 'trash' || !!searchIds}
          onOpenTree={() => setMobileView('tree')}
        />
      </section>

      <main className={`${pane('editor')} flex-col min-h-0 max-lg:flex-1 flex-1 min-w-0`}>
        {selected ? (
          <NoteEditor
            key={selected.id}
            note={selected}
            roomLabels={roomOptions.map((r) => r.label)}
            currentPath={pathOfFolder(selected.roomId)}
            onMovePath={(l) => void onMovePath(l)}
            onSaved={onSaved}
            onFlags={(id, f) => void onFlags(id, f)}
            onTrash={(id) => void onTrash(id)}
            onRestore={(id) => void onRestore(id)}
            onForever={onForever}
            onBack={() => setMobileView('list')}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center bg-white">
            <NoData title="No note open" message="Pick a note from the list, or press New Note." />
          </div>
        )}
      </main>

      <ConfirmDialog state={confirm} busy={confirmBusy} onClose={() => setConfirm(null)} />
    </div>
  );
}
