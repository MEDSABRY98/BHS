import { createClient } from '@supabase/supabase-js';
import { splitEmails, normalizeCustomerKey } from './supabaseShared';
import { DATA_SOURCES_TABLE, DEBIT_TABLES, SUPPLIER_TABLES, isDebitSource, type DebitSource } from './debitSource';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

// On the server (server actions / services) use the server-only key, so server code keeps
// working after the public anon key is locked. In the browser this key is never available
// (it is not NEXT_PUBLIC_), so browser code falls back to the anon key.
const serverKey = typeof window === 'undefined' ? process.env.SUPABASE_SERVICE_ROLE_KEY : undefined;

// Shared helpers (also used in the browser) live in supabaseShared.ts
export { parseBoolFlag, toTextBoolFlag, hasSalesDataAccess, hasSalesDataAccessFromDb, splitEmails, normalizeCustomerKey, buildCustomerEmailMap, getCustomerEmail, hasCustomerEmail } from './supabaseShared';
export type { SessionUserLike, BhsUserAccessRow, SalesInvoice, CustomerIdNameRow } from './supabaseShared';

export const bhs_supabas = serverKey
  ? createClient(supabaseUrl, serverKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : createClient(supabaseUrl, supabaseAnonKey);
export const bhs_supabase = bhs_supabas;

/**
 * Reads a whole table page by page (1000 rows each).
 * Pass `orderBy` (a unique column) so pages don't overlap or skip rows —
 * without a fixed order Postgres may return rows in a different order per page.
 */
export async function fetchAllData(queryFactory: () => any, orderBy?: string) {
  let allData: any[] = [];
  let from = 0;
  const pageSize = 1000;
  let hasMore = true;

  while (hasMore) {
    let query = queryFactory();
    if (orderBy) query = query.order(orderBy, { ascending: true });
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) throw error;
    if (data && data.length > 0) {
      allData = allData.concat(data);
      if (data.length < pageSize) {
        hasMore = false;
      } else {
        from += pageSize;
      }
    } else {
      hasMore = false;
    }
  }
  return allData;
}


console.log('Supabase initialized with URL:', supabaseUrl?.substring(0, 20) + '...');
console.log('Supabase initialized with URL:', supabaseUrl?.substring(0, 20) + '...');
console.log('Supabase Key exists:', !!supabaseAnonKey);

// --- DEBIT_NOTES ---
export async function getNotes(customerId?: string) {
  let data: any[] = [];
  let error: any = null;
  try {
    data = await fetchAllData(() => {
      let q = bhs_supabase.from('debit_NOTES').select('*').order('CREATED_AT', { ascending: false });
      if (customerId) {
        q = q.eq('CUSTOMER ID', customerId);
      }
      return q;
    });
  } catch (err) {
    error = err;
  }
  if (error) {
    console.error('Error fetching notes:', error);
    throw error;
  }
  return data.map(row => ({
    id: row.ID,
    customerId: row['CUSTOMER ID'],
    content: row.NOTES,
    isSolved: row['SOLVED?'],
    timestamp: row.CREATED_AT
  }));
}

export async function addNote(customerId: string, content: string, isSolved: boolean = false) {
  const { error } = await bhs_supabase.from('debit_NOTES').insert({
    'CUSTOMER ID': customerId,
    'NOTES': content,
    'SOLVED?': isSolved
  });
  if (error) {
    console.error('Error adding note:', error);
    throw error;
  }
  return { success: true };
}

export async function updateNote(id: string, content: string, isSolved?: boolean) {
  const updateData: any = { 'NOTES': content };
  if (isSolved !== undefined) updateData['SOLVED?'] = isSolved;
  
  const { error } = await bhs_supabase.from('debit_NOTES').update(updateData).eq('ID', id);
  if (error) {
    console.error('Error updating note:', error);
    throw error;
  }
  return { success: true };
}

export async function deleteNoteRow(id: string) {
  const { error } = await bhs_supabase.from('debit_NOTES').delete().eq('ID', id);
  if (error) {
    console.error('Error deleting note:', error);
    throw error;
  }
  return { success: true };
}

// --- DEBIT_EMAILS ---
export async function resolveCustomerEmailTargets(customerId: string) {
  try {
    const { data: emailsData, error: emailsError } = await bhs_supabase
      .from('debit_EMILS')
      .select('EMAIL_NAME')
      .eq('CUSTOMER ID', customerId);
      
    if (emailsError) throw emailsError;

    const emails = Array.from(new Set((emailsData || []).flatMap((e: any) => splitEmails(e['EMAIL_NAME']))));
    
    return { customers: [customerId], emails };
  } catch (error) {
    console.error('Error resolving customer email targets:', error);
    return { customers: [], emails: [] };
  }
}

/**
 * All customer emails, one entry per customer.
 * A customer has one row with comma-separated emails; if older data has more
 * than one row for the same customer, their emails are combined.
 * Throws on database errors (use getAllCustomerEmails for the old "empty on error" behaviour).
 */
export async function getAllCustomerEmailsStrict() {
  const data = await fetchAllData(() => bhs_supabase.from('debit_EMILS').select('*'), 'CUSTOMER ID');
  const byCustomer = new Map<string, { customerId: string; emails: string[] }>();
  data.forEach((row: any) => {
    const customerId = String(row['CUSTOMER ID'] ?? '').trim();
    if (!customerId) return;
    const key = normalizeCustomerKey(customerId);
    const entry = byCustomer.get(key) || { customerId, emails: [] };
    splitEmails(row['EMAIL_NAME']).forEach((e) => {
      if (!entry.emails.includes(e)) entry.emails.push(e);
    });
    byCustomer.set(key, entry);
  });
  return Array.from(byCustomer.values())
    .filter((e) => e.emails.length > 0)
    .map((e) => ({ customerId: e.customerId, email: e.emails.join(', ') }));
}

export async function getAllCustomerEmails() {
  try {
    return await getAllCustomerEmailsStrict();
  } catch (error) {
    console.error('Error fetching all customer emails:', error);
    return [];
  }
}

// --- DEBIT_EMAILS_LULU ---
export async function getLuluEmailsStrict() {
  const data = await fetchAllData(() => bhs_supabase.from('debit_EMILS_LULU').select('*'), 'CUSTOMER ID');
  return data.map((row: any) => ({
    customerId: row['CUSTOMER ID'],
    customerCode: row['CUSTOMER CODE'],
    to: row['TO:'],
    cc: row['CC:']
  }));
}

export async function getLuluEmails() {
  try {
    return await getLuluEmailsStrict();
  } catch (error) {
    console.error('Error fetching Lulu emails:', error);
    return [];
  }
}

// --- MIX_DEBIT ---
const MIX_DEBIT_COLUMNS =
  'ID, DATE, "DUE DATE", "PAYMENT DATE", NUMBER, "CUSTOMER ID", DEBIT, CREDIT, "RESIDUAL AMOUNT", MATCHING';
// same without "PAYMENT DATE" (used if the column is not in the table yet)
const MIX_DEBIT_COLUMNS_OLD =
  'ID, DATE, "DUE DATE", NUMBER, "CUSTOMER ID", DEBIT, CREDIT, "RESIDUAL AMOUNT", MATCHING';

// which debit table each module reads (web_DATA_SOURCES); kept for a few seconds so a screen does not ask on every call
let sourceCache: { at: number; map: Map<string, DebitSource> } = { at: 0, map: new Map() };

export async function getDebitSourceFor(moduleId: string): Promise<DebitSource> {
  if (Date.now() - sourceCache.at > 10_000) {
    const { data, error } = await bhs_supabase.from(DATA_SOURCES_TABLE).select('"MODULE_ID", "SOURCE"');
    if (error) {
      // never guess: a wrong table would show the wrong numbers (an older answer is fine for a moment)
      if (sourceCache.at === 0) throw new Error(`Could not read the data source setting: ${error.message}`);
    } else {
      const map = new Map<string, DebitSource>();
      for (const r of (data || []) as any[]) if (isDebitSource(r.SOURCE)) map.set(String(r.MODULE_ID), r.SOURCE);
      sourceCache = { at: Date.now(), map };
    }
  }
  return sourceCache.map.get(moduleId) ?? 'ALL';
}

/** the suppliers transactions table of the module (same choice as its debit ledger) */
export async function getSupplierTableFor(moduleId: string): Promise<string> {
  return SUPPLIER_TABLES[await getDebitSourceFor(moduleId)];
}

/** forget the cached choice (after the setting changed) */
export function resetDebitSourceCache() {
  sourceCache = { at: 0, map: new Map() };
}

/** the debit ledger of the module's table (ALL / DXB, set in Data Base → Data Source) */
export async function getMixDebit(moduleId: string = 'debit') {
  const table = DEBIT_TABLES[await getDebitSourceFor(moduleId)];
  let debitData: any[] = [];
  let debitError = null;
  try {
    debitData = await fetchAllData(() => bhs_supabase.from(table).select(MIX_DEBIT_COLUMNS), 'ID');
  } catch {
    try {
      debitData = await fetchAllData(() => bhs_supabase.from(table).select(MIX_DEBIT_COLUMNS_OLD), 'ID');
    } catch (err) {
      debitError = err;
    }
  }
  if (debitError) {
    console.error(`Error fetching ${table}:`, debitError);
    return [];
  }

  let customersData: any[] = [];
  let customersError = null;
  try {
    customersData = await fetchAllData(() => bhs_supabase.from('bhs_CUSTOMERS').select('"CUSTOMER ID", "CUSTOMER MAIN NAME", "CUSTOMER CITY", "CREDIT LIMIT", "PAYMENT TERM", "CUSTOMER TAG", "CUSTOMER CLASS", "ACCOUNT STATUS", "IS CUSTOMER VENDOR"'), 'CUSTOMER ID');
  } catch (err) {
    customersError = err;
  }

  const customerNameMap = new Map<string, string>();
  const customerCityMap = new Map<string, string>();
  const customerCreditLimitMap = new Map<string, number>();
  const customerPaymentTermMap = new Map<string, number>();
  const customerTagMap = new Map<string, string>();
  const customerClassMap = new Map<string, string>();
  const customerStatusMap = new Map<string, 'ACTIVE' | 'ON_HOLD'>();
  const customerVendorMap = new Map<string, boolean>();
  if (!customersError && customersData) {
    customersData.forEach((row: any) => {
      const id = row['CUSTOMER ID']?.toString().trim();
      const name = row['CUSTOMER MAIN NAME']?.toString().trim();
      const city = row['CUSTOMER CITY']?.toString().trim();
      const limit = Number(row['CREDIT LIMIT']) || 0;
      const paymentTerm = row['PAYMENT TERM'] != null ? Number(row['PAYMENT TERM']) : 90;
      const tag = row['CUSTOMER TAG']?.toString().trim();
      const custClass = row['CUSTOMER CLASS']?.toString().trim();
      const status = row['ACCOUNT STATUS'] === 'ON_HOLD' ? 'ON_HOLD' : 'ACTIVE';
      if (id) {
        if (name) customerNameMap.set(id, name);
        if (city) customerCityMap.set(id, city);
        customerCreditLimitMap.set(id, limit);
        customerPaymentTermMap.set(id, paymentTerm);
        if (tag) customerTagMap.set(id, tag);
        if (custClass) customerClassMap.set(id, custClass);
        customerStatusMap.set(id, status);
        customerVendorMap.set(id, Boolean(row['IS CUSTOMER VENDOR']));
      }
    });
  } else if (customersError) {
    console.error('Error fetching bhs_CUSTOMERS:', customersError);
  }

  return debitData.map((row) => {
    const custId = row['CUSTOMER ID']?.toString().trim() || '';
    const mappedName = customerNameMap.get(custId) || custId || '';
    const mappedCity = customerCityMap.get(custId) || row.CITY || '';

    return {
      id: row.ID,
      date: row.DATE,
      dueDate: row['DUE DATE'],
      paymentDate: row['PAYMENT DATE'] || undefined,
      number: row.NUMBER || '',
      customerId: custId,
      customerName: mappedName, // Mapped from bhs_CUSTOMERS
      city: mappedCity,
      salesRep: mappedCity, // Map CITY to salesRep for frontend compatibility
      debit: Number(row.DEBIT) || 0,
      credit: Number(row.CREDIT) || 0,
      residualAmount: Number(row['RESIDUAL AMOUNT']) || 0,
      matching: row.MATCHING || '',
      creditLimit: customerCreditLimitMap.get(custId) || 0,
      paymentTerm: customerPaymentTermMap.get(custId) ?? 90,
      customerTag: customerTagMap.get(custId) || '',
      customerClass: customerClassMap.get(custId) || '',
      accountStatus: customerStatusMap.get(custId) || 'ACTIVE',
      isCustomerVendor: customerVendorMap.get(custId) || false
    };
  });
}

export async function getSheetData(moduleId: string = 'debit') {
  return getMixDebit(moduleId);
}
