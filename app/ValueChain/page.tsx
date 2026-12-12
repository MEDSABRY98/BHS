'use client';

// Value Chain: purchase cost (old / new) vs selling price per product.
// Admin Control → 'value-chain' (tabs: products / multi / suppliers / customers); filters open from the sidebar.

import { Suspense, useEffect, useMemo, useState } from 'react';
import { Menu } from 'lucide-react';
import TabLoader from '../Components/Loading/TabLoader';
import MainLoader from '../Components/Loading/MainLoader';
import TabFetchError from '../Components/DataState/TabFetchError';
import NoData from '../Components/DataState/NoDataTab';
import { getAllowedModuleTabIds } from '@/app/Admin/Tabs/AdminControlTab';
import { useLiveCurrentUser } from '@/app/Components/Auth/AppSessionProvider';
import { useModuleTabAudit } from '@/app/Admin/Audit/useModuleTabAudit';
import { ValueChainProvider, UseValueChain } from './Context/ValueChainContext';
import ModuleSidebar from '@/app/Components/Layout/ModuleSidebar';
import FiltersModal from './Components/FiltersModal';
import ProductsTable from './Components/ProductsTable';
import ProductDetails from './Components/ProductDetails';
import SuppliersTab from './Components/SuppliersTab';
import MultiSupplierTab from './Components/MultiSupplierTab';
import CustomersTab from './Components/CustomersTab';
import type { ValueChainTab } from './Utils/Types';

const VALUE_CHAIN_TAB_IDS: readonly ValueChainTab[] = ['products', 'multi', 'suppliers', 'customers'];

function ValueChainShell() {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const { data, loading, error, refresh, selected, tab, setTab, setSelected, setFiltersOpen, isRefreshing } = UseValueChain();
  const user = useLiveCurrentUser();
  const allowedTabs = useMemo(() => getAllowedModuleTabIds(user, 'value-chain', VALUE_CHAIN_TAB_IDS), [user]);
  const can = (t: ValueChainTab) => allowedTabs.includes(t);

  // open the first allowed tab when the current one isn't allowed
  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(tab)) setTab(allowedTabs[0] as ValueChainTab);
  }, [allowedTabs, tab, setTab]);
  useModuleTabAudit(selected ? 'Product Details' : tab === 'multi' ? 'Multi Supplier' : tab === 'suppliers' ? 'Suppliers' : tab === 'customers' ? 'Customers' : 'Products');

  const sidebarProps = {
    module: 'value-chain' as const,
    visibleTabs: allowedTabs as ValueChainTab[],
    activeTab: tab,
    onTabChange: (t: ValueChainTab) => {
      setSelected(null);
      setTab(t);
    },
    onOpenFilters: () => setFiltersOpen(true),
    onRefresh: () => void refresh(),
    refreshing: isRefreshing,
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside
        className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 shadow-2xl fixed h-screen left-0 top-0 z-50 transition-all duration-300`}
      >
        <ModuleSidebar {...sidebarProps} isCollapsed={isSidebarCollapsed} onToggleCollapse={() => setIsSidebarCollapsed((v) => !v)} />
      </aside>

      {isMobileSidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm lg:hidden" onClick={() => setIsMobileSidebarOpen(false)} />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-white border-r border-slate-200 transition-transform duration-300 transform lg:hidden ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}
      >
        <ModuleSidebar {...sidebarProps} isCollapsed={false} onToggleCollapse={() => {}} onCloseMobile={() => setIsMobileSidebarOpen(false)} />
      </aside>

      <div className={`flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}>
        <div className="lg:hidden p-4 flex items-center bg-white border-b border-slate-200">
          <button type="button" onClick={() => setIsMobileSidebarOpen(true)} className="p-2.5 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100">
            <Menu className="w-6 h-6" />
          </button>
          <span className="ml-3 font-bold text-slate-900 tracking-wide">Value Chain</span>
        </div>

        {loading && !(error && !data) ? (
          <TabLoader className="!min-h-full flex-1" />
        ) : (
          <div className="max-w-[95%] 2xl:max-w-[1760px] w-full mx-auto px-4 sm:px-5 lg:px-6 pt-6 pb-12 flex-1 space-y-6">
            {allowedTabs.length === 0 ? (
              <div className="flex items-center justify-center min-h-[70vh]">
                <NoData title="NO ACCESS" message="You don't have access to any tab in this module. Please contact your admin." />
              </div>
            ) : error && !data ? (
              <TabFetchError message={error} onRetry={() => void refresh()} />
            ) : (
              <>
                {/* the table stays mounted (page, search, sort kept) while a product is open */}
                {can('products') && (
                  <div className={selected || tab !== 'products' ? 'hidden' : 'space-y-6'}>
                    <h2 className="text-2xl font-black text-slate-900 tracking-tight">Value Chain</h2>
                    <ProductsTable />
                  </div>
                )}
                {can('multi') && (
                  <div className={selected || tab !== 'multi' ? 'hidden' : 'space-y-6'}>
                    <h2 className="text-2xl font-black text-slate-900 tracking-tight">Multi Supplier</h2>
                    <MultiSupplierTab />
                  </div>
                )}
                {/* stays mounted too, so the chosen supplier is kept */}
                {can('suppliers') && (
                  <div className={selected || tab !== 'suppliers' ? 'hidden' : 'space-y-6'}>
                    <h2 className="text-2xl font-black text-slate-900 tracking-tight">Suppliers</h2>
                    <SuppliersTab />
                  </div>
                )}
                {can('customers') && (
                  <div className={selected || tab !== 'customers' ? 'hidden' : 'space-y-6'}>
                    <h2 className="text-2xl font-black text-slate-900 tracking-tight">Customers</h2>
                    <CustomersTab />
                  </div>
                )}
                {selected && <ProductDetails />}
              </>
            )}
          </div>
        )}
      </div>

      <FiltersModal />
    </div>
  );
}

export default function ValueChainPage() {
  return (
    <Suspense fallback={<MainLoader />}>
      <ValueChainProvider>
        <ValueChainShell />
      </ValueChainProvider>
    </Suspense>
  );
}
