'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import SalesOverviewTab from './Overview/OverviewTab';
import SalesTop10Tab from './Top10/Top10Tab';
import SalesCustomersTab from './Customers/CustomersTab';
import SalesCustomerGroupsTab from './CustomerGroups/CustomerGroupsTab';
import SalesCustomersComparisonTab from './Comparison/ComparisonTab';
import SalesDailySalesTab from './DailySales/DailySalesTab';
import SalesProductsTab from './Products/ProductsTab';
import SalesCategoriesTab from './Categories/CategoriesTab';
import SalesStockAnalysisTab from './StockAnalysis/StockAnalysisTab';
import ModuleSidebar from '@/app/Components/Layout/ModuleSidebar';
import SalesTabPanel from './Shared/TabPanel';
import SalesTabLoader from './Shared/TabLoader';

import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import SalesNewListingsTab from './NewListings/NewListingsTab';
import { SalesFiltersProvider, SalesFilterButton } from './Model/SalesFilters';
import { SalesDataProvider } from '@/app/SalesAnalysis/Context/SalesDataContext';
import { SalesRawDataBridge } from '@/app/SalesAnalysis/Context/SalesRawDataBridge';
import { SalesRefreshBridge } from '@/app/SalesAnalysis/Context/SalesRefreshBridge';

import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { Menu } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { getAllowedAnalysisTabIds, isFinTab, finTabOf } from './Financial/finTabs';
import FinancialPanel from './Financial/FinancialPanel';
import FinExportButton from './Financial/FinExportButton';
import { getSalesMetadata } from '@/app/SalesAnalysis/Service/sales_core_service';
import { trackSalesTab } from '@/app/Admin/Audit/Model/SalesTabAudit';
import NoPermission from '@/app/Components/DataState/NoPermission';

export default function SalesAnalysisPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState('sales-overview');
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(new Set(['sales-overview']));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [, setLastUpdated] = useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [uniqueValues, setUniqueValues] = useState({
    areas: [] as string[],
    markets: [] as string[],
    merchandisers: [] as string[],
    salesReps: [] as string[],
    productTags: [] as string[],
    products: [] as string[],
    productCategoryByName: {} as Record<string, string>,
    customerMainNames: [] as string[],
    customerSubNames: [] as string[],
    customerTags: [] as string[],
    customerClasses: [] as string[],
    years: [] as string[]
  });
  const [, setCustomerMapping] = useState<Record<string, any>>({});
  const mainContentRef = useRef<HTMLDivElement>(null);
  const lastFinTab = useRef('fincat-overview');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  useSyncLiveUser(setCurrentUser);

  // Load sidebar collapsed state on mount
  useEffect(() => {
    const stored = localStorage.getItem('salesAnalysisSidebarCollapsed');
    if (stored === 'false') {
      setIsSidebarCollapsed(false);
    }
  }, []);

  const toggleSidebar = () => {
    const nextState = !isSidebarCollapsed;
    setIsSidebarCollapsed(nextState);
    localStorage.setItem('salesAnalysisSidebarCollapsed', String(nextState));
  };

  // Load mapping from localStorage on mount
  useEffect(() => {
    const savedMapping = localStorage.getItem('salesCustomerMapping');
    if (savedMapping) {
      try {
        setCustomerMapping(JSON.parse(savedMapping));
      } catch (e) {
        console.error('Error parsing customer mapping:', e);
      }
    }
  }, []);

  useEffect(() => {
    const savedUser = localStorage.getItem('currentUser');
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        setCurrentUser(parsed);
        setIsAuthenticated(true);
      } catch (e) {
        localStorage.removeItem('currentUser');
      } finally {
        setIsChecking(false);
      }
    } else {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated && currentUser?.id) {
      fetchData();
      setRefreshTrigger(prev => prev + 1);
    }
  }, [isAuthenticated, currentUser?.id]);

  // Enforce subtab permissions
  useEffect(() => {
    if (!currentUser) return;

    const allowedTabs = getAllowedAnalysisTabIds(currentUser);
    if (allowedTabs.length === 0) return;

    if (!allowedTabs.includes(activeTab)) {
      setActiveTab(allowedTabs[0]);
    }
  }, [currentUser, activeTab]);

  const salesUserId = useMemo(
    () => String(currentUser?.id || '').trim(),
    [currentUser?.id]
  );


  // Admins always; FULL DATA ACCESS alone does not unlock costs ('view-costs' decides)
  const showCosts = useMemo(() => {
    if (String(currentUser?.userAdmin || '').trim().toLowerCase() === 'admin') return true;
    if (currentUser?.moduleAdmins?.['sales']) return true; // admin of the Sales module
    try {
      const roleStr = currentUser?.role || '';
      if (!roleStr) return true;
      if (roleStr === 'Admin') return true;
      const perms = JSON.parse(roleStr);
      if (perms['sales-actions'] !== undefined) {
        return perms['sales-actions'].includes('view-costs');
      }
    } catch (e) { }
    return true; // default to true
  }, [currentUser]);

  // Reset scroll position and track visited tabs when tab changes
  useEffect(() => {
    setVisitedTabs(prev => new Set([...prev, activeTab]));
    if (!currentUser || getAllowedAnalysisTabIds(currentUser).includes(activeTab)) trackSalesTab(activeTab);
    if (mainContentRef.current) {
      mainContentRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  const handleLogin = (user: any) => {
    setIsAuthenticated(true);
    setCurrentUser(user);
    localStorage.setItem('currentUser', JSON.stringify(user));
  };

  const fetchData = async () => {
    try {
      setLoading(true);

      const userId = salesUserId;

      if (!userId) {
        setLoading(false);
        return;
      }

      const result = await getSalesMetadata(userId, false);

      setUniqueValues(result.uniqueValues);
      setLastUpdated(result.lastUpdated);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      console.error('Error fetching sales metadata:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    if (!salesUserId) return;
    try {
      toast.loading('Refreshing sales data...', { id: 'sales_refresh' });
      const result = await getSalesMetadata(salesUserId, true);
      setUniqueValues(result.uniqueValues);
      setLastUpdated(result.lastUpdated);
      setRefreshTrigger(prev => prev + 1);
      toast.success('Data refreshed successfully');
    } catch (err) {
      console.error('Error refreshing data:', err);
      toast.error('Failed to refresh data');
    } finally {
      toast.dismiss('sales_refresh');
    }
  };

  const allowedTabs = getAllowedAnalysisTabIds(currentUser);
  const hasSalesTabs = allowedTabs.some((id) => !isFinTab(id));
  if (isFinTab(activeTab)) lastFinTab.current = activeTab;

  const renderTabContent = () => {
    if (!salesUserId) {
      return <SalesTabLoader />;
    }

    if (loading) {
      return <SalesTabLoader />;
    }

    if (error) {
      return (
        <TabFetchError
          message={error}
          onRetry={() => fetchData()}
          isRetrying={loading}
          className="min-h-screen"
        />
      );
    }

    if (!allowedTabs.includes(activeTab)) {
      return <NoPermission message="You don't have permission to view this section." />;
    }

    return (
      <div className="relative w-full space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        {hasSalesTabs && (
          <>
        <SalesTabPanel tabId="sales-overview" activeTab={activeTab} isVisited={visitedTabs.has('sales-overview')}>
          <SalesOverviewTab userId={salesUserId} showCosts={showCosts} />
        </SalesTabPanel>
        <SalesTabPanel tabId="sales-top10" activeTab={activeTab} isVisited={visitedTabs.has('sales-top10')}>
          <SalesTop10Tab userId={salesUserId} />
        </SalesTabPanel>
        <SalesTabPanel tabId="sales-customers" activeTab={activeTab} isVisited={visitedTabs.has('sales-customers')}>
          <SalesCustomersTab userId={salesUserId} showCosts={showCosts} />
        </SalesTabPanel>
        <SalesTabPanel tabId="sales-customer-groups" activeTab={activeTab} isVisited={visitedTabs.has('sales-customer-groups')}>
          <SalesCustomerGroupsTab userId={salesUserId} />
        </SalesTabPanel>
        <SalesTabPanel tabId="sales-customers-comparison" activeTab={activeTab} isVisited={visitedTabs.has('sales-customers-comparison')}>
          <SalesCustomersComparisonTab userId={salesUserId} />
        </SalesTabPanel>
        
        <SalesTabPanel tabId="sales-daily-sales" activeTab={activeTab} isVisited={visitedTabs.has('sales-daily-sales')}>
          <SalesDailySalesTab userId={salesUserId} showCosts={showCosts} />
        </SalesTabPanel>
        <SalesTabPanel tabId="sales-products" activeTab={activeTab} isVisited={visitedTabs.has('sales-products')}>
          <SalesProductsTab userId={salesUserId} showCosts={showCosts} />
        </SalesTabPanel>
        <SalesTabPanel tabId="sales-new-listings" activeTab={activeTab} isVisited={visitedTabs.has('sales-new-listings')}>
          <SalesNewListingsTab userId={salesUserId} />
        </SalesTabPanel>
        <SalesTabPanel tabId="sales-categories" activeTab={activeTab} isVisited={visitedTabs.has('sales-categories')}>
          <SalesCategoriesTab userId={salesUserId} />
        </SalesTabPanel>
        <SalesTabPanel tabId="sales-download-form" activeTab={activeTab} isVisited={visitedTabs.has('sales-download-form')}>
          <SalesStockAnalysisTab userId={salesUserId} showCosts={showCosts} />
        </SalesTabPanel>
          </>
        )}
        {/* one panel for all financial tabs: hidden (and not fetching) while a sales tab is open */}
        <SalesTabPanel
          tabId={isFinTab(activeTab) ? activeTab : 'fincat'}
          activeTab={activeTab}
          isVisited={[...visitedTabs].some(isFinTab)}
        >
          <FinancialPanel userId={salesUserId} showCosts={showCosts} tab={finTabOf(isFinTab(activeTab) ? activeTab : lastFinTab.current)} />
        </SalesTabPanel>
      </div>
    );
  };

  if (isChecking) {
    return <MainLoader />;
  }

  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} />;
  }

  const sidebarProps = {
    module: 'sales-analysis' as const,
    activeTab,
    onTabChange: setActiveTab,
    visibleTabs: allowedTabs,
    footer: isFinTab(activeTab) ? <FinExportButton userId={salesUserId} showCosts={showCosts} currentUser={currentUser} /> : undefined,
    filterNode: <SalesFilterButton fixedSize />,
    onRefresh: handleRefresh,
    showRefresh: true,
  };

  return (
    <SalesFiltersProvider uniqueValues={uniqueValues} activeTab={activeTab}>
      <SalesDataProvider initialVersion={refreshTrigger}>
        <SalesRefreshBridge refreshTrigger={refreshTrigger}>
          <SalesRawDataBridge userId={salesUserId}>
      <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
        {/* Sidebar - Desktop */}
        <aside className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 text-slate-800 fixed h-screen left-0 top-0 z-50 transition-all duration-300`}>
          <ModuleSidebar {...sidebarProps} isCollapsed={isSidebarCollapsed} onToggleCollapse={toggleSidebar} />
        </aside>

        {/* Mobile Sidebar Overlay */}
        {isMobileSidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
        )}

        {/* Mobile Sidebar */}
        <aside className={`fixed inset-y-0 left-0 z-50 w-72 bg-white text-slate-800 transition-transform duration-300 transform lg:hidden ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}>
          <ModuleSidebar {...sidebarProps} isCollapsed={false} onToggleCollapse={() => { }} onCloseMobile={() => setIsMobileSidebarOpen(false)} />
        </aside>

        {/* Main Content Area */}
        <div className={`flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}>
          <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200 shadow-sm lg:hidden">
            <div className="px-4 py-3 flex items-center">
              <button type="button" onClick={() => setIsMobileSidebarOpen(true)} aria-label="Open Sidebar" className="p-2.5 text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-all">
                <Menu className="w-6 h-6" />
              </button>
              <span className="ml-3 text-lg font-extrabold text-slate-800 tracking-tight">Sales Analysis</span>
            </div>
          </header>

          {/* Main Content */}
          <main ref={mainContentRef} className="flex-1 w-full max-w-[98%] mx-auto px-4 sm:px-6 lg:px-8 py-8">
            {renderTabContent()}
          </main>
        </div>

    </div>
          </SalesRawDataBridge>
        </SalesRefreshBridge>
      </SalesDataProvider>
    </SalesFiltersProvider>
  );
}

