'use client';

import { useModuleTabAudit } from '@/app/Admin/Audit/useModuleTabAudit';
import type { InventoryCountingTabId } from '@/app/InventoryCounting/Utils/Sidebar';

export const INVENTORY_COUNTING_TAB_LABELS: Record<InventoryCountingTabId, string> = {
  overview: 'Overview',
  record: 'Record',
  reports: 'Reports',
};

export function useInventoryCountingTabAudit(activeTab: InventoryCountingTabId) {
  useModuleTabAudit(INVENTORY_COUNTING_TAB_LABELS[activeTab] ?? activeTab);
}
