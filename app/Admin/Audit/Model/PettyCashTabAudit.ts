'use client';

import { useModuleTabAudit } from '@/app/Admin/Audit/useModuleTabAudit';

export type PettyCashAuditTabId = 'new' | 'records' | 'analytics' | 'analysis' | 'accounts' | 'beneficiaries';

export const PETTY_CASH_TAB_LABELS: Record<PettyCashAuditTabId, string> = {
  new: 'New Petty Cash',
  records: 'My Petty Cash',
  analytics: 'Analytics',
  analysis: 'Analysis',
  accounts: 'Accounts',
  beneficiaries: 'Beneficiaries',
};

export function usePettyCashTabAudit(activeTab: PettyCashAuditTabId) {
  useModuleTabAudit(PETTY_CASH_TAB_LABELS[activeTab]);
}
