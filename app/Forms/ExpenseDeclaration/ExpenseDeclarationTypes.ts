// Expense Declaration form (expense with no invoice, paper form with the company logo). Saved forms go to the shared forms archive.

import type { CheckOption } from '../Shared/PaperForm';
import type { PaperEmployee } from '../Shared/PaperTypes';

export const EXPENSE_DECLARATION_FORM_ID = 'expense-declaration';

export interface ExpenseDeclaration extends PaperEmployee {
  FORM_DATE: string; // yyyy-mm-dd
  EXPENSE_DATE: string;
  PAID_TO: string;
  AMOUNT: number;
  AMOUNT_WORDS: string;
  EVIDENCE: string[];
  DESCRIPTION: string;
  NO_INVOICE_REASON: string;
}

export const EVIDENCE_TYPES: CheckOption[] = [
  { value: 'verbal', en: 'Verbal confirmation', ar: 'تأكيد شفهي' },
  { value: 'bank-receipt', en: 'Bank transfer receipt', ar: 'إيصال تحويل بنكي' },
  { value: 'cash-no-receipt', en: 'Cash, no receipt', ar: 'نقدًا بدون إيصال' },
  { value: 'other', en: 'Other', ar: 'أخرى' },
];

export const APPROVALS = ['Employee', 'Accounts Department', 'Commercial Manager', 'CEO'];

export const DECLARATION_EN =
  'I, the undersigned, confirm that the expense stated above was incurred for company business and that no official invoice is available. The details given are true and correct, and I accept responsibility for them.';
export const DECLARATION_AR = 'أقر أنا الموقع أدناه بأن المصروف الموضح أعلاه تم صرفه لأغراض العمل، وأنه لا توجد فاتورة رسمية له، وأن البيانات المذكورة صحيحة وأتحمل مسؤوليتها.';
