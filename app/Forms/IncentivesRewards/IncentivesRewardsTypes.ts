// Incentives & Rewards form: shared types. Saved forms go to the shared forms archive (DATA = IncentivesRewards).

export const INCENTIVES_REWARDS_FORM_ID = 'incentives-rewards';

export interface IncentiveRow {
  NAME: string; // employee name
  DEPARTMENT: string; // department / position (optional)
  AMOUNT: number;
  REASON: string; // optional
}

export interface IncentivesRewards {
  DATE: string; // yyyy-mm-dd — date of the request
  CURRENCY?: string; // code from CURRENCIES; missing in old saved forms = AED
  PERIOD: string; // free text, e.g. "November 2026" / "Q3 2026" (optional)
  ROWS: IncentiveRow[];
  NOTES: string;
}

export const rowsTotal = (rows: IncentiveRow[]) => Math.round(rows.reduce((s, r) => s + (Number(r.AMOUNT) || 0), 0) * 100) / 100;

export { CURRENCIES, currencyOf, amountWordsIn, type CurrencyDef } from '../Shared/FormsCurrency';
