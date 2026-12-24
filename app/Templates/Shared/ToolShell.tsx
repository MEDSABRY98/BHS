'use client';

// The frame of every tool: login, access check, the header with the way back to its category, and the tool itself.

import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Wrench } from 'lucide-react';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { restoreSessionUser } from '@/app/Components/Auth/sessionClient';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import { useModuleTabAudit } from '@/app/Admin/Audit/useModuleTabAudit';
import { toolById } from '../ToolsRegistry';
import { getAllowedTools } from './ToolsAccess';
import NoPermission from '@/app/Components/DataState/NoPermission';

export default function ToolShell({ toolId, children }: { toolId: string; children: ReactNode }) {
  const tool = toolById(toolId);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);
  useModuleTabAudit(tool?.title);

  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = async () => {
    setLoadError(null);
    try {
      setAllowed((await getAllowedTools()).includes(toolId));
    } catch (err: any) {
      setLoadError(err?.message || 'Could not load the page');
    }
  };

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isChecking) return <MainLoader message="Loading..." />;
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

  const back = tool ? `/Templates/${tool.group.charAt(0).toUpperCase()}${tool.group.slice(1)}` : '/Templates';

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-black">
      <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          <button
            onClick={() => (window.location.href = back)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
            title="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0a0f1d] text-[#D4AF37] shadow-lg shadow-black/10">
            <Wrench className="h-6 w-6" />
          </span>
          <h1 className="text-3xl font-normal tracking-tighter text-black sm:text-4xl">{tool?.title || 'Templates'}</h1>
        </div>

        {loadError ? (
          <TabFetchError message={loadError} onRetry={() => void load()} className="min-h-[50vh]" />
        ) : allowed === null ? (
          <TabLoader className="!min-h-[50vh]" />
        ) : !allowed ? (
          <NoPermission message="You don't have access to this page." />
        ) : (
          <div className="ca-tables space-y-6">{children}</div>
        )}
      </div>
    </div>
  );
}
