'use client';

import { useEffect, useMemo, useState, Suspense } from 'react';
import { Menu } from 'lucide-react';
import PaymentSidebar from './Utils/Sidebar';
import { CollectionsAnalysisProvider, useCollectionsAnalysis } from './Context/CollectionsAnalysisContext';
import TabLoader from '../Components/Loading/TabLoader';
import MainLoader from '../Components/Loading/MainLoader';
import NoData from '../Components/DataState/NoDataTab';
import TabFetchError from '../Components/DataState/TabFetchError';
import { getAllowedModuleTabIds } from '@/app/Admin/Tabs/AdminControlTab';
import { useLiveCurrentUser } from '@/app/Components/Auth/AppSessionProvider';
import NoPermission from '@/app/Components/DataState/NoPermission';

// Admin Control → 'collections-analysis': the tabs this user may open.
const COLLECTIONS_TAB_IDS = ['dashboard', 'cities', 'collections', 'salespersons', 'unpaid-customers', 'periods'] as const;

import DashboardTab from './DashboardTab/DashboardTab';
import CitiesTab from './CitiesTab/CitiesTab';
import SalespersonsTab from './SalespersonsTab/SalespersonsTab';
import CollectionsTab from './CollectionsTab/CollectionsTab';
import UnpaidCustomersTab from './UnpaidCustomersTab/UnpaidCustomersTab';
import PeriodsTab from './PeriodsTab/PeriodsTab';

function CollectionsAnalysisShell({
  activeTab,
  setActiveTab,
  isSidebarCollapsed,
  toggleSidebar,
  isMobileSidebarOpen,
  setIsMobileSidebarOpen,
  allowedTabs,
}: {
  allowedTabs: string[];
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isSidebarCollapsed: boolean;
  toggleSidebar: () => void;
  isMobileSidebarOpen: boolean;
  setIsMobileSidebarOpen: (open: boolean) => void;
}) {
  const { loading, data, error, refresh, isRefreshing } = useCollectionsAnalysis();

  const renderBody = () => {
    if (allowedTabs.length === 0) {
      return (
        <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex items-center justify-center min-h-[70vh]">
          <NoPermission message="You don't have access to any tab in this module." />
        </div>
      );
    }

    if (loading) {
      return <TabLoader className="!min-h-full flex-1" />;
    }

    if (error && (!data || data.length === 0)) {
      return (
        <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex items-center justify-center min-h-[70vh]">
          <TabFetchError message={error} onRetry={() => void refresh()} isRetrying={isRefreshing} />
        </div>
      );
    }

    if (!data || data.length === 0) {
      return (
        <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex items-center justify-center min-h-[70vh]">
          <NoData title="NO DATA FOUND" message="No payment data available. Please ensure data is uploaded in the main modules." />
        </div>
      );
    }

    return (
      <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full relative">
        {allowedTabs.includes(activeTab) && (
          <>
            {activeTab === 'dashboard' && <DashboardTab />}
            {activeTab === 'cities' && <CitiesTab />}
            {activeTab === 'salespersons' && <SalespersonsTab />}
            {activeTab === 'collections' && <CollectionsTab />}
            {activeTab === 'unpaid-customers' && <UnpaidCustomersTab />}
            {activeTab === 'periods' && <PeriodsTab />}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside
        className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 text-slate-800 fixed h-screen left-0 top-0 z-50 transition-all duration-300`}
      >
        <PaymentSidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          allowedTabs={allowedTabs}
        />
      </aside>

      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm lg:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-white border-r border-slate-200 text-slate-800 transition-transform duration-300 transform lg:hidden ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}
      >
        <PaymentSidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isCollapsed={false}
          onToggleCollapse={() => { }}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          allowedTabs={allowedTabs}
        />
      </aside>

      <div
        className={`flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}
      >
        <div className="lg:hidden p-4 flex items-center bg-white border-b border-slate-200">
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            className="p-2.5 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-all"
          >
            <Menu className="w-6 h-6" />
          </button>
          <span className="ml-3 font-bold text-slate-900 tracking-wide">Collections Analysis</span>
        </div>

        {renderBody()}
      </div>
    </div>
  );
}

function CollectionsAnalysisContent() {
  const user = useLiveCurrentUser();
  const allowedTabs = useMemo(() => getAllowedModuleTabIds(user, 'collections-analysis', COLLECTIONS_TAB_IDS), [user]);
  const [activeTab, setActiveTab] = useState('dashboard');

  // open the first allowed tab when the current one isn't allowed
  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(activeTab)) setActiveTab(allowedTabs[0]);
  }, [allowedTabs, activeTab]);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const toggleSidebar = () => {
    setIsSidebarCollapsed(!isSidebarCollapsed);
  };

  return (
    <CollectionsAnalysisProvider>
      <CollectionsAnalysisShell
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isSidebarCollapsed={isSidebarCollapsed}
        toggleSidebar={toggleSidebar}
        isMobileSidebarOpen={isMobileSidebarOpen}
        setIsMobileSidebarOpen={setIsMobileSidebarOpen}
        allowedTabs={allowedTabs}
      />
    </CollectionsAnalysisProvider>
  );
}

export default function CollectionsAnalysisPage() {
  return (
    <Suspense
      fallback={
        <MainLoader />
      }
    >
      <CollectionsAnalysisContent />
    </Suspense>
  );
}
