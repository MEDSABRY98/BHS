'use client';

import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { Menu } from 'lucide-react';
import { useLiveCurrentUser } from '../Components/Auth/AppSessionProvider';
import TabLoader from '../Components/Loading/TabLoader';
import MainLoader from '../Components/Loading/MainLoader';
import TabFetchError from '../Components/DataState/TabFetchError';
import { RoiProvider, UseRoi } from './Context/RoiContext';
import ModuleSidebar, { SIDEBAR_MODULES } from '@/app/Components/Layout/ModuleSidebar';
import OverviewTab from './Overview/OverviewTab';
import SalespersonsTab from './Salespersons/SalespersonsTab';
import CustomersTab from './Customers/CustomersTab';
import MonthsTab from './Months/MonthsTab';
import RecordsTab from './Records/RecordsTab';

type RoiTabId = 'overview' | 'records' | 'salespersons' | 'customers' | 'months';

const ALL_TABS: RoiTabId[] = ['overview', 'records', 'salespersons', 'customers', 'months'];

/** Tabs allowed by Admin Control ('roi' sub tabs); no list = all tabs. */
function AllowedTabs(user: any): RoiTabId[] {
  try {
    if (isAdminRole(user, 'roi')) return ALL_TABS;
    const roleStr = String(user?.role || '').trim();
    if (!roleStr || roleStr === 'Admin') return ALL_TABS;
    const perms = JSON.parse(roleStr);
    const list = perms?.['roi'];
    if (Array.isArray(list) && list.length > 0) {
      const allowed = ALL_TABS.filter((t) => list.includes(t));
      return allowed.length ? allowed : ALL_TABS;
    }
  } catch {
    // full access by default
  }
  return ALL_TABS;
}

function RoiShell() {
  const user = useLiveCurrentUser();
  const allowedTabs = useMemo(() => AllowedTabs(user), [user]);
  const [activeTab, setActiveTab] = useState<RoiTabId>(allowedTabs[0]);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const { data, loading, error, refresh, isRefreshing, editEntries } = UseRoi();
  // the Overview tab puts its Save icon next to the page title (createPortal into this slot)
  const [actionsEl, setActionsEl] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!allowedTabs.includes(activeTab)) setActiveTab(allowedTabs[0]);
  }, [allowedTabs, activeTab]);

  // the pencil on any card opens its supports in the Overview input screen, in edit mode
  useEffect(() => {
    if (editEntries && allowedTabs.includes('overview')) setActiveTab('overview');
  }, [editEntries, allowedTabs]);

  const renderBody = () => {
    if (error && !data) return <TabFetchError message={error} onRetry={() => void refresh()} />;
    if (!data) return null;
    if (activeTab === 'customers') return <CustomersTab />;
    if (activeTab === 'months') return <MonthsTab />;
    if (activeTab === 'records') return <RecordsTab actionsEl={actionsEl} />;
    if (activeTab === 'salespersons') return <SalespersonsTab />;
    return <OverviewTab actionsEl={actionsEl} />;
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside
        className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 fixed h-screen left-0 top-0 z-50 transition-all duration-300`}
      >
        <ModuleSidebar
          module="roi"
          onRefresh={() => void refresh()}
          refreshing={isRefreshing}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          visibleTabs={allowedTabs}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((v) => !v)}
        />
      </aside>

      {isMobileSidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm lg:hidden" onClick={() => setIsMobileSidebarOpen(false)} />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-white border-r border-slate-200 transition-transform duration-300 transform lg:hidden ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}
      >
        <ModuleSidebar
          module="roi"
          onRefresh={() => void refresh()}
          refreshing={isRefreshing}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          visibleTabs={allowedTabs}
          isCollapsed={false}
          onToggleCollapse={() => {}}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
        />
      </aside>

      <div className={`flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}>
        <div className="lg:hidden p-4 flex items-center bg-white border-b border-slate-200">
          <button type="button" onClick={() => setIsMobileSidebarOpen(true)} className="p-2.5 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100">
            <Menu className="w-6 h-6" />
          </button>
          <span className="ml-3 font-bold text-slate-900 tracking-wide">ROI</span>
        </div>

        {loading && !(error && !data) ? (
          <TabLoader className="!min-h-full flex-1" />
        ) : (
          <div className="max-w-[92%] 2xl:max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 space-y-6">
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                {SIDEBAR_MODULES.roi.tabs.find((t) => t.id === activeTab)?.label}
              </h2>
              <div ref={setActionsEl} className="flex items-center gap-2" />
            </div>
            {renderBody()}
          </div>
        )}
      </div>
    </div>
  );
}

export default function RoiPage() {
  return (
    <Suspense fallback={<MainLoader />}>
      <RoiProvider>
        <RoiShell />
      </RoiProvider>
    </Suspense>
  );
}
