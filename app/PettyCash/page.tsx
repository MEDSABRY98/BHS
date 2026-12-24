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
import { usePettyCashTabAudit } from '@/app/Admin/Audit/Model/PettyCashTabAudit';
import ModuleSidebar from '@/app/Components/Layout/ModuleSidebar';
import PettyCashForm from './Components/PettyCashForm';
import PettyCashCards from './Components/PettyCashCards';
import PettyCashAnalysisTab from './Components/PettyCashAnalysisTab';
import PettyCashAnalyticsTab from './Components/PettyCashAnalyticsTab';
import PettyCashAccountsTab from './Components/PettyCashAccountsTab';
import PettyCashBeneficiariesTab from './Components/PettyCashBeneficiariesTab';
import { getPettyCashPermissions, listPettyCash } from './Service/PettyCashService';
import type { PettyCash, PettyCashPermissions, PettyCashTabId } from './Utils/PettyCashTypes';
import NoPermission from '@/app/Components/DataState/NoPermission';

const NO_ACCESS: PettyCashPermissions = { tabs: [], viewAll: false };

export default function PettyCashPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);

  const [permissions, setPermissions] = useState<PettyCashPermissions | null>(null);
  const [activeTab, setActiveTab] = useState<PettyCashTabId>('new');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [items, setItems] = useState<PettyCash[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editItem, setEditItem] = useState<PettyCash | null>(null); // admin edit
  const [formKey, setFormKey] = useState(0);

  usePettyCashTabAudit(activeTab);

  useEffect(() => {
    try {
      if (localStorage.getItem('pettyCashSidebarCollapsed') === 'false') setIsSidebarCollapsed(false);
    } catch {
      // ignore
    }
  }, []);

  const toggleSidebar = () => {
    const next = !isSidebarCollapsed;
    setIsSidebarCollapsed(next);
    try {
      localStorage.setItem('pettyCashSidebarCollapsed', String(next));
    } catch {
      // ignore
    }
  };

  const loadPermissions = useCallback(async () => {
    try {
      setPermissions(await getPettyCashPermissions());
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
  const canSeeRecords = visibleTabs.includes('records');

  const loadData = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      setItems(await listPettyCash());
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
    if (canSeeRecords) void loadData();
  }, [canSeeRecords, loadData]);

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

  if (isChecking) return <MainLoader message="Loading Petty Cash..." />;
  if (!isAuthenticated) return <Login onLogin={handleLogin} />;

  const sidebarProps = {
    module: 'petty-cash' as const,
    activeTab,
    onTabChange: (tab: PettyCashTabId) => {
      if (editItem) setEditItem(null);
      if (tab === 'new' && activeTab === 'new') setFormKey((k) => k + 1); // fresh form
      setActiveTab(tab);
    },
    visibleTabs,
    onRefresh: canSeeRecords ? () => void loadData(true) : undefined,
    refreshing,
    tabLabels: { records: permissions?.viewAll ? 'All Petty Cash' : 'My Petty Cash' } as Partial<Record<PettyCashTabId, string>>,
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
            <span className="ml-3 text-lg font-extrabold text-slate-800 tracking-tight">Petty Cash</span>
          </div>
        </header>

        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex flex-col">
          {!permissions ? (
            <TabLoader className="!min-h-[70vh] flex-1" />
          ) : visibleTabs.length === 0 ? (
            <NoPermission message="You don't have permission to use Petty Cash." />
          ) : (
            <>
              {activeTab === 'new' && visibleTabs.includes('new') && (
                <PettyCashForm
                  key={editItem ? `edit-${editItem.ID}` : `new-${formKey}`}
                  editItem={editItem}
                  admin={permissions.viewAll}
                  onCancelEdit={() => {
                    setEditItem(null);
                    setActiveTab('records');
                  }}
                  onSaved={(p, isEdit) => {
                    setItems((prev) => (isEdit ? prev.map((x) => (x.ID === p.ID ? p : x)) : [p, ...prev.filter((x) => x.ID !== p.ID)]));
                    setEditItem(null);
                    if (canSeeRecords) setActiveTab('records');
                  }}
                />
              )}
              {activeTab === 'records' && canSeeRecords && (
                loading && !loaded ? (
                  <TabLoader className="!min-h-[70vh] flex-1" />
                ) : loadError && !loaded ? (
                  <TabFetchError message={loadError} onRetry={() => void loadData()} isRetrying={loading} className="min-h-[60vh]" />
                ) : (
                  <PettyCashCards
                    items={items}
                    viewAll={permissions.viewAll}
                    canEditTab={visibleTabs.includes('new')} // admin: any card · employee: his open one
                    onChanged={(p) => setItems((prev) => prev.map((x) => (x.ID === p.ID ? p : x)))}
                    onEdit={(p) => {
                      setEditItem(p);
                      setActiveTab('new');
                    }}
                    currentUserName={currentUser?.name || ''}
                    onDeleted={(id) => setItems((prev) => prev.filter((p) => p.ID !== id))}
                  />
                )
              )}
              {activeTab === 'analytics' && visibleTabs.includes('analytics') && canSeeRecords && (
                loading && !loaded ? (
                  <TabLoader className="!min-h-[70vh] flex-1" />
                ) : loadError && !loaded ? (
                  <TabFetchError message={loadError} onRetry={() => void loadData()} isRetrying={loading} className="min-h-[60vh]" />
                ) : (
                  <PettyCashAnalyticsTab items={items} />
                )
              )}
              {activeTab === 'analysis' && visibleTabs.includes('analysis') && <PettyCashAnalysisTab />}
              {activeTab === 'accounts' && visibleTabs.includes('accounts') && <PettyCashAccountsTab />}
              {activeTab === 'beneficiaries' && visibleTabs.includes('beneficiaries') && <PettyCashBeneficiariesTab />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
