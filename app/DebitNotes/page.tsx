'use client';

import { useCallback, useEffect, useState } from 'react';
import { Menu } from 'lucide-react';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { toast } from '@/app/Components/Notification';
import { restoreSessionUser } from '@/app/Components/Auth/sessionClient';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import { useModuleRights } from '@/app/Components/Auth/useModuleRights';
import { useDebitNotesTabAudit } from '@/app/Admin/Audit/Model/DebitNotesTabAudit';
import ModuleSidebar from '@/app/Components/Layout/ModuleSidebar';
import DebitNoteForm from './Components/DebitNoteForm';
import DebitNotesList from './Components/DebitNotesList';
import DebitReconcileTab from '@/app/DebitNotes/IntercompanyReconcile/DebitReconcileTab';
import { getDebitNotePermissions, listDebitNotes } from './Service/DebitNoteService';
import type { DebitNote, DebitNotePermissions, DebitNotesTabId } from './Utils/DebitNoteTypes';
import NoPermission from '@/app/Components/DataState/NoPermission';

const NO_FILTERS = { search: '', dateFrom: '', dateTo: '', user: '', sort: '' };

const NO_ACCESS: DebitNotePermissions = { tabs: [], admin: false };
const newestFirst = (a: DebitNote, b: DebitNote) => (a.NOTE_DATE !== b.NOTE_DATE ? (a.NOTE_DATE < b.NOTE_DATE ? 1 : -1) : a.ID < b.ID ? 1 : -1);

export default function DebitNotesPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);

  const rights = useModuleRights('debit-notes');
  const [permissions, setPermissions] = useState<DebitNotePermissions | null>(null);
  const [activeTab, setActiveTab] = useState<DebitNotesTabId>('new');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [notes, setNotes] = useState<DebitNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editNote, setEditNote] = useState<DebitNote | null>(null); // admin edit
  const [formKey, setFormKey] = useState(0);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [reconcileKey, setReconcileKey] = useState(0);

  useDebitNotesTabAudit(activeTab);

  useEffect(() => {
    try {
      if (localStorage.getItem('debitNotesSidebarCollapsed') === 'false') setIsSidebarCollapsed(false);
    } catch {
      // ignore
    }
  }, []);

  const toggleSidebar = () => {
    const next = !isSidebarCollapsed;
    setIsSidebarCollapsed(next);
    try {
      localStorage.setItem('debitNotesSidebarCollapsed', String(next));
    } catch {
      // ignore
    }
  };

  const loadPermissions = useCallback(async () => {
    try {
      setPermissions(await getDebitNotePermissions());
    } catch {
      setPermissions(NO_ACCESS);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const user = await restoreSessionUser();
        if (user) {
          setCurrentUser(user);
          setIsAuthenticated(true);
          await loadPermissions();
        }
      } catch (error) {
        console.error('Error validating user:', error);
      } finally {
        setIsChecking(false);
      }
    })();
  }, [loadPermissions]);

  const visibleTabs = permissions?.tabs ?? [];
  const canSeeNotes = visibleTabs.includes('notes');

  const loadData = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      setNotes(await listDebitNotes());
      setLoadError(null);
      setLoaded(true);
    } catch (err: any) {
      const message = err?.message || 'Could not load the data';
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (canSeeNotes) void loadData();
  }, [canSeeNotes, loadData]);

  useEffect(() => {
    if (visibleTabs.length && !visibleTabs.includes(activeTab)) setActiveTab(visibleTabs[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTabs.join(','), activeTab]);

  const handleLogin = async (user: any) => {
    setIsAuthenticated(true);
    setCurrentUser(user);
    localStorage.setItem('currentUser', JSON.stringify(user));
    await loadPermissions();
  };

  if (isChecking) return <MainLoader message="Loading Debit Notes..." />;
  if (!isAuthenticated) return <Login onLogin={handleLogin} />;

  const sidebarProps = {
    module: 'debit-notes' as const,
    activeTab,
    onTabChange: (tab: DebitNotesTabId) => {
      if (editNote) setEditNote(null);
      if (tab === 'new' && activeTab === 'new') setFormKey((k) => k + 1);
      setActiveTab(tab);
    },
    visibleTabs,
    onRefresh: activeTab === 'intercompany' ? () => setReconcileKey((k) => k + 1) : canSeeNotes ? () => void loadData(true) : undefined,
    refreshing,
    onOpenFilters: canSeeNotes && activeTab === 'notes' ? () => setFiltersOpen(true) : undefined,
    filtersActive: !!(filters.dateFrom || filters.dateTo || filters.user || filters.sort),
  };

  return (
    <div className="flex min-h-screen bg-[#F8F9FA] text-black">
      <aside className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 text-slate-800 fixed h-screen left-0 top-0 z-50 transition-all duration-300`}>
        <ModuleSidebar {...sidebarProps} isCollapsed={isSidebarCollapsed} onToggleCollapse={toggleSidebar} />
      </aside>

      {isMobileSidebarOpen && <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden" onClick={() => setIsMobileSidebarOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 w-72 bg-white text-slate-800 transition-transform duration-300 transform lg:hidden ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}>
        <ModuleSidebar {...sidebarProps} isCollapsed={false} onToggleCollapse={() => {}} onCloseMobile={() => setIsMobileSidebarOpen(false)} />
      </aside>

      <div className={`flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}>
        <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200 shadow-sm lg:hidden">
          <div className="px-4 py-3 flex items-center">
            <button onClick={() => setIsMobileSidebarOpen(true)} className="p-2.5 text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-all">
              <Menu className="w-6 h-6" />
            </button>
            <span className="ml-3 text-lg font-extrabold text-slate-800 tracking-tight">Debit Notes</span>
          </div>
        </header>

        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex flex-col">
          {!permissions ? (
            <TabLoader className="!min-h-[70vh] flex-1" />
          ) : visibleTabs.length === 0 ? (
            <NoPermission message="You don't have permission to use Debit Notes." />
          ) : (
            <>
              {activeTab === 'new' && visibleTabs.includes('new') && (
                <DebitNoteForm
                  key={editNote ? `edit-${editNote.ID}` : `new-${formKey}`}
                  editNote={editNote}
                  onCancelEdit={() => {
                    setEditNote(null);
                    setActiveTab('notes');
                  }}
                  onSaved={(n, isEdit) => {
                    setNotes((prev) => (isEdit ? prev.map((x) => (x.ID === n.ID ? n : x)) : [n, ...prev.filter((x) => x.ID !== n.ID)]).sort(newestFirst));
                    setEditNote(null);
                    if (isEdit && canSeeNotes) setActiveTab('notes');
                  }}
                />
              )}
              {activeTab === 'notes' && canSeeNotes && (
                loading && !loaded ? (
                  <TabLoader className="!min-h-[70vh] flex-1" />
                ) : loadError && !loaded ? (
                  <TabFetchError message={loadError} onRetry={() => void loadData()} isRetrying={loading} className="min-h-[60vh]" />
                ) : (
                  <DebitNotesList
                    notes={notes}
                    filters={filters}
                    onFiltersChange={setFilters}
                    filtersOpen={filtersOpen}
                    onCloseFilters={() => setFiltersOpen(false)}
                    admin={permissions.admin}
                    canEdit={rights.canEdit && visibleTabs.includes('new')}
                    canDelete={rights.canDelete}
                    onEdit={(n) => {
                      setEditNote(n);
                      setActiveTab('new');
                    }}
                    onDeleted={(id) => setNotes((prev) => prev.filter((n) => n.ID !== id))}
                  />
                )
              )}
              {activeTab === 'intercompany' && visibleTabs.includes('intercompany') && (
                <DebitReconcileTab refreshKey={reconcileKey} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
