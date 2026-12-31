'use client';

import { useState, useEffect, useMemo } from 'react';
import ModuleSidebar from '@/app/Components/Layout/ModuleSidebar';
import MobileDrawer from '@/app/Responsive/MobileDrawer';
import { getAllowedModuleTabIds, getCurrentUserFromStorage } from '@/app/Admin/Tabs/AdminControlTab';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import { bhs_supabase, fetchAllData } from '@/app/api/Supabase/SecureDb';
import ProductPriceHistory from './ProductPriceHistory/ProductPriceHistory';
import PriceChanges from './PriceChanges/PriceChanges';
import SupplierComparison from './SupplierComparison/SupplierComparison';
import SupplierHistory from './SupplierHistory/SupplierHistory';
import ReportsTab from './Reports/ReportsTab';
import {
  PurchaseFiltersProvider,
  PurchaseFilterButton,
  usePurchaseModuleFilters,
} from './Model/PurchaseFilters';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { usePurchasePriceTrackingTabAudit } from '@/app/Admin/Audit/Model/PurchasePriceTrackingTabAudit';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import NoPermission from '@/app/Components/DataState/NoPermission';

export type PurchaseRecord = {
  id: string;
  date: string;
  invoiceNumber: string;
  supplierId: string;
  productId: string;
  unitPrice: number;
  qty: number;
};

export type Supplier = {
  id: string;
  name: string;
};

export type Product = {
  id: string;
  name: string;
  barcode?: string;
  category?: string;
};

function PurchasePriceTrackingContent({
  activeTab,
  onPurchasePriceUpdated,
}: {
  activeTab: string;
  onPurchasePriceUpdated: (id: string, unitPrice: number) => void;
}) {
  const { filteredPurchases, suppliers, products } = usePurchaseModuleFilters();

  if (filteredPurchases.length === 0) {
    return <NoData message="No purchases match the current filters." />;
  }

  switch (activeTab) {
    case 'product-history':
      return (
        <ProductPriceHistory
          purchases={filteredPurchases}
          suppliers={suppliers}
          products={products}
          onPurchasePriceUpdated={onPurchasePriceUpdated}
        />
      );
    case 'price-changes':
      return <PriceChanges purchases={filteredPurchases} products={products} suppliers={suppliers} />;
    case 'supplier-comparison':
      return (
        <SupplierComparison purchases={filteredPurchases} suppliers={suppliers} products={products} />
      );
    case 'supplier-history':
      return (
        <SupplierHistory purchases={filteredPurchases} suppliers={suppliers} products={products} />
      );
    case 'reports':
      return <ReportsTab purchases={filteredPurchases} suppliers={suppliers} products={products} />;
    default:
      return null;
  }
}

const PURCHASE_PRICE_TAB_IDS = [
  'product-history',
  'price-changes',
  'supplier-history',
  'supplier-comparison',
  'reports',
] as const;

/** The module's sidebar: the shared one, sized and limited to the tabs this user may open. */
function PurchaseSidebar({
  isSidebarOpen,
  setIsSidebarOpen,
  activeTab,
  onTabChange,
  currentUser,
  filterNode,
  onRefresh,
  refreshing,
}: {
  isSidebarOpen: boolean;
  setIsSidebarOpen: (val: boolean) => void;
  activeTab: string;
  onTabChange: (tab: string) => void;
  currentUser?: any;
  filterNode?: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const visibleTabs = useMemo(
    () => getAllowedModuleTabIds(currentUser, 'purchase-price-tracking', PURCHASE_PRICE_TAB_IDS),
    [currentUser],
  );
  const shared = {
    module: 'purchase-price' as const,
    activeTab,
    onTabChange,
    visibleTabs,
    filterNode,
    onRefresh,
    refreshing,
  };
  return (
    <>
      <div className={`hidden lg:block shrink-0 h-full transition-all duration-300 ${isSidebarOpen ? 'w-64' : 'w-20'}`}>
        <ModuleSidebar
          {...shared}
          isCollapsed={!isSidebarOpen}
          onToggleCollapse={() => setIsSidebarOpen(!isSidebarOpen)}
        />
      </div>
      <MobileDrawer title="Purchase Price">
        {(close) => <ModuleSidebar {...shared} isCollapsed={false} onToggleCollapse={() => {}} onCloseMobile={close} />}
      </MobileDrawer>
    </>
  );
}

function PurchasePriceTrackingLoaded({
  activeTab,
  setActiveTab,
  isSidebarOpen,
  setIsSidebarOpen,
  purchases,
  products,
  suppliers,
  onPurchasePriceUpdated,
  currentUser,
  onRefresh,
  refreshing,
}: {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isSidebarOpen: boolean;
  setIsSidebarOpen: (val: boolean) => void;
  purchases: PurchaseRecord[];
  products: Product[];
  suppliers: Supplier[];
  onPurchasePriceUpdated: (id: string, unitPrice: number) => void;
  currentUser?: any;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  return (
    <PurchaseFiltersProvider purchases={purchases} products={products} suppliers={suppliers}>
      <div className="ca-tables flex h-screen overflow-hidden bg-slate-50/50 max-lg:pt-14">
        <PurchaseSidebar
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          currentUser={currentUser}
          onRefresh={onRefresh}
          refreshing={refreshing}
          filterNode={
            <PurchaseFilterButton inSidebar={true} isCollapsed={!isSidebarOpen} />
          }
        />

        <main className="flex-1 flex flex-col h-full overflow-hidden relative">
          <div className="flex-1 overflow-y-auto p-4 md:p-8 custom-scrollbar">
            <div className="max-w-[90%] mx-auto">
              <div key={activeTab} className="animate-in fade-in zoom-in-[0.98] duration-500">
                <PurchasePriceTrackingContent
                  activeTab={activeTab}
                  onPurchasePriceUpdated={onPurchasePriceUpdated}
                />
              </div>
            </div>
          </div>
        </main>
      </div>
    </PurchaseFiltersProvider>
  );
}

export default function PurchasePriceTrackingPage() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('product-history');
  const [currentUser, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  usePurchasePriceTrackingTabAudit(activeTab);

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    const user = getCurrentUserFromStorage();
    setCurrentUser(user);
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    const allowed = getAllowedModuleTabIds(currentUser, 'purchase-price-tracking', PURCHASE_PRICE_TAB_IDS);
    if (allowed.length > 0 && !allowed.includes(activeTab)) setActiveTab(allowed[0]);
  }, [currentUser, activeTab]);

  /** silent = the sidebar Refresh: the page stays as it is while the data is read again */
  async function fetchData(silent = false) {
    if (silent && refreshing) return;
    try {
      if (silent) setRefreshing(true);
      else setIsLoading(true);
      setLoadError(null);

      const [purchasesData, suppliersData, productsData] = await Promise.all([
        fetchAllData(() =>
          bhs_supabase.from('web_Suppliers_Purchase').select('*').order('SEQ', { ascending: true }),
        ),
        fetchAllData(() =>
          bhs_supabase
            .from('bhs_SUPPLIERS')
            .select('"SUPPLIER ID", "SUPPLIER NAME"')
            .order('SUPPLIER ID', { ascending: true }),
        ),
        fetchAllData(() =>
          bhs_supabase
            .from('bhs_PRODUCTS')
            .select('"PRODUCT ID", "PRODUCT NAME", "PRODUCT BARCODE", "PRODUCT CATEGORY"')
            .order('PRODUCT ID', { ascending: true }),
        ),
      ]);

      const excludedProductNames = ['PACKAGING'];

      const filteredProductsData = productsData.filter((p: any) => {
        const name = p['PRODUCT NAME'] ? String(p['PRODUCT NAME']).trim().toUpperCase() : '';
        return !excludedProductNames.includes(name);
      });

      const allowedProductIds = new Set(
        filteredProductsData.map((p: any) => String(p['PRODUCT ID']).trim()),
      );

      const filteredPurchasesData = purchasesData.filter((p: any) => {
        const pId = String(p['PRODUCT ID'] || '').trim();
        return allowedProductIds.has(pId);
      });

      const mappedPurchases: PurchaseRecord[] = filteredPurchasesData.map((p: any) => ({
        id: p.ID,
        date: p.DATE ? String(p.DATE).split('T')[0] : '',
        invoiceNumber: p['INVOICE NUMBER'],
        supplierId: String(p['SUPPLIER ID'] || '').trim(),
        productId: String(p['PRODUCT ID'] || '').trim(),
        unitPrice: Number(p['UNIT PRICE']) || 0,
        qty: Number(p['QTY']) || 0,
      }));

      setPurchases(mappedPurchases.filter((p) => p.unitPrice > 0));

      setSuppliers(
        suppliersData.map((s: any) => ({
          id: String(s['SUPPLIER ID'] || '').trim(),
          name: s['SUPPLIER NAME'] || 'Unknown Supplier',
        })),
      );

      setProducts(
        filteredProductsData.map((p: any) => ({
          id: String(p['PRODUCT ID'] || '').trim(),
          name: p['PRODUCT NAME'] || 'Unknown Product',
          barcode: p['PRODUCT BARCODE'] ? String(p['PRODUCT BARCODE']).trim() : undefined,
          category: p['PRODUCT CATEGORY'] ? String(p['PRODUCT CATEGORY']).trim() : undefined,
        })),
      );
    } catch (error) {
      console.error('Error fetching purchase tracking data:', error);
      setLoadError(error instanceof Error ? error.message : 'Failed to load purchase tracking data');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }

  if (currentUser && getAllowedModuleTabIds(currentUser, 'purchase-price-tracking', PURCHASE_PRICE_TAB_IDS).length === 0) {
    return <NoPermission message="You don't have permission to use Purchase Price Tracking." fullScreen />;
  }

  if (loadError && !isLoading) {
    return (
      <div className="flex h-screen overflow-hidden bg-slate-50/50 max-lg:pt-14">
        <PurchaseSidebar
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          currentUser={currentUser}
          onRefresh={() => void fetchData()}
          refreshing={isLoading}
        />
        <main className="flex-1 flex items-center justify-center p-8">
          <TabFetchError
            message={loadError}
            onRetry={() => void fetchData()}
            isRetrying={isLoading}
            className="min-h-[360px]"
          />
        </main>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex h-screen overflow-hidden bg-slate-50/50 max-lg:pt-14">
        <PurchaseSidebar
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          currentUser={currentUser}
          refreshing
        />

        <main className="flex-1 flex flex-col h-full overflow-hidden relative">
          <TabLoader className="!min-h-full flex-1" />
        </main>
      </div>
    );
  }

  return (
    <PurchasePriceTrackingLoaded
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      isSidebarOpen={isSidebarOpen}
      setIsSidebarOpen={setIsSidebarOpen}
      purchases={purchases}
      products={products}
      suppliers={suppliers}
      onPurchasePriceUpdated={(id, unitPrice) => {
        setPurchases((prev) => prev.map((p) => (p.id === id ? { ...p, unitPrice } : p)));
      }}
      currentUser={currentUser}
      onRefresh={() => void fetchData(true)}
      refreshing={refreshing}
    />
  );
}
