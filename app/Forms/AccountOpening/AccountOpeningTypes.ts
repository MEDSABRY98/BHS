// New Customer / Supplier form: shared types. Saved forms go to the shared forms archive (DATA = AccountOpening).

export const ACCOUNT_OPENING_FORM_ID = 'account-opening';

export type AccountKind = 'customer' | 'supplier';

export const ACCOUNT_KINDS: { id: AccountKind; label: string }[] = [
  { id: 'customer', label: 'Customer' },
  { id: 'supplier', label: 'Supplier' },
];

export interface AccountOpening {
  DATE: string; // yyyy-mm-dd
  KIND: AccountKind;
  NAME: string;
  CREDIT_LIMIT: number; // AED, 0 = none
  PAYMENT_TERM: string; // free text, e.g. "60 days"
}

export const kindLabel = (k: AccountKind) => ACCOUNT_KINDS.find((x) => x.id === k)?.label || k;
