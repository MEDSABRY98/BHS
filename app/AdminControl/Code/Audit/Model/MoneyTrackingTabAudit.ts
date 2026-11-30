'use client';

import { useModuleTabAudit } from '@/app/AdminControl/Code/Audit/useModuleTabAudit';

export type MoneyTrackingTabId = 'tracking';

export const MONEY_TRACKING_TAB_LABELS: Record<MoneyTrackingTabId, string> = {
  tracking: 'Money Tracking',
};

export function useMoneyTrackingTabAudit(activeSubTab: MoneyTrackingTabId) {
  useModuleTabAudit(MONEY_TRACKING_TAB_LABELS[activeSubTab]);
}
