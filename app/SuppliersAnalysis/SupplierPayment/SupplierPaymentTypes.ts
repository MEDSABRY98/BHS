// Supplier Payment form: shared types. Saved forms go to the shared forms archive (DATA = SupplierPayment).

export const SUPPLIER_PAYMENT_FORM_ID = 'supplier-payment';

export type PaymentMethod = 'cheque' | 'transfer';

export const PAYMENT_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'cheque', label: 'Cheque' },
  { id: 'transfer', label: 'Bank Transfer' },
];

export interface SupplierPayment {
  DATE: string; // yyyy-mm-dd — date of the request
  SUPPLIER_NAME: string;
  SUPPLIER_ID?: string; // bhs_SUPPLIERS id; missing in old saved forms
  PERIOD_FROM: string; // yyyy-mm-dd
  PERIOD_TO: string; // yyyy-mm-dd
  AMOUNT: number;
  CURRENCY?: string; // code from Shared/FormsCurrency; missing in old saved forms = AED
  PAYMENT_TERM: string; // free text, e.g. "60 days"
  METHOD: PaymentMethod;
  DUE_DATE: string | null; // cheque only
  NOTES: string;
}

export const methodLabel = (m: PaymentMethod) => PAYMENT_METHODS.find((x) => x.id === m)?.label || m;

const PERIOD_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** English description of the payment's credit note: "Supplier Payment # <supplier> - <Month> <Year>" */
export const creditNoteDescription = (d: { SUPPLIER_NAME: string; PERIOD_FROM: string }) => {
  const p = String(d.PERIOD_FROM || '');
  return `Supplier Payment # ${d.SUPPLIER_NAME} - ${PERIOD_MONTHS[Number(p.slice(5, 7)) - 1] || ''} ${p.slice(0, 4)}`.replace(/\s+/g, ' ').trim();
};

/** the proposed cheque due date falls on this day of the month that follows the end of the payment term */
const DUE_DAY_OF_MONTH = 10;

/** periodFrom = yyyy-mm-01: end of that month + the term days, then the 10th of the following month (yyyy-mm-dd) */
export const chequeDueDate = (periodFrom: string, termDays: number) => {
  const d = new Date(Date.UTC(Number(periodFrom.slice(0, 4)), Number(periodFrom.slice(5, 7)), 0)); // last day of the month
  d.setUTCDate(d.getUTCDate() + termDays); // end of the payment term
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, DUE_DAY_OF_MONTH)).toISOString().slice(0, 10);
};
