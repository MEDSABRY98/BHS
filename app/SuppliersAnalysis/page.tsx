'use client';

import { useEffect, useMemo, useState, Suspense } from 'react';
import { Menu } from 'lucide-react';
import SuppliersSidebar from './Utils/Sidebar';
import SuppliersTab from './SuppliersTab/SuppliersTab';
import AgingTab from './AgingTab/AgingTab';
import AnalyticsTab from './AnalyticsTab/AnalyticsTab';
import SupplierClearanceTab from './SupplierClearance/SupplierClearanceTab';
import SupplierPaymentTab from './SupplierPayment/SupplierPaymentTab';
import SupplierReconcileTab from './SupplierReconcile/SupplierReconcileTab';
import MonthsTab from './MonthsTab/MonthsTab';
import MakeStatementTab from './MakeStatementTab/MakeStatementTab';
import { SuppliersDataProvider, useSuppliersData } from './Context/SuppliersDataContext';
import TabLoader from '../Components/Loading/TabLoader';
import MainLoader from '../Components/Loading/MainLoader';
import NoData from '../Components/DataState/NoDataTab';
import TabFetchError from '../Components/DataState/TabFetchError';
import { getAllowedModuleTabIds } from '@/app/Admin/Tabs/AdminControlTab';
import { useLiveCurrentUser } from '@/app/Components/Auth/AppSessionProvider';
import NoPermission from '@/app/Components/DataState/NoPermission';

// Admin Control → 'suppliers-analysis': the tabs this user may open.
const SUPPLIERS_TAB_IDS = ['suppliers', 'analytics', 'months', 'aging', 'supplier-clearance', 'supplier-clearance-archive', 'supplier-payment', 'supplier-payment-archive', 'supplier-reconcile', 'supplier-reconcile-archive', 'make-statement'] as const;
// the tabs that are forms: they don't need the suppliers data
const FORM_TABS = SUPPLIERS_TAB_IDS.filter((id) => id.startsWith('supplier-')) as string[];
// 'supplier-payment-archive' → the form 'supplier-payment', its Archive tab
const formOf = (tab: string) => tab.replace(/-archive$/, '');
const shellTabOf = (tab: string): 'new' | 'archive' => (tab.endsWith('-archive') ? 'archive' : 'new');

function SuppliersPageShell({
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
  const { loading, suppliers, error, refresh } = useSuppliersData();
  // the form moved itself between New and Archive (e.g. Edit): the sidebar follows
  const onFormTab = (form: string) => (t: string) => setActiveTab(t === 'archive' ? `${form}-archive` : form);

  const renderBody = () => {
    if (allowedTabs.length === 0) {
      return (
        <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex items-center justify-center min-h-[70vh]">
          <NoPermission message="You don't have access to any tab in this module." />
        </div>
      );
    }

    // works from an uploaded file only: no suppliers data needed
    if (activeTab === 'make-statement' && allowedTabs.includes(activeTab)) {
      return (
        <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full relative">
          <MakeStatementTab />
        </div>
      );
    }

    if (FORM_TABS.includes(activeTab) && allowedTabs.includes(activeTab)) {
      return (
        <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full relative">
          {formOf(activeTab) === 'supplier-clearance' && <SupplierClearanceTab key="supplier-clearance" tab={shellTabOf(activeTab)} onTab={onFormTab('supplier-clearance')} />}
          {formOf(activeTab) === 'supplier-payment' && <SupplierPaymentTab key="supplier-payment" tab={shellTabOf(activeTab)} onTab={onFormTab('supplier-payment')} />}
          {formOf(activeTab) === 'supplier-reconcile' && <SupplierReconcileTab key="supplier-reconcile" tab={shellTabOf(activeTab)} onTab={onFormTab('supplier-reconcile')} />}
        </div>
      );
    }

    if (loading) {
      return <TabLoader className="!min-h-full flex-1" />;
    }

    if (error) {
      return (
        <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex items-center justify-center min-h-[70vh]">
          <TabFetchError message={error} onRetry={() => void refresh()} isRetrying={loading} />
        </div>
      );
    }

    if (!suppliers || suppliers.length === 0) {
      return (
        <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex items-center justify-center min-h-[70vh]">
          <NoData title="NO DATA FOUND" message="No suppliers data available. Please ensure data is uploaded in the main modules." />
        </div>
      );
    }

    return (
      <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full relative">
        {activeTab === 'suppliers' && allowedTabs.includes('suppliers') && <SuppliersTab />}
        {activeTab === 'analytics' && allowedTabs.includes('analytics') && <AnalyticsTab />}
        {activeTab === 'aging' && allowedTabs.includes('aging') && <AgingTab />}
        {activeTab === 'months' && allowedTabs.includes('months') && <MonthsTab />}
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside
        className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 text-slate-800 fixed h-screen left-0 top-0 z-50 transition-all duration-300`}
      >
        <SuppliersSidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          allowedTabs={allowedTabs}
          onRefresh={() => void refresh()}
          isRefreshing={loading}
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
        <SuppliersSidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isCollapsed={false}
          onToggleCollapse={() => { }}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          allowedTabs={allowedTabs}
          onRefresh={() => void refresh()}
          isRefreshing={loading}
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
          <span className="ml-3 font-bold text-slate-900 tracking-wide">Suppliers Analysis</span>
        </div>

        {renderBody()}
      </div>
    </div>
  );
}

function SuppliersPageContent() {
  const user = useLiveCurrentUser();
  const allowedTabs = useMemo(() => getAllowedModuleTabIds(user, 'suppliers-analysis', SUPPLIERS_TAB_IDS), [user]);
  const [activeTab, setActiveTab] = useState('suppliers');

  // old links (/Forms/SupplierPayment …) arrive as ?tab=<id>
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t && (SUPPLIERS_TAB_IDS as readonly string[]).includes(t)) setActiveTab(t);
  }, []);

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
    <SuppliersDataProvider>
      <SuppliersPageShell
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isSidebarCollapsed={isSidebarCollapsed}
        toggleSidebar={toggleSidebar}
        isMobileSidebarOpen={isMobileSidebarOpen}
        setIsMobileSidebarOpen={setIsMobileSidebarOpen}
        allowedTabs={allowedTabs}
      />
    </SuppliersDataProvider>
  );
}

export default function SuppliersPage() {
  return (
    <Suspense
      fallback={
        <MainLoader />
      }
    >
      <SuppliersPageContent />
    </Suspense>
  );
}
