'use client';

import { useModuleTabAudit } from '@/app/AdminControl/Code/Audit/useModuleTabAudit';

export type CreditNotesAuditTabId = 'new' | 'notes' | 'intercompany';

export const CREDIT_NOTES_TAB_LABELS: Record<CreditNotesAuditTabId, string> = {
  new: 'New Credit Note',
  notes: 'Credit Notes',
  intercompany: 'Intercompany Reconcile',
};

export function useCreditNotesTabAudit(activeTab: CreditNotesAuditTabId) {
  useModuleTabAudit(CREDIT_NOTES_TAB_LABELS[activeTab]);
}
