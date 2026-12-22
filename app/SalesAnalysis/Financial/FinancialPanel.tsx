'use client';

// The body of the financial tabs (loading / error / empty states, then the open tab).

import { FinSalesProvider, useFinSales } from '@/app/SalesAnalysis/Financial/Context/FinSalesContext';
import type { FinSalesTabId } from '@/app/SalesAnalysis/Financial/Utils/FinSalesTabAccess';
import OverviewTab from '@/app/SalesAnalysis/Financial/Tabs/Overview/OverviewTab';
import CategoriesTab from '@/app/SalesAnalysis/Financial/Tabs/Categories/CategoriesTab';
import ProfitabilityTab from '@/app/SalesAnalysis/Financial/Tabs/Profitability/ProfitabilityTab';
import ProductsTab from '@/app/SalesAnalysis/Financial/Tabs/Products/ProductsTab';
import SalespersonsTab from '@/app/SalesAnalysis/Financial/Tabs/Salespersons/SalespersonsTab';
import CustomersTab from '@/app/SalesAnalysis/Financial/Tabs/Customers/CustomersTab';
import TrendsTab from '@/app/SalesAnalysis/Financial/Tabs/Trends/TrendsTab';
import LeakageTab from '@/app/SalesAnalysis/Financial/Tabs/Leakage/LeakageTab';
import TabLoader from '@/app/Components/Loading/TabLoader';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';

function Body({ tab }: { tab: FinSalesTabId }) {
  const { cats, loading, error, reload } = useFinSales();
  if (loading) return <TabLoader className="!min-h-full flex-1" />;
  if (error && !cats.length) return <div className="flex items-center justify-center min-h-[70vh]"><TabFetchError message={error} onRetry={reload} isRetrying={false} /></div>;
  if (!cats.length) return <div className="flex items-center justify-center min-h-[70vh]"><NoData title="NO DATA FOUND" message="No sales data for the current filters." /></div>;
  return (
    <>
      {tab === 'overview' && <OverviewTab />}
      {tab === 'categories' && <CategoriesTab />}
      {tab === 'profitability' && <ProfitabilityTab />}
      {tab === 'products' && <ProductsTab />}
      {tab === 'salespersons' && <SalespersonsTab />}
      {tab === 'customers' && <CustomersTab />}
      {tab === 'trends' && <TrendsTab />}
      {tab === 'leakage' && <LeakageTab />}
    </>
  );
}

export default function FinancialPanel({ userId, showCosts, tab }: { userId: string; showCosts: boolean; tab: FinSalesTabId }) {
  return (
    <FinSalesProvider userId={userId} showCosts={showCosts}>
      <Body tab={tab} />
    </FinSalesProvider>
  );
}
