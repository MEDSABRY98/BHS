'use client';

import { useEffect, useState } from 'react';
import { Package, Users } from 'lucide-react';
import { useSalesRawData } from '@/app/SalesAnalysis/Context/SalesRawDataContext';
import { useTabActive } from '@/app/Components/Layout/TabPanel';
import ByCustomersTab from './ByCustomers/ByCustomersTab';
import ByProductsTab from './ByProduct/ByProductsTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import SalesTabLoader from '@/app/SalesAnalysis/Shared/TabLoader';

interface SalesStockAnalysisTabProps {
  userId: string;
  showCosts?: boolean;
}

// Stock Analysis: Customers | Products, as cards (+ search). Everything about a customer
// (reports, products, profit / loss, sub customers) is inside its card; a product's card lists its customers.
export default function SalesStockAnalysisTab({ userId, showCosts = true }: SalesStockAnalysisTabProps) {
  const { stockReport, loading, isInitialLoading, ensureRawData, error } = useSalesRawData();

  const [view, setView] = useState<'customers' | 'products'>('customers');
  const isTabActive = useTabActive();
  useEffect(() => {
    if (isTabActive) void ensureRawData(); // hidden tab: loads when opened again
  }, [ensureRawData, isTabActive]);

  const customersData = stockReport?.customersData ?? [];
  const subCustomersData = stockReport?.subCustomersData ?? [];

  if (isInitialLoading) {
    return <SalesTabLoader />;
  }

  if (error) {
    return (
      <TabFetchError
        message={error}
        onRetry={() => void ensureRawData()}
        isRetrying={loading}
        className="min-h-[360px]"
      />
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-700">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-black text-slate-900 tracking-tight">Stock Report</h1>
        <div className="grid grid-cols-2 w-full sm:w-80 bg-slate-100 p-1 rounded-2xl">
          {([['customers', 'Customers', Users], ['products', 'Products', Package]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" onClick={() => setView(id)} className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${view === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {view === 'customers' ? (
        <ByCustomersTab customersData={customersData} subCustomersData={subCustomersData} loading={loading} showCosts={showCosts} />
      ) : (
        <ByProductsTab productList={stockReport?.productList ?? []} loading={loading} showCosts={showCosts} />
      )}
    </div>
  );
}
