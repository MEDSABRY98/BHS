'use client';

import { useModuleTabAudit } from '@/app/AdminControl/Code/Audit/useModuleTabAudit';

export type AnalyticAllocationAuditTabId = 'accounts' | 'projects' | 'people' | 'allocate' | 'archive' | 'expenses';

export const ANALYTIC_ALLOCATION_TAB_LABELS: Record<AnalyticAllocationAuditTabId, string> = {
  accounts: 'Analytic Accounts',
  projects: 'Projects',
  people: 'People',
  allocate: 'Allocate',
  archive: 'Archive',
  expenses: 'Expenses',
};

export function useAnalyticAllocationTabAudit(activeTab: AnalyticAllocationAuditTabId) {
  useModuleTabAudit(ANALYTIC_ALLOCATION_TAB_LABELS[activeTab]);
}
