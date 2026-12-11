'use client';

import { useModuleTabAudit } from '@/app/Admin/Audit/useModuleTabAudit';

export type FinancialReportsTabId = 'upload' | 'mapping' | 'manage' | 'pnl' | 'comparison' | 'breakeven';

export const FINANCIAL_REPORTS_TAB_LABELS: Record<FinancialReportsTabId, string> = {
  upload: 'Upload',
  mapping: 'Mapping',
  manage: 'Manage',
  pnl: 'P&L',
  comparison: 'Comparison',
  breakeven: 'Break-Even Point',
};

export function useFinancialReportsTabAudit(activeSubTab: FinancialReportsTabId) {
  useModuleTabAudit(FINANCIAL_REPORTS_TAB_LABELS[activeSubTab]);
}
