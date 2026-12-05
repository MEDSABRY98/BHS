'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import FinSalesSidebar from './Utils/Sidebar';
import { FinSalesProvider, useFinSales } from './Context/FinSalesContext';
import { getAllowedFinSalesTabIds } from './Utils/FinSalesTabAccess';
import { getFinSalesCustomers, getFinSalesProducts, getFinSalesSalespersons } from './Service/FinancialSalesService';
import { buildInsights } from './Utils/FinSalesInsightsBuilder';
import OverviewTab from './Tabs/Overview/OverviewTab';
import CategoriesTab from './Tabs/Categories/CategoriesTab';
import ProfitabilityTab from './Tabs/Profitability/ProfitabilityTab';
import ProductsTab from './Tabs/Products/ProductsTab';
import SalespersonsTab from './Tabs/Salespersons/SalespersonsTab';
import CustomersTab from './Tabs/Customers/CustomersTab';
import TrendsTab from './Tabs/Trends/TrendsTab';
import LeakageTab from './Tabs/Leakage/LeakageTab';
import ExpensesTab from './Tabs/Expenses/ExpensesTab';

import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import { SalesFiltersProvider } from '@/app/SalesAnalysis/Model/SalesFilters';
import { SalesDataProvider } from '@/app/SalesAnalysis/Context/SalesDataContext';
import { SalesRawDataBridge } from '@/app/SalesAnalysis/Context/SalesRawDataBridge';
import { SalesRefreshBridge } from '@/app/SalesAnalysis/Context/SalesRefreshBridge';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { toast } from '@/app/Components/Notification';
import { getSalesMetadata } from '@/app/SalesAnalysis/Service/sales_core_service';
import { logoutEverywhere } from '@/app/Components/Auth/sessionClient';

function Shell({ activeTab, setActiveTab, currentUser, lastUpdated, onRefresh, isSidebarCollapsed, toggleSidebar, isMobileOpen, setIsMobileOpen }: {
  activeTab: string; setActiveTab: (t: string) => void; currentUser: any; lastUpdated: string | null; onRefresh: () => void;
  isSidebarCollapsed: boolean; toggleSidebar: () => void; isMobileOpen: boolean; setIsMobileOpen: (v: boolean) => void;
}) {
  const { cats, loading, error, reload, userId, showCosts, filters } = useFinSales();
  const [exporting, setExporting] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);
  useEffect(() => { mainRef.current?.scrollTo?.(0, 0); }, [activeTab]);

  const allowed = getAllowedFinSalesTabIds(currentUser);
  const body = () => {
    if (loading) return <TabLoader className="!min-h-full flex-1" />;
    if (error && !cats.length) return <div className="flex-1 flex items-center justify-center min-h-[70vh]"><TabFetchError message={error} onRetry={reload} isRetrying={false} /></div>;
    if (!cats.length) return <div className="flex-1 flex items-center justify-center min-h-[70vh]"><NoData title="NO DATA FOUND" message="No sales data for the current filters." /></div>;
    if (!allowed.includes(activeTab as any)) return <div className="p-20 text-center text-slate-400 font-bold">You don&apos;t have permission to view this section.</div>;
    return (
      <>
        {activeTab === 'overview' && <OverviewTab />}
        {activeTab === 'categories' && <CategoriesTab />}
        {activeTab === 'profitability' && <ProfitabilityTab />}
        {activeTab === 'products' && <ProductsTab />}
        {activeTab === 'salespersons' && <SalespersonsTab />}
        {activeTab === 'customers' && <CustomersTab />}
        {activeTab === 'trends' && <TrendsTab />}
        {activeTab === 'leakage' && <LeakageTab />}
        {activeTab === 'expenses' && <ExpensesTab />}
      </>
    );
  };

  const handleExportReport = async () => {
    if (exporting) return;
    if (!cats.length) { toast.error('No data to export'); return; }
    setExporting(true);
    toast.loading('Building financial report...', { id: 'fincat_report' });
    try {
      const [sp, cu, pr] = await Promise.all([getFinSalesSalespersons(userId, filters), getFinSalesCustomers(userId, filters), getFinSalesProducts(userId, filters)]);
      const { exportFinSalesReport } = await import('./Utils/FinSalesReportPdf');
      await exportFinSalesReport({
        cats, showCosts, filters, insights: buildInsights(cats, showCosts),
        salespersons: sp as any[], customers: cu as any[], products: pr as any[],
        generatedBy: String(currentUser?.name || currentUser?.username || ''),
      });
      toast.success('Report exported');
    } catch (e) { console.error(e); toast.error('Failed to export report'); }
    finally { toast.dismiss('fincat_report'); setExporting(false); }
  };

  const sidebarProps = { activeTab, onTabChange: setActiveTab, currentUser, lastUpdated, onRefresh, onExportReport: handleExportReport, exporting };
  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 shadow-2xl fixed h-screen left-0 top-0 z-50 transition-all duration-300`}>
        <FinSalesSidebar {...sidebarProps} isCollapsed={isSidebarCollapsed} onToggleCollapse={toggleSidebar} />
      </aside>
      {isMobileOpen && <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm lg:hidden" onClick={() => setIsMobileOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 w-72 bg-white border-r border-slate-200 transition-transform duration-300 transform lg:hidden ${isMobileOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}>
        <FinSalesSidebar {...sidebarProps} isCollapsed={false} onToggleCollapse={() => { }} onCloseMobile={() => setIsMobileOpen(false)} />
      </aside>
      <div ref={mainRef} className={`flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}>
        <div className="lg:hidden p-4 flex items-center bg-white border-b border-slate-200">
          <button type="button" onClick={() => setIsMobileOpen(true)} className="p-2.5 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100"><Menu className="w-6 h-6" /></button>
          <span className="ml-3 font-bold text-slate-900 tracking-wide">Financial Sales</span>
        </div>
        <div className="max-w-[92%] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full relative">{body()}</div>
      </div>
    </div>
  );
}

export default function FinancialSalesPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [uniqueValues, setUniqueValues] = useState({
    areas: [] as string[], markets: [] as string[], merchandisers: [] as string[], salesReps: [] as string[], productTags: [] as string[],
    products: [] as string[], productCategoryByName: {} as Record<string, string>, customerMainNames: [] as string[], customerSubNames: [] as string[],
    customerTags: [] as string[], customerClasses: [] as string[], years: [] as string[],
  });
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  useSyncLiveUser(setCurrentUser);

  useEffect(() => { if (localStorage.getItem('finSalesSidebarCollapsed') === 'false') setIsSidebarCollapsed(false); }, []);
  const toggleSidebar = () => { const n = !isSidebarCollapsed; setIsSidebarCollapsed(n); localStorage.setItem('finSalesSidebarCollapsed', String(n)); };

  useEffect(() => {
    const saved = localStorage.getItem('currentUser');
    if (saved) { try { setCurrentUser(JSON.parse(saved)); setIsAuthenticated(true); } catch { localStorage.removeItem('currentUser'); } }
    setIsChecking(false);
  }, []);

  const userId = useMemo(() => String(currentUser?.id || '').trim(), [currentUser?.id]);

  // same rule as the Sales module: costs depend on the Sales “view-costs” action
  const showCosts = useMemo(() => {
    if (String(currentUser?.userAdmin || '').trim().toLowerCase() === 'admin') return true;
    if (currentUser?.moduleAdmins?.['sales']) return true;
    try {
      const roleStr = currentUser?.role || '';
      if (!roleStr || roleStr === 'Admin') return true;
      const perms = JSON.parse(roleStr);
      if (perms['sales-actions'] !== undefined) return perms['sales-actions'].includes('view-costs');
    } catch { /* default */ }
    return true;
  }, [currentUser]);

  const loadMeta = async (force: boolean) => {
    if (!userId) return;
    try {
      if (!force) setMetaLoading(true);
      const r = await getSalesMetadata(userId, force);
      setUniqueValues(r.uniqueValues); setLastUpdated(r.lastUpdated); setMetaError(null);
      if (force) setRefreshTrigger(p => p + 1);
    } catch (e) { setMetaError(e instanceof Error ? e.message : 'An error occurred'); }
    finally { setMetaLoading(false); }
  };
  useEffect(() => { if (isAuthenticated && userId) { void loadMeta(false); setRefreshTrigger(p => p + 1); } }, [isAuthenticated, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefresh = async () => {
    try { toast.loading('Refreshing data...', { id: 'fincat_refresh' }); await loadMeta(true); toast.success('Data refreshed successfully'); }
    catch { toast.error('Failed to refresh data'); } finally { toast.dismiss('fincat_refresh'); }
  };

  const handleLogin = (user: any) => { setIsAuthenticated(true); setCurrentUser(user); localStorage.setItem('currentUser', JSON.stringify(user)); };
  void logoutEverywhere;

  // keep the tab inside the allowed list
  useEffect(() => {
    if (!currentUser) return;
    const allowed = getAllowedFinSalesTabIds(currentUser);
    if (allowed.length && !allowed.includes(activeTab as any)) setActiveTab(allowed[0]);
  }, [currentUser, activeTab]);

  if (isChecking) return <MainLoader />;
  if (!isAuthenticated) return <Login onLogin={handleLogin} />;
  if (!userId || metaLoading) return <MainLoader />;
  if (metaError) return <div className="min-h-screen flex items-center justify-center"><TabFetchError message={metaError} onRetry={() => void loadMeta(false)} isRetrying={false} /></div>;

  return (
    <SalesFiltersProvider uniqueValues={uniqueValues} activeTab={`fincat-${activeTab}`}>
      <SalesDataProvider initialVersion={refreshTrigger}>
        <SalesRefreshBridge refreshTrigger={refreshTrigger}>
          <SalesRawDataBridge userId={userId}>
            <FinSalesProvider userId={userId} showCosts={showCosts}>
              <Shell activeTab={activeTab} setActiveTab={setActiveTab} currentUser={currentUser} lastUpdated={lastUpdated} onRefresh={handleRefresh}
                isSidebarCollapsed={isSidebarCollapsed} toggleSidebar={toggleSidebar} isMobileOpen={isMobileOpen} setIsMobileOpen={setIsMobileOpen} />
            </FinSalesProvider>
          </SalesRawDataBridge>
        </SalesRefreshBridge>
      </SalesDataProvider>
    </SalesFiltersProvider>
  );
}
