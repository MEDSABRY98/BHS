'use client';

// Cash Flow — what is expected to come in and go out, by month:
//   • Forecast Cash In & Out (both, side by side)   • Actual (what was really collected and paid)   • Expected Collections (customers)   • Expected Payments (suppliers)
// Which tabs a user sees: Admin Control → Cash Flow (the tab ids are in Utils/CashFlowTabs.ts).

import { Suspense, useEffect, useMemo, useState } from 'react';
import { Menu } from 'lucide-react';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { restoreSessionUser } from '@/app/Components/Auth/sessionClient';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import { useModuleTabAudit } from '@/app/Admin/Audit/useModuleTabAudit';
import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import { CashFlowProvider, useCashFlow, type CashFlowTab } from './Context/CashFlowContext';
import CashFlowSidebar from './Utils/Sidebar';
import FiltersModal from './Utils/FiltersModal';
import { CASH_FLOW_SYSTEM_ID, CASH_FLOW_TABS } from './Utils/CashFlowTabs';
import ExpectedCollectionsTab from './ExpectedCollectionsTab/ExpectedCollectionsTab';
import ExpectedPaymentsTab from './ExpectedPaymentsTab/ExpectedPaymentsTab';
import ForecastTab from './ForecastTab/ForecastTab';
import ExpensesTab from './ExpensesTab/ExpensesTab';
import ActualTab from './ActualTab/ActualTab';
import NoPermission from '@/app/Components/DataState/NoPermission';

/** The tabs this user may open (role JSON: perms['expected-cash'] = the allowed tab ids). */
function allowedTabs(user: any): CashFlowTab[] {
  const all = CASH_FLOW_TABS.map((t) => t.id);
  if (isAdminRole(user)) return all;
  const raw = String(user?.role || '').trim();
  if (!raw) return all;
  try {
    const perms = JSON.parse(raw);
    if (Array.isArray(perms.systems) && !perms.systems.includes(CASH_FLOW_SYSTEM_ID)) return [];
    const list = perms[CASH_FLOW_SYSTEM_ID];
    return Array.isArray(list) ? all.filter((id) => list.includes(id)) : all;
  } catch {
    return all;
  }
}

function Shell({ visibleTabs }: { visibleTabs: CashFlowTab[] }) {
  const { collections, payments, ensure, refresh, selectedTags, selectedClasses, selectedCities, sourceFrom, sourceTo } = useCashFlow();
  const [activeTab, setActiveTab] = useState<CashFlowTab>(visibleTabs[0]);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [expensesReload, setExpensesReload] = useState(0);

  const tabTitle = CASH_FLOW_TABS.find((t) => t.id === activeTab)?.label || 'Cash Flow';
  useModuleTabAudit(`Cash Flow · ${tabTitle}`);

  useEffect(() => {
    try {
      if (localStorage.getItem('cashFlowSidebarCollapsed') === 'false') setIsSidebarCollapsed(false);
    } catch {
      // ignore
    }
  }, []);
  const toggleSidebar = () => {
    const next = !isSidebarCollapsed;
    setIsSidebarCollapsed(next);
    try {
      localStorage.setItem('cashFlowSidebarCollapsed', String(next));
    } catch {
      // ignore
    }
  };

  // everything loads once, as soon as the module opens; switching tabs afterwards never reloads
  useEffect(() => {
    visibleTabs.forEach((t) => ensure(t));
  }, [visibleTabs, ensure]);

  const collectionsHasRows = collections.data.length > 0;
  const paymentsHasRows = payments.suppliers.length > 0 || payments.transactions.length > 0;

  // load state of a tab; the summary waits for both datasets, an error in either shows the error
  const stateOf = (tab: CashFlowTab) =>
    tab === 'collections'
      ? collections
      : tab === 'payments'
        ? payments
        : {
            status: (collections.status === 'error' || payments.status === 'error' ? 'error' : collections.status === 'ready' && payments.status === 'ready' ? 'ready' : 'loading') as typeof collections.status,
            error: collections.error || payments.error,
            refreshing: collections.refreshing || payments.refreshing,
          };
  const hasRowsOf = (tab: CashFlowTab) => (tab === 'collections' ? collectionsHasRows : tab === 'payments' ? paymentsHasRows : collectionsHasRows || paymentsHasRows);

  const state = stateOf(activeTab);
  const filtersActive = !!sourceFrom || !!sourceTo || ((activeTab === 'summary' || activeTab === 'actual' || activeTab === 'collections') && (selectedTags.length > 0 || selectedClasses.length > 0 || selectedCities.length > 0));

  const tabContent = (tab: CashFlowTab) => {
    // the expenses tab has its own data, so it skips the collections / payments loading
    if (tab === 'expenses') return <ExpensesTab reloadKey={expensesReload} />;
    const st = stateOf(tab);
    if (st.status === 'idle' || st.status === 'loading') return <TabLoader className="!min-h-full flex-1" />;
    if (st.status === 'error') {
      return (
        <div className="flex-1 flex items-center justify-center min-h-[70vh]">
          <TabFetchError message={st.error || 'Could not load the data'} onRetry={() => void refresh(tab)} isRetrying={st.refreshing} />
        </div>
      );
    }
    if (!hasRowsOf(tab)) {
      return (
        <div className="flex-1 flex items-center justify-center min-h-[70vh]">
          <NoData title="NO DATA FOUND" message="No data available. Please ensure data is uploaded in the main modules." />
        </div>
      );
    }
    return (
      <>
        {tab === 'summary' && <ForecastTab active={activeTab === 'summary'} reloadKey={expensesReload} />}
        {tab === 'actual' && <ActualTab active={activeTab === 'actual'} reloadKey={expensesReload} />}
        {tab === 'collections' && <ExpectedCollectionsTab />}
        {tab === 'payments' && <ExpectedPaymentsTab />}
      </>
    );
  };

  // every tab stays mounted (hidden when not active), so it keeps its data and its place
  const body = () =>
    visibleTabs.map((t) => (
      <div key={t} className={t === activeTab ? 'flex-1 flex flex-col' : 'hidden'}>
        {tabContent(t)}
      </div>
    ));

  const sidebarProps = {
    activeTab,
    onTabChange: setActiveTab,
    visibleTabs,
    onRefresh: () => (activeTab === 'expenses' ? setExpensesReload((k) => k + 1) : void refresh(activeTab)),
    refreshing: state.refreshing,
    onOpenFilters: () => setFiltersOpen(true),
    filtersActive,
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 text-slate-800 fixed h-screen left-0 top-0 z-50 transition-all duration-300`}>
        <CashFlowSidebar {...sidebarProps} isCollapsed={isSidebarCollapsed} onToggleCollapse={toggleSidebar} />
      </aside>

      {isMobileSidebarOpen && <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm lg:hidden" onClick={() => setIsMobileSidebarOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 w-72 bg-white border-r border-slate-200 text-slate-800 transition-transform duration-300 transform lg:hidden ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}>
        <CashFlowSidebar {...sidebarProps} isCollapsed={false} onToggleCollapse={() => {}} onCloseMobile={() => setIsMobileSidebarOpen(false)} />
      </aside>

      <div className={`flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}>
        <div className="lg:hidden p-4 flex items-center bg-white border-b border-slate-200">
          <button type="button" onClick={() => setIsMobileSidebarOpen(true)} className="p-2.5 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-all">
            <Menu className="w-6 h-6" />
          </button>
          <span className="ml-3 font-bold text-slate-900 tracking-wide">Cash Flow</span>
        </div>

        <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full relative flex flex-col">{body()}</div>
      </div>

      {filtersOpen && <FiltersModal onClose={() => setFiltersOpen(false)} showCustomerFilters={activeTab === 'summary' || activeTab === 'actual' || activeTab === 'collections'} />}
    </div>
  );
}

function CashFlowContent() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);

  useEffect(() => {
    (async () => {
      try {
        const user = await restoreSessionUser();
        if (user) {
          setCurrentUser(user);
          setIsAuthenticated(true);
        }
      } catch (error) {
        console.error('Error validating user:', error);
      } finally {
        setIsChecking(false);
      }
    })();
  }, []);

  const visibleTabs = useMemo(() => allowedTabs(currentUser), [currentUser]);

  if (isChecking) return <MainLoader message="Loading Cash Flow..." />;
  if (!isAuthenticated) {
    return (
      <Login
        onLogin={(user: any) => {
          setCurrentUser(user);
          setIsAuthenticated(true);
          localStorage.setItem('currentUser', JSON.stringify(user));
        }}
      />
    );
  }
  if (visibleTabs.length === 0) {
    return <NoPermission message="You don't have permission to use Cash Flow." fullScreen />;
  }

  return (
    <CashFlowProvider>
      {/* key: if the allowed tabs change while open, start again on the first allowed tab */}
      <Shell key={visibleTabs.join(',')} visibleTabs={visibleTabs} />
    </CashFlowProvider>
  );
}

export default function CashFlowPage() {
  return (
    <Suspense fallback={<MainLoader />}>
      <CashFlowContent />
    </Suspense>
  );
}
