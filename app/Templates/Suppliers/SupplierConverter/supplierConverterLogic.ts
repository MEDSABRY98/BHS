// Supplier Converter: turns the journal items statement into the Suppliers file: sorts the lines, takes the invoice
// date, changes the supplier name to its ID and changes chosen invoice numbers. Pure functions.

import { normKey, parseDateValue, sortKey, toIso } from '../../Shared/excelDates';

type Row = Record<string, any>;

export interface SupplierPrepInput {
  journal: Row[];            // Journal Item statement
  contacts?: Row[] | null;   // Suppliers data (Supplier ID + Supplier Sub Name / Supplier Name)
  invoiceMap?: Row[] | null; // Supplier Name, OLD INV, NEW INV
}

export interface SupplierPrepResult {
  rows: Record<string, unknown>[];
  total: number;
  matched: number;
  fallbackDate: number;
  invoicesChanged: number;
  unmatchedNames: string[];
  unmatchedRules: string[];
  hasContacts: boolean;
}

/** the first of these columns that has a value in the row */
function pick(row: Row, keys: string[]): any {
  for (const k of keys) if (row[k] !== undefined && row[k] !== null) return row[k];
  return null;
}

export function prepareSuppliers(input: SupplierPrepInput): SupplierPrepResult {
  if (!input.journal.length) throw new Error('The journal items file has no data.');

  const hasContacts = !!input.contacts;
  const nameToId = new Map<any, any>();
  input.contacts?.forEach((row) => {
    const name = pick(row, ['Supplier Sub Name', 'Vendor Sub Name', 'Customer Sub Name', 'Supplier Name', 'Vendor Name', 'Customer Name']);
    const id = pick(row, ['Supplier ID', 'Vendor ID', 'Customer ID']);
    if (name != null && !nameToId.has(name)) nameToId.set(name, id);
  });

  const invoiceMap = new Map<string, any>();
  const usedRules = new Set<string>();
  input.invoiceMap?.forEach((row) => {
    const name = pick(row, ['Supplier Name', 'Vendor Name', 'Castomer Name', 'Customer Name']);
    const oldInv = row['OLD INV'];
    const newInv = row['NEW INV'];
    if (name != null && oldInv != null && newInv != null) invoiceMap.set(normKey(name, oldInv), newInv);
  });

  let fallbackDate = 0;
  let invoicesChanged = 0;
  const lines = input.journal.map((r) => {
    let dateVal = r['Invoice/Bill Date'];
    if (dateVal === null || dateVal === undefined || dateVal === '') {
      dateVal = r['Date'];
      fallbackDate++;
    }
    let number = r['Number'];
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
    };
  });

  // supplier, then date, then invoice number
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
      DATE: toIso(r.ymd),
      NUMBER: [numberPart, labelPart].filter((x) => x !== '').join(' '),
      'SUPPLIER NAME': id,
      DEBIT: r.debit,
      CREDIT: r.credit,
      'RESIDUAL AMOUNT': r.residual,
      MATCHING: r.matching,
    };
  });

  const unmatchedRules: string[] = [];
  invoiceMap.forEach((_v, key) => {
    if (!usedRules.has(key)) unmatchedRules.push(key);
  });

  return { rows, total: rows.length, matched, fallbackDate, invoicesChanged, unmatchedNames: [...unmatched], unmatchedRules, hasContacts };
}
