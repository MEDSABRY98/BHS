// The debit ledger lives in two tables: ALL (DEBIT_ALL_DATA) and DXB (DEBIT_DXB_DATA);
// the suppliers transactions too: ALL (SUPPLIERS_ALL_DATA) and DXB (SUPPLIERS_DXB_DATA).
// Each module reads ONE of them; the choice is kept in web_DATA_SOURCES (Data Base → Data Source).
// Shared by the server and the browser (plain constants, no imports).

export type DebitSource = 'ALL' | 'DXB';

export const DEBIT_TABLES: Record<DebitSource, string> = {
  ALL: 'DEBIT_ALL_DATA',
  DXB: 'DEBIT_DXB_DATA',
};

export const SUPPLIER_TABLES: Record<DebitSource, string> = {
  ALL: 'SUPPLIERS_ALL_DATA',
  DXB: 'SUPPLIERS_DXB_DATA',
};

export const DEBIT_SOURCE_LABELS: Record<DebitSource, string> = { ALL: 'All Data', DXB: 'DXB Data' };

/** where the choice of every module is kept (MODULE_ID, SOURCE) */
export const DATA_SOURCES_TABLE = 'web_DATA_SOURCES';

/** the modules that read the debit ledger / the suppliers transactions (id = the module id used for permissions) */
export const DEBIT_MODULES: { id: string; label: string }[] = [
  { id: 'debit', label: 'Customers Analysis' },
  { id: 'collections-analysis', label: 'Collections Analysis' },
  { id: 'expected-cash', label: 'Cash Flow' },
  { id: 'customers-discounts', label: 'Customers Discounts' },
  { id: 'salesperson-analysis', label: 'Salesperson Analysis' },
  { id: 'mail-center', label: 'Mail Center' },
  { id: 'reports', label: 'Reports' },
  { id: 'suppliers-analysis', label: 'Suppliers Analysis' },
  { id: 'customer-profile', label: 'Customer Profile' },
];

export const isDebitSource = (v: unknown): v is DebitSource => v === 'ALL' || v === 'DXB';

/** the table of a source; anything else is refused (the table name is never taken from the browser) */
export function debitTableOf(source: unknown): string {
  if (!isDebitSource(source)) throw new Error('Unknown data source');
  return DEBIT_TABLES[source];
}

export function supplierTableOf(source: unknown): string {
  if (!isDebitSource(source)) throw new Error('Unknown data source');
  return SUPPLIER_TABLES[source];
}

export const isDebitTable = (table: string) => table === DEBIT_TABLES.ALL || table === DEBIT_TABLES.DXB;
