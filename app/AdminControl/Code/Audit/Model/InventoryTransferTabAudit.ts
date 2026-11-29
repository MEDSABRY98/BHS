'use client';

import { useModuleTabAudit } from '@/app/AdminControl/Code/Audit/useModuleTabAudit';

export type InventoryTransferTabId = 'new' | 'archive';

export const INVENTORY_TRANSFER_TAB_LABELS: Record<InventoryTransferTabId, string> = {
  new: 'New Transfer',
  archive: 'Transfer Archive',
};

export function useInventoryTransferTabAudit(activeSubTab: InventoryTransferTabId) {
  useModuleTabAudit(INVENTORY_TRANSFER_TAB_LABELS[activeSubTab]);
}
