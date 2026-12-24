'use client';

// Templates home, like Forms: the categories first; open a category to see its items; open one to use it.
// The category is kept in the address (/Templates/Sales) so the back arrow of an item returns to it.

import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Wrench } from 'lucide-react';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { restoreSessionUser } from '@/app/Components/Auth/sessionClient';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import { useModuleTabAudit } from '@/app/Admin/Audit/useModuleTabAudit';
import { TOOLS, TOOL_GROUPS, groupById } from './ToolsRegistry';
import { getAllowedTools } from './Shared/ToolsAccess';
import NoPermission from '@/app/Components/DataState/NoPermission';

/** /Templates/Sales for the category "sales" */
export const groupUrl = (id: string) => `/Templates/${id.charAt(0).toUpperCase()}${id.slice(1)}`;
const groupFromPath = (pathname: string): string | null => {
  const seg = pathname.split('/').filter(Boolean)[1];
  return seg ? seg.toLowerCase() : null;
};

function Card({ title, note, onClick }: { title: string; note?: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group relative min-h-[150px] overflow-hidden rounded-3xl border border-slate-100 bg-white p-6 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.12)] transition-all hover:-translate-y-0.5"
    >
      <span className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-gradient-to-br from-[#C4A052]/25 to-transparent opacity-60 blur-2xl transition-opacity group-hover:opacity-100" />
      <span className="absolute bottom-6 left-0 top-6 w-1 rounded-r-full bg-gradient-to-b from-[#182E56] to-[#C4A052] opacity-70 transition-opacity group-hover:opacity-100" />
      <span className="relative block text-lg font-black tracking-tight text-slate-900">{title}</span>
      {note && <span className="relative mt-1 block text-xs font-bold text-slate-400">{note}</span>}
      <span className="relative mt-6 flex items-center justify-between">
        <span className="text-xs font-black uppercase tracking-[0.18em] text-slate-400 transition-colors group-hover:text-[#182E56]">Open</span>
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors group-hover:bg-[#182E56] group-hover:text-[#C4A052]">
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </span>
    </button>
  );
}

export default function TemplatesPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);
  useModuleTabAudit('All Templates');

  const [allowed, setAllowed] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setAllowed(await getAllowedTools());
    } catch (err: any) {
      setLoadError(err?.message || 'Could not load the page');
    }
  }, []);

  const openGroup = (id: string | null) => {
    setGroup(id);
    window.history.pushState(null, '', id ? groupUrl(id) : '/Templates');
  };

  useEffect(() => {
    const read = () => setGroup(groupFromPath(window.location.pathname));
    read();
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const user = await restoreSessionUser();
        if (user) {
          setCurrentUser(user);
          setIsAuthenticated(true);
          await load();
        }
      } finally {
        setIsChecking(false);
      }
    })();
  }, [load]);

  if (isChecking) return <MainLoader message="Loading Templates..." />;
  if (!isAuthenticated)
    return (
      <Login
        onLogin={async (user: any) => {
          setIsAuthenticated(true);
          setCurrentUser(user);
          localStorage.setItem('currentUser', JSON.stringify(user));
          await load();
        }}
      />
    );

  const mine = TOOLS.filter((t) => allowed?.includes(t.id));
  const groups = TOOL_GROUPS.filter((g) => mine.some((t) => t.group === g.id));
  const current = group ? groupById(group) : undefined;
  const inGroup = current ? mine.filter((t) => t.group === current.id).sort((a, b) => a.title.localeCompare(b.title)) : [];

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-black">
      <div className="mx-auto max-w-[1400px] space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          <button
            onClick={() => (current ? openGroup(null) : (window.location.href = '/'))}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
            title={current ? 'All Templates' : 'Back Home'}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0a0f1d] text-[#D4AF37] shadow-lg shadow-black/10">
            <Wrench className="h-6 w-6" />
          </span>
          <h1 className="text-3xl font-normal tracking-tighter text-black sm:text-4xl">{current ? current.title : 'Templates'}</h1>
        </div>

        {loadError ? (
          <TabFetchError message={loadError} onRetry={() => void load()} className="min-h-[50vh]" />
        ) : allowed === null ? (
          <TabLoader className="!min-h-[50vh]" />
        ) : groups.length === 0 ? (
          <NoPermission message="You don't have access to any item." />
        ) : current && inGroup.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {inGroup.map((t) => (
              <Card key={t.id} title={t.title} onClick={() => (window.location.href = t.path)} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {groups.map((g) => {
              const n = mine.filter((t) => t.group === g.id).length;
              return <Card key={g.id} title={g.title} note={`${n} ${n === 1 ? 'item' : 'items'}`} onClick={() => openGroup(g.id)} />;
            })}
          </div>
        )}
      </div>
    </div>
  );
}
