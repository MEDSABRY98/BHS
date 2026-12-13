// Debit Converter: turns the journal items statement into the Debit file: sorts the lines, takes the invoice date,
// changes the customer name to its ID, adds the cheque payment date and changes chosen invoice numbers. Pure functions.

import { normKey, parseDateValue, sortKey, toIso, type Ymd } from '../../Shared/excelDates';

type Row = Record<string, any>;

export interface DebitInput {
  journal: Row[];                // Journal Item statement
  payments?: Row[] | null;       // Payments (Number, Journal Entry, Payment Date)
  contacts?: Row[] | null;       // Customers data (Customer ID, Customer Sub Name)
  invoiceMap?: Row[] | null;     // Castomer Name, OLD INV, NEW INV
}

export interface DebitResult {
  rows: Record<string, unknown>[];
  total: number;
  matched: number;
  fallbackDate: number;
  invoicesChanged: number;
  payDates: number;
  /** customers of the statement that are not in the customers file */
  unmatchedNames: string[];
  /** rows of the invoice changes file that matched nothing in the statement */
  unmatchedRules: string[];
  /** payments whose entry number is not in the statement */
  paymentsNotFound: number;
  hasContacts: boolean;
}

/** "VPAY/2026/00745 (RV. 1662 - Cheque ...)" → "VPAY/2026/00745" */
const entryKey = (v: any): string => (v == null ? '' : String(v).trim().split(/\s+/)[0].toUpperCase());

export function convertDebit(input: DebitInput): DebitResult {
  const { journal } = input;
  if (!journal.length) throw new Error('The journal items file has no data.');

  const payByEntry = new Map<string, Ymd>();
  const hasPayments = !!input.payments;
  input.payments?.forEach((row) => {
    const ymd = parseDateValue(row['Payment Date']);
    if (!ymd) return;
    for (const k of [entryKey(row['Journal Entry']), entryKey(row['Number'])]) if (k && !payByEntry.has(k)) payByEntry.set(k, ymd);
  });
  const usedPay = new Set<string>();
  let payDates = 0;

  const hasContacts = !!input.contacts;
  const nameToId = new Map<any, any>();
  input.contacts?.forEach((row) => {
    const name = row['Customer Sub Name'];
    if (name != null && !nameToId.has(name)) nameToId.set(name, row['Customer ID']);
  });

  const invoiceMap = new Map<string, any>();
  const usedRules = new Set<string>();
  input.invoiceMap?.forEach((row) => {
    const name = row['Castomer Name'];
    const oldInv = row['OLD INV'];
    const newInv = row['NEW INV'];
    if (name != null && oldInv != null && newInv != null) invoiceMap.set(normKey(name, oldInv), newInv);
  });

  let fallbackDate = 0;
  let invoicesChanged = 0;
  const lines = journal.map((r) => {
    let dateVal = r['Invoice/Bill Date'];
    if (dateVal === null || dateVal === undefined || dateVal === '') {
      dateVal = r['Date'];
      fallbackDate++;
    }
    let number = r['Number'];
    // the payment date is found by the original entry number (before any invoice number change)
    let payYmd: Ymd | null = null;
    if (hasPayments) {
      const k = entryKey(r['Number']);
      if (k && payByEntry.has(k)) {
        payYmd = payByEntry.get(k)!;
        usedPay.add(k);
        payDates++;
      }
    }
    if (invoiceMap.size) {
      const key = normKey(r['Partner'], number);
      if (invoiceMap.has(key)) {
        number = invoiceMap.get(key);
        invoicesChanged++;
        usedRules.add(key);
      }
    }
    return {
      partner: r['Partner'],
      ymd: parseDateValue(dateVal),
      number,
      label: r['Label'],
      debit: r['Debit'] || 0,
      credit: r['Credit'] || 0,
      residual: r['Residual Amount'] || 0,
      matching: r['Matching #'],
      payYmd,
    };
  });

  // customer, then date, then invoice number
  lines.sort((a, b) => {
    const na = String(a.partner || '');
    const nb = String(b.partner || '');
    if (na !== nb) return na.localeCompare(nb);
    const d = sortKey(a.ymd) - sortKey(b.ymd);
    if (d !== 0) return d;
    return String(a.number || '').localeCompare(String(b.number || ''));
  });

  const unmatched = new Set<string>();
  let matched = 0;
  const rows = lines.map((r) => {
    const iso = toIso(r.ymd);
    let id: any;
    if (hasContacts) {
      id = nameToId.has(r.partner) ? nameToId.get(r.partner) : null;
      if (id !== null) matched++;
      else if (r.partner) unmatched.add(r.partner);
    } else {
      id = r.partner;
      if (r.partner) matched++;
    }
    const numberPart = r.number != null ? String(r.number) : '';
    const labelPart = r.label != null ? String(r.label) : '';
    return {
      DATE: iso,
      'DUE DATE': iso,
      'PAYMENT DATE': toIso(r.payYmd),
      NUMBER: [numberPart, labelPart].filter((x) => x !== '').join(' '),
      'CUSTOMER NAME': id,
      DEBIT: r.debit,
      CREDIT: r.credit,
      'RESIDUAL AMOUNT': r.residual,
      MATCHING: r.matching,
    };
  });

  const unmatchedRules: string[] = [];
  invoiceMap.forEach((_v, key) => {
    if (!usedRules.has(key)) unmatchedRules.push(key.replace('||', ' — old invoice: '));
  });

  let paymentsNotFound = 0;
  input.payments?.forEach((row) => {
    const k = entryKey(row['Journal Entry']);
    const k2 = entryKey(row['Number']);
    if ((k || k2) && !usedPay.has(k) && !usedPay.has(k2)) paymentsNotFound++;
  });

  return { rows, total: rows.length, matched, fallbackDate, invoicesChanged, payDates, unmatchedNames: [...unmatched], unmatchedRules, paymentsNotFound, hasContacts };
}
