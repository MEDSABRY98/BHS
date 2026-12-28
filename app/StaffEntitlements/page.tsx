'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FileSpreadsheet, Loader2, Menu } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { SIDEBAR_ICON_BTN, SidebarFilterButton } from '@/app/Components/Layout/SidebarFooter';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { restoreSessionUser } from '@/app/Components/Auth/sessionClient';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import ModuleSidebar from '@/app/Components/Layout/ModuleSidebar';
import SummaryTab, { usePeriod, type ExportFn } from './Tabs/SummaryTab';
import AccrualTab from './Tabs/AccrualTab';
import EmployeesTab from './Tabs/EmployeesTab';
import FiltersPanel from './Utils/FiltersPanel';
import { getStaffEntData, getStaffEntPermissions } from './Service/StaffEntitlementsService';
import { DEFAULT_SETTINGS, type Dept, type StaffEntData, type StaffEntPermissions, type StaffEntTabId } from './Utils/StaffEntitlementsTypes';
import NoPermission from '@/app/Components/DataState/NoPermission';

const NO_ACCESS: StaffEntPermissions = { tabs: [], admin: false };

export default function StaffEntitlementsPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);

  const [permissions, setPermissions] = useState<StaffEntPermissions | null>(null);
  const [activeTab, setActiveTab] = useState<StaffEntTabId>('summary');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [data, setData] = useState<StaffEntData | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const exportRef = useRef<ExportFn>(null);
  const [exporting, setExporting] = useState(false);
  const empty = { employees: [], settings: DEFAULT_SETTINGS, breaksReady: true };
  const period = usePeriod(data ?? empty);
  const accrualPeriod = usePeriod(data ?? empty, 3); // Accrual opens on the last 3 months
  const [dept, setDept] = useState<Dept | 'All'>('All');
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem('staffEntSidebarCollapsed') === 'false') setIsSidebarCollapsed(false);
    } catch {
      // ignore
    }
  }, []);

  const toggleSidebar = () => {
    const next = !isSidebarCollapsed;
    setIsSidebarCollapsed(next);
    try {
      localStorage.setItem('staffEntSidebarCollapsed', String(next));
    } catch {
      // ignore
    }
  };

  const loadPermissions = useCallback(async () => {
    try {
      setPermissions(await getStaffEntPermissions());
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

  const loadData = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      setData(await getStaffEntData());
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message || 'Could not load the data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (visibleTabs.length) void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTabs.join(','), loadData]);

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

  if (isChecking) return <MainLoader message="Loading Staff Entitlements..." />;
  if (!isAuthenticated) return <Login onLogin={handleLogin} />;

  const exportExcel = async () => {
    if (!exportRef.current || exporting) return;
    setExporting(true);
    try {
      await exportRef.current();
    } catch (e: any) {
      toast.error(e?.message || 'Could not export.');
    } finally {
      setExporting(false);
    }
  };

  const sidebarProps = {
    module: 'staff-entitlements' as const,
    showRefresh: true,
    activeTab,
    onTabChange: setActiveTab,
    visibleTabs,
    onRefresh: visibleTabs.length ? () => void loadData(true) : undefined,
    refreshing,
    footer: (
      <>
        {activeTab !== 'employees' && (
          <SidebarFilterButton
            onClick={() => {
              setFiltersOpen(true);
              setIsMobileSidebarOpen(false);
            }}
            active={activeTab === 'summary' ? !period.isDefault : !accrualPeriod.isDefault || dept !== 'All'}
          />
        )}
      <button type="button" onClick={exportExcel} disabled={!data || exporting} className={SIDEBAR_ICON_BTN} title="Export this tab to Excel">
        {exporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileSpreadsheet className="w-5 h-5" />}
      </button>
      </>
    ),
  };
  const reload = () => loadData(true);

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
            <span className="ml-3 text-lg font-extrabold text-slate-800 tracking-tight">Staff Entitlements</span>
          </div>
        </header>

        <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex flex-col">
          {!permissions || (loading && !data) ? (
            <TabLoader className="!min-h-[70vh] flex-1" />
          ) : visibleTabs.length === 0 ? (
            <NoPermission message="You don't have permission to use Staff Entitlements." />
          ) : loadError && !data ? (
            <TabFetchError message={loadError} onRetry={() => void loadData()} isRetrying={loading} className="min-h-[60vh]" />
          ) : data ? (
            <>
              {activeTab === 'summary' && visibleTabs.includes('summary') && <SummaryTab data={data} period={period} exportRef={exportRef} />}
              {activeTab === 'accrual' && visibleTabs.includes('accrual') && <AccrualTab data={data} period={accrualPeriod} dept={dept} exportRef={exportRef} />}
              {activeTab === 'employees' && visibleTabs.includes('employees') && <EmployeesTab data={data} onChanged={reload} exportRef={exportRef} />}
            </>
          ) : null}
        </div>
        <FiltersPanel
          open={filtersOpen && activeTab !== 'employees'}
          onClose={() => setFiltersOpen(false)}
          period={activeTab === 'summary' ? period : accrualPeriod}
          showDept={activeTab === 'accrual'}
          dept={dept}
          setDept={setDept}
        />
      </div>
    </div>
  );
}
