// Shared (client + server safe): the month(s) a customer payment pays, chosen by hand.

export interface MonthPart {
  month: string; // yyyy-mm
  amount: number;
}

export interface PaymentMonth {
  number: string;
  customerId: string;
  entryDate: string; // yyyy-mm-dd of the ledger entry
  months: MonthPart[]; // [] = remove the choice
  paymentDate: string; // yyyy-mm-dd, when the money is collected
}

/** A payment is recognised by number + customer + entry date, so the choice survives a data re-upload. */
export const paymentKey = (number: unknown, customerId: unknown, entryDate: unknown) =>
  [number, customerId, String(entryDate ?? '').split('T')[0]].map((v) => String(v ?? '').trim().toUpperCase()).join('|');
