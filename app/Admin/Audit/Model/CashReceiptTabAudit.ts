'use client';

import { useModuleTabAudit } from '@/app/Admin/Audit/UseModuleTabAudit';

export type CashReceiptTabId = 'in' | 'out' | 'saved' | 'stats';

export const CASH_RECEIPT_TAB_LABELS: Record<CashReceiptTabId, string> = {
  in: 'Cash In',
  out: 'Cash Out',
  saved: 'Vouchers Register',
  stats: 'Statistics',
};

export function useCashReceiptTabAudit(activeTab: CashReceiptTabId) {
  useModuleTabAudit(CASH_RECEIPT_TAB_LABELS[activeTab]);
}
