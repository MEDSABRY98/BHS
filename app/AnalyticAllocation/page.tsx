'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu } from 'lucide-react';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { toast } from '@/app/Components/Notification';
import { restoreSessionUser } from '@/app/Components/Auth/sessionClient';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import { useAnalyticAllocationTabAudit } from '@/app/Admin/Audit/Model/AnalyticAllocationTabAudit';
import ModuleSidebar from '@/app/Components/Layout/ModuleSidebar';
import AccountsTab from './Components/AccountsTab';
import ProjectsPanel from './Components/ProjectsPanel';
import PeopleTab from './Components/PeopleTab';
import AllocateTab from './Components/AllocateTab';
import ArchiveTab from './Components/ArchiveTab';
import ExpensesTab from './Components/ExpensesTab';
import { getAnalyticPermissions, listAllocations, listAnalyticAccounts, listAnalyticExpenses, listAnalyticPeople, listAnalyticProjects } from './Service/AnalyticService';
import type { Allocation, AnalyticAccount, AnalyticPermissions, AnalyticPerson, AnalyticProject, AnalyticTabId, ExpenseEntry } from './Utils/AnalyticTypes';
import { useModuleRights } from '@/app/Components/Auth/useModuleRights';
import NoPermission from '@/app/Components/DataState/NoPermission';

const NO_ACCESS: AnalyticPermissions = { tabs: [], admin: false };
const newestFirst = (a: Allocation, b: Allocation) => (a.ALLOC_DATE !== b.ALLOC_DATE ? (a.ALLOC_DATE < b.ALLOC_DATE ? 1 : -1) : String(b.CREATED_AT).localeCompare(String(a.CREATED_AT)));

export default function AnalyticAllocationPage() {
  const rights = useModuleRights('analytic-allocation');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);

  const [permissions, setPermissions] = useState<AnalyticPermissions | null>(null);
  const [activeTab, setActiveTab] = useState<AnalyticTabId>('allocate');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [accounts, setAccounts] = useState<AnalyticAccount[]>([]);
  const [projects, setProjects] = useState<AnalyticProject[]>([]);
  const [people, setPeople] = useState<AnalyticPerson[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editAllocation, setEditAllocation] = useState<Allocation | null>(null); // admin edit
  const [formKey, setFormKey] = useState(0);

  useAnalyticAllocationTabAudit(activeTab);

  useEffect(() => {
    try {
      if (localStorage.getItem('analyticSidebarCollapsed') === 'false') setIsSidebarCollapsed(false);
    } catch {
      // ignore
    }
  }, []);

  const toggleSidebar = () => {
    const next = !isSidebarCollapsed;
    setIsSidebarCollapsed(next);
    try {
      localStorage.setItem('analyticSidebarCollapsed', String(next));
    } catch {
      // ignore
    }
  };

  const loadPermissions = useCallback(async () => {
    try {
      setPermissions(await getAnalyticPermissions());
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

  const visibleTabs = useMemo(() => permissions?.tabs ?? [], [permissions]);
  const canSeeArchive = visibleTabs.includes('archive');
  const canSeeExpenses = visibleTabs.includes('expenses');

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const [acc, prj, ppl, arc, exp] = await Promise.all([
          listAnalyticAccounts(),
          listAnalyticProjects(),
          listAnalyticPeople(),
          canSeeArchive ? listAllocations() : Promise.resolve([]),
          // the expenses table may not exist yet: a failure there must not block the other tabs
          canSeeExpenses ? listAnalyticExpenses().catch(() => [] as ExpenseEntry[]) : Promise.resolve([] as ExpenseEntry[]),
        ]);
        setAccounts(acc);
        setProjects(prj);
        setPeople(ppl);
        setAllocations(arc);
        setExpenses(exp);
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
    },
    [canSeeArchive, canSeeExpenses],
  );

  useEffect(() => {
    if (visibleTabs.length) void loadData();
  }, [visibleTabs, loadData]);

  useEffect(() => {
    if (visibleTabs.length && !visibleTabs.includes(activeTab)) setActiveTab(visibleTabs.includes('allocate') ? 'allocate' : visibleTabs[0]);
  }, [visibleTabs, activeTab]);

  const handleLogin = async (user: any) => {
    setIsAuthenticated(true);
    setCurrentUser(user);
    localStorage.setItem('currentUser', JSON.stringify(user));
    await loadPermissions();
  };

  const activeAccountNames = useMemo(() => accounts.filter((a) => a.IS_ACTIVE).map((a) => a.NAME), [accounts]);
  const activeProjectNames = useMemo(() => projects.filter((p) => p.IS_ACTIVE).map((p) => p.NAME), [projects]);

  if (isChecking) return <MainLoader message="Loading Analytic Allocation..." />;
  if (!isAuthenticated) return <Login onLogin={handleLogin} />;

  const sidebarProps = {
    module: 'analytic-allocation' as const,
    activeTab,
    onTabChange: (tab: AnalyticTabId) => {
      if (editAllocation) setEditAllocation(null);
      if (tab === 'allocate' && activeTab === 'allocate') setFormKey((k) => k + 1);
      setActiveTab(tab);
    },
    visibleTabs,
    onRefresh: visibleTabs.length ? () => void loadData(true) : undefined,
    refreshing,
  };

  return (
    <div className="flex min-h-screen bg-white text-black">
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
            <span className="ml-3 text-lg font-extrabold text-slate-800 tracking-tight">Analytic Allocation</span>
          </div>
        </header>

        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex flex-col">
          {!permissions ? (
            <TabLoader className="!min-h-[70vh] flex-1" />
          ) : visibleTabs.length === 0 ? (
            <NoPermission message="You don't have permission to use Analytic Allocation." />
          ) : loading && !loaded ? (
            <TabLoader className="!min-h-[70vh] flex-1" />
          ) : loadError && !loaded ? (
            <TabFetchError message={loadError} onRetry={() => void loadData()} isRetrying={loading} className="min-h-[60vh]" />
          ) : (
            <>
              {activeTab === 'accounts' && visibleTabs.includes('accounts') && (
                <AccountsTab accounts={accounts} people={people} onChange={setAccounts} onRenamed={() => void listAnalyticPeople().then(setPeople).catch(() => {})} onMerged={() => void loadData(true)} />
              )}
              {activeTab === 'projects' && visibleTabs.includes('projects') && (
                <ProjectsPanel projects={projects} people={people} onChange={setProjects} onRenamed={() => void listAnalyticPeople().then(setPeople).catch(() => {})} onMerged={() => void loadData(true)} />
              )}
              {activeTab === 'people' && visibleTabs.includes('people') && <PeopleTab people={people} accountNames={activeAccountNames} projectNames={activeProjectNames} onChange={setPeople} onMerged={() => void loadData(true)} />}
              {/* Allocate stays mounted (only hidden) so what was typed is still there after visiting another tab */}
              {visibleTabs.includes('allocate') && (
                <div className={activeTab === 'allocate' ? '' : 'hidden'}>
                <AllocateTab
                  key={editAllocation ? `edit-${editAllocation.ID}` : `new-${formKey}`}
                  people={people}
                  accountNames={activeAccountNames}
                  projectNames={activeProjectNames}
                  editAllocation={editAllocation}
                  onCancelEdit={() => {
                    setEditAllocation(null);
                    setActiveTab('archive');
                  }}
                  onSaved={(a, isEdit) => {
                    setAllocations((prev) => (isEdit ? prev.map((x) => (x.ID === a.ID ? a : x)) : [a, ...prev]).sort(newestFirst));
                    if (isEdit) {
                      setEditAllocation(null);
                      if (canSeeArchive) setActiveTab('archive');
                    }
                  }}
                />
                </div>
              )}
              {activeTab === 'expenses' && canSeeExpenses && (
                <ExpensesTab expenses={expenses} accounts={accounts} projects={projects} onChange={setExpenses} reload={async () => setExpenses(await listAnalyticExpenses())} />
              )}
              {activeTab === 'archive' && canSeeArchive && (
                <ArchiveTab
                  allocations={allocations}
                  admin={permissions.admin}
                  canEdit={rights.canEdit && visibleTabs.includes('allocate')}
                  canDelete={rights.canDelete}
                  onEdit={(a) => {
                    setEditAllocation(a);
                    setActiveTab('allocate');
                  }}
                  onDeleted={(id) => setAllocations((prev) => prev.filter((x) => x.ID !== id))}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
