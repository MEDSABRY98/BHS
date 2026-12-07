'use client';

import { useEffect } from 'react';
import { useSalesRawData } from '@/app/SalesAnalysis/Context/SalesRawDataContext';
import { useTabActive } from '@/app/Components/Layout/TabPanel';
import ByCustomersTab from './ByCustomers/ByCustomersTab';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import SalesTabLoader from '@/app/SalesAnalysis/Shared/TabLoader';

interface SalesStockAnalysisTabProps {
  userId: string;
  showCosts?: boolean;
}

// Stock Analysis: the customers as cards (+ search). Everything about a customer
// (reports, products, profit / loss, sub customers) is inside its card.
export default function SalesStockAnalysisTab({ userId, showCosts = true }: SalesStockAnalysisTabProps) {
  const { stockReport, loading, isInitialLoading, ensureRawData, error } = useSalesRawData();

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
      <h2 className="text-2xl font-medium text-slate-900 tracking-tight">Stock Analysis</h2>
      <ByCustomersTab customersData={customersData} subCustomersData={subCustomersData} loading={loading} showCosts={showCosts} />
    </div>
  );
}
