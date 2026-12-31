// Custody Expense Settlement form (paper form with the company logo). Saved forms go to the shared forms archive.

import type { PaperEmployee } from '../Shared/PaperTypes';

export const CUSTODY_SETTLEMENT_FORM_ID = 'custody-settlement';

export interface CustodySettlement extends PaperEmployee {
  FORM_DATE: string; // yyyy-mm-dd
  PERIOD_FROM: string;
  PERIOD_TO: string;
  AMOUNT: number;
  AMOUNT_WORDS: string;
  NOTES: string;
}

export const APPROVALS = ['Employee', 'Accounts Department', 'Commercial Manager', 'CEO'];

export const ACK_EN =
  'I, the undersigned, acknowledge that the total amount of expenses stated above was spent for company business only, whether from the custody I received or paid by me directly and subject to reimbursement, and that I am responsible for the accuracy of this amount.';
export const ACK_AR =
  'أقر أنا الموقع أدناه بأن إجمالي مبلغ المصروفات الموضح أعلاه تم صرفه لأغراض العمل فقط، سواء من العهدة المستلمة أو بصرف مباشر مني يُسترد لاحقًا، وأتحمل مسؤولية صحة هذا المبلغ.';
