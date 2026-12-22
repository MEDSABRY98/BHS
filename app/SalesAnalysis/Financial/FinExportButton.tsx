'use client';

// Sidebar button: the financial PDF report for the current filters.

import { useState } from 'react';
import { Loader2, Presentation } from 'lucide-react';
import { SidebarActionButton } from '@/app/Components/Layout/SidebarFooter';
import { toast } from '@/app/Components/Notification';
import { useSalesModuleFilters } from '@/app/SalesAnalysis/Model/SalesFilters';
import { getFinSalesBase, getFinSalesCustomers, getFinSalesProducts, getFinSalesSalespersons } from '@/app/SalesAnalysis/Financial/Service/FinancialSalesService';
import { enrichCats } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';
import { buildInsights } from '@/app/SalesAnalysis/Financial/Utils/FinSalesInsightsBuilder';

export default function FinExportButton({ userId, showCosts, currentUser }: { userId: string; showCosts: boolean; currentUser: any }) {
  const { commonFilters: filters } = useSalesModuleFilters();
  const [exporting, setExporting] = useState(false);

  const exportReport = async () => {
    if (exporting) return;
    setExporting(true);
    toast.loading('Building financial report...', { id: 'fincat_report' });
    try {
      const [base, sp, cu, pr] = await Promise.all([
        getFinSalesBase(userId, filters),
        getFinSalesSalespersons(userId, filters),
        getFinSalesCustomers(userId, filters),
        getFinSalesProducts(userId, filters),
      ]);
      const cats = enrichCats(base as any, showCosts);
      if (!cats.length) { toast.error('No data to export'); return; }
      const { exportFinSalesReport } = await import('@/app/SalesAnalysis/Financial/Utils/FinSalesReportPdf');
      await exportFinSalesReport({
        cats, showCosts, filters, insights: buildInsights(cats, showCosts),
        salespersons: sp as any[], customers: cu as any[], products: pr as any[],
        generatedBy: String(currentUser?.name || currentUser?.username || ''),
      });
      toast.success('Report exported');
    } catch (e) {
      console.error(e);
      toast.error('Failed to export report');
    } finally {
      toast.dismiss('fincat_report');
      setExporting(false);
    }
  };

  return (
    <SidebarActionButton onClick={exportReport} loading={exporting} title="Export financial report (PDF)">
      {exporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Presentation className="w-5 h-5" />}
    </SidebarActionButton>
  );
}
