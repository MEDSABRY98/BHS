// Petty Cash ↔ Transfer Requests / Vouchers: types of the "Link existing" panel
// (a transfer request or payment voucher made earlier is linked to a petty cash).
export type PettyCashLinkKind = 'transfer' | 'voucher';

/** A transfer request / payment voucher made earlier, not yet linked to any petty cash. */
export interface LinkableRecord {
  id: string; // REQUEST_NO or voucher ID
  date: string;
  party: string; // beneficiary / paid to
  amount: number;
  currency: string;
  description: string;
  linkedTo: string[]; // other petty cash it is already linked to
}
