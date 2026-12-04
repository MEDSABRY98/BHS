// Currencies for the forms (dropdown in the form, name in the PDF, amount in words).

import { amountToWords } from './FormsUtils';

export interface CurrencyDef {
  code: string;
  name: string; // shown in the dropdown / PDF
  major: string; // plural, for the amount in words
  minor: string;
}

export const CURRENCIES: CurrencyDef[] = [
  { code: 'AED', name: 'UAE Dirham (AED)', major: 'UAE Dirhams', minor: 'Fils' },
  { code: 'USD', name: 'US Dollar (USD)', major: 'US Dollars', minor: 'Cents' },
  { code: 'EUR', name: 'Euro (EUR)', major: 'Euros', minor: 'Cents' },
  { code: 'GBP', name: 'British Pound (GBP)', major: 'Pounds Sterling', minor: 'Pence' },
  { code: 'SAR', name: 'Saudi Riyal (SAR)', major: 'Saudi Riyals', minor: 'Halalas' },
  { code: 'EGP', name: 'Egyptian Pound (EGP)', major: 'Egyptian Pounds', minor: 'Piastres' },
];

export const currencyOf = (code?: string): CurrencyDef => CURRENCIES.find((c) => c.code === code) || CURRENCIES[0];

/** amount in words in the chosen currency (the shared helper speaks Dirhams; swap its currency names) */
export function amountWordsIn(amount: number, code?: string): string {
  const c = currencyOf(code);
  return amountToWords(amount).replace('UAE Dirhams ', `${c.major} `).replace(' Fils', ` ${c.minor}`);
}
