'use client';

import React from 'react';
import { useSalesModuleFilters } from '@/app/SalesAnalysis/Model/SalesFilters';
import { SalesRawDataProvider } from '@/app/SalesAnalysis/Context/SalesRawDataContext';

export function SalesRawDataBridge({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  const { commonFilters, invoiceTypeFilter } = useSalesModuleFilters();

  return (
    <SalesRawDataProvider
      userId={userId}
      filters={commonFilters}
      invoiceTypeFilter={invoiceTypeFilter}
    >
      {children}
    </SalesRawDataProvider>
  );
}
