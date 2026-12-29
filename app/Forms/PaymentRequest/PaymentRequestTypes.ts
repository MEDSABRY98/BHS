// Payment Requisition form (paper form with the company logo). Saved forms go to the shared forms archive (DATA = PaymentRequest).

import type { CheckOption } from '../Shared/PaperForm';
import type { PaperEmployee } from '../Shared/PaperTypes';

export const PAYMENT_REQUEST_FORM_ID = 'payment-request';

export interface PaymentRequest extends PaperEmployee {
  FORM_DATE: string; // yyyy-mm-dd
  AMOUNT: number;
  AMOUNT_WORDS: string;
  REQUEST_TYPE: string;
  PAYMENT_METHOD: string;
  PURPOSE: string;
  DISBURSING_PARTY: string;
}

export const REQUEST_TYPES: CheckOption[] = [
  { value: 'cash-advance', en: 'Cash Advance', ar: 'سلفة نقدية' },
  { value: 'reimbursement', en: 'Expense Reimbursement', ar: 'تسوية مصروفات' },
  { value: 'petty-cash', en: 'Petty Cash', ar: 'عهدة نقدية' },
  { value: 'other', en: 'Other', ar: 'أخرى' },
];

export const PAYMENT_METHODS: CheckOption[] = [
  { value: 'cash', en: 'Cash', ar: 'نقدًا' },
  { value: 'bank-transfer', en: 'Bank Transfer', ar: 'تحويل بنكي' },
  { value: 'cheque', en: 'Cheque', ar: 'شيك' },
];

export const APPROVALS = ['Employee', 'Direct Manager', 'Accounts Department', 'CEO'];
