'use server';
import { requireSession } from '@/app/Admin/Utils/Session';

import { fetchSalesStockRawData } from '@/app/SalesAnalysis/Service/SalesCoreService';
import { memoSalesResult } from '@/app/SalesAnalysis/Cache/SalesMappingCache';
import {
  buildDailySalesFromRaw,
  buildStatisticsFromRaw,
  buildStockReportFromRaw,
} from '@/app/SalesAnalysis/Utils/SalesRawAggregations';

export async function getSalesRawDataBundle(userId: string, filters: any, invoiceTypeFilter: string) {
  await requireSession();
  return memoSalesResult('rawBundle', userId, [filters, invoiceTypeFilter], async () => {
    const raw = await fetchSalesStockRawData(userId, filters);
    return {
      dailySales: buildDailySalesFromRaw(raw, invoiceTypeFilter),
      statistics: buildStatisticsFromRaw(raw),
      stockReport: buildStockReportFromRaw(raw),
    };
  });
}
