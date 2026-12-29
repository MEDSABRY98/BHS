'use client';

import { useModuleTabAudit } from '@/app/Admin/Audit/UseModuleTabAudit';

export const INVENTORY_ITEM_CODE_VIEW = 'Inventory Item Code';

export function useInventoryItemCodeTabAudit(isReady: boolean = true) {
  useModuleTabAudit(isReady ? INVENTORY_ITEM_CODE_VIEW : null);
}
