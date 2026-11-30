// Money Tracking — ties each petty cash to its Transfer Request and its Voucher.
// Table web_MONEY_TRACKING: one row per petty cash (PETTY_CASH_ID, TRANSFER_NO, VOUCHER_ID).

export const MONEY_TRACKING_SYSTEM_ID = 'money-tracking';

export type MoneyTrackingTabId = 'tracking';
export const MONEY_TRACKING_TABS: MoneyTrackingTabId[] = ['tracking'];

export type MoneyTrackingPermissions = { tabs: MoneyTrackingTabId[]; canEdit: boolean };

export type TrackingRow = {
  pettyCashId: string;
  employee: string;
  date: string; // created date YYYY-MM-DD
  total: number;
  status: string; // petty cash status
  transferNo: string | null;
  voucherId: string | null;
};

export type TransferOption = { no: string; date: string; amount: number; currency: string; beneficiary: string };
export type VoucherOption = { id: string; type: 'IN' | 'OUT'; date: string; party: string; amount: number };

export type TrackingData = {
  rows: TrackingRow[];
  transfers: TransferOption[];
  vouchers: VoucherOption[];
};
