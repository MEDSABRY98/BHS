'use server';

import { bhs_supabas, bhs_supabase } from '@/app/api/Supabase/supabase';
import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import {
  clearSession,
  createSession,
  getSessionUser,
  hashPassword,
  isActiveUserRow,
  isHashedPassword,
  requireAdmin,
  requireSession,
  toSessionUser,
  verifyPassword,
} from '@/app/Admin/Utils/session';
import { buildAndSaveCache, invalidateMemoryCache } from '@/app/SalesAnalysis/Cache/SalesCache';
import { after } from 'next/server';
import { invalidateMappingCache } from '@/app/SalesAnalysis/Cache/SalesMappingCache';

// ------------------------------------------------------------------------------------------------
// CUSTOMER MERGE ACTIONS
// ------------------------------------------------------------------------------------------------

type MergeCustomerBody = {
  survivorCustomerId?: string;
  sourceCustomerIds?: string[];
  targetMainName?: string;
  targetSubName?: string;
  targetCity?: string;
};

function normalizeId(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

const MERGE_SQL_MISSING =
  'The merge database function is not installed yet. Run sql/merge_functions.sql in Supabase (SQL Editor) once, then try again.';

function isMissingFunction(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === 'PGRST202' || /could not find the function/i.test(error.message || '');
}

function mergeErrorMessage(error: { code?: string; message?: string }): string {
  if (isMissingFunction(error)) return MERGE_SQL_MISSING;
  if (error.code === '42501' || /permission denied for function/i.test(error.message || '')) {
    return 'The server is missing SUPABASE_SERVICE_ROLE_KEY (needed to run merges). Add it in Vercel and redeploy.';
  }
  return error.message || 'Merge failed';
}

/** Rebuilds the Sales cache after the answer is sent (it reads the whole Sales table), so the action does not wait for it. */
async function rebuildSalesCacheSafe(label: string) {
  invalidateMemoryCache();
  invalidateMappingCache();
  const job = async () => {
    try {
      await buildAndSaveCache();
    } catch (cacheError) {
      console.error(`${label} succeeded but sales cache rebuild failed:`, cacheError);
    }
  };
  try {
    after(job);
  } catch {
    void job();
  }
}

/**
 * Merges customers in ONE database transaction (bhs_merge_customers):
 * every table with a CUSTOMER ID / CUSTOMER_ID column is moved to the survivor,
 * then the source customers are deleted. Any error -> nothing is changed.
 */
export async function mergeCustomersAction(body: MergeCustomerBody) {
  await requireSession();
  try {
    const survivorCustomerId = normalizeId(body.survivorCustomerId);
    const sourceCustomerIds = Array.from(new Set((body.sourceCustomerIds || []).map(normalizeId).filter(Boolean)));
    const targetMainName = String(body.targetMainName ?? '').trim();
    const targetSubName = String(body.targetSubName ?? '').trim();
    const targetCity = String(body.targetCity ?? '').trim();

    if (!survivorCustomerId) throw new Error('survivorCustomerId is required');
    if (sourceCustomerIds.length < 1) throw new Error('At least one source customer ID is required');
    if (!targetSubName) throw new Error('targetSubName is required');
    if (sourceCustomerIds.includes(survivorCustomerId)) throw new Error('Source IDs must not include the survivor ID');

    const { data, error } = await getSupabaseAdmin().rpc('bhs_merge_customers', {
      p_survivor: survivorCustomerId,
      p_sources: sourceCustomerIds,
      p_main_name: targetMainName,
      p_sub_name: targetSubName,
      p_city: targetCity,
    });
    if (error) throw new Error(mergeErrorMessage(error));

    await rebuildSalesCacheSafe('Customer merge');

    return {
      success: true,
      survivorCustomerId,
      mergedCount: sourceCustomerIds.length,
      updateSummary: (data || {}) as Record<string, number>,
    };
  } catch (error: any) {
    console.error('mergeCustomersAction error:', error);
    return { success: false, error: error.message };
  }
}

// ------------------------------------------------------------------------------------------------
// SUPPLIER MERGE ACTIONS
// ------------------------------------------------------------------------------------------------

type MergeSupplierBody = {
  survivorSupplierId?: string;
  sourceSupplierIds?: string[];
  targetName?: string;
  targetPaymentTerm?: string | number | null;
};

const SUPPLIER_MERGE_SQL_MISSING =
  'The supplier merge function is not installed yet. Run sql/MergeSuppliers.sql in Supabase (SQL Editor) once, then try again.';

/**
 * Merges suppliers in ONE database transaction (bhs_merge_suppliers):
 * every table with a SUPPLIER ID / SUPPLIER_ID column is moved to the survivor,
 * the survivor gets the final name / payment term, then the source suppliers are deleted.
 * Any error -> nothing is changed.
 */
export async function mergeSuppliersAction(body: MergeSupplierBody) {
  await requireSession();
  try {
    const survivorSupplierId = normalizeId(body.survivorSupplierId);
    const sourceSupplierIds = Array.from(new Set((body.sourceSupplierIds || []).map(normalizeId).filter(Boolean)));
    const targetName = String(body.targetName ?? '').trim();
    const termRaw = String(body.targetPaymentTerm ?? '').trim();

    if (!survivorSupplierId) throw new Error('survivorSupplierId is required');
    if (sourceSupplierIds.length < 1) throw new Error('At least one source supplier ID is required');
    if (!targetName) throw new Error('targetName is required');
    if (sourceSupplierIds.includes(survivorSupplierId)) throw new Error('Source IDs must not include the survivor ID');
    if (termRaw && Number.isNaN(Number(termRaw))) throw new Error('Payment term must be a number');

    const { data, error } = await getSupabaseAdmin().rpc('bhs_merge_suppliers', {
      p_survivor: survivorSupplierId,
      p_sources: sourceSupplierIds,
      p_name: targetName,
      p_term: termRaw || null,
    });
    if (error) throw new Error(isMissingFunction(error) ? SUPPLIER_MERGE_SQL_MISSING : mergeErrorMessage(error));

    return {
      success: true,
      survivorSupplierId,
      mergedCount: sourceSupplierIds.length,
      updateSummary: (data || {}) as Record<string, number>,
    };
  } catch (error: any) {
    console.error('mergeSuppliersAction error:', error);
    return { success: false, error: error.message };
  }
}

// ------------------------------------------------------------------------------------------------
// PRODUCT MERGE ACTIONS
// ------------------------------------------------------------------------------------------------

// Fallback list for updateProductIdCascade when the SQL function isn't installed yet
const PRODUCT_ID_TABLES = [
  { table: 'web_Sales_DB', column: 'PRODUCT ID' },
  { table: 'web_INVENTORY_SCRAB', column: 'PRODUCT ID' },
  { table: 'mix_INVENTORY_COUNT_DETAILS', column: 'PRODUCT ID' },
  { table: 'mix_INVENTORY_COUNT_TOTALS', column: 'PRODUCT ID' },
  { table: 'web_INVENTORY_SCRAB_REPORT', column: 'PRODUCT_ID' },
] as const;

type MergeProductBody = {
  survivorProductId?: string;
  sourceProductIds?: string[];
  targetName?: string;
  targetBarcode?: string;
  targetCategory?: string;
  targetItemCode?: string | number | null;
  targetUnit?: string;
};

async function updateProductIdReferences(
  entry: (typeof PRODUCT_ID_TABLES)[number],
  survivorProductId: string,
  sourceProductId: string
): Promise<number> {
  const { data, error } = await bhs_supabase
    .from(entry.table)
    .update({ [entry.column]: survivorProductId })
    .eq(entry.column, sourceProductId)
    .select('ID');

  if (error) throw new Error(`${entry.table}: ${error.message}`);
  return data?.length ?? 0;
}

/**
 * Merges products in ONE database transaction (bhs_merge_products):
 * every table with a PRODUCT ID / PRODUCT_ID column is moved to the survivor,
 * then the source products are deleted. Any error -> nothing is changed.
 */
export async function mergeProductsAction(body: MergeProductBody) {
  await requireSession();
  try {
    const survivorProductId = normalizeId(body.survivorProductId);
    const sourceProductIds = Array.from(new Set((body.sourceProductIds || []).map(normalizeId).filter(Boolean)));
    const targetName = String(body.targetName ?? '').trim();
    const targetBarcode = String(body.targetBarcode ?? '').trim();
    const targetCategory = String(body.targetCategory ?? '').trim();
    const targetUnit = String(body.targetUnit ?? '').trim();
    const targetItemCodeRaw = body.targetItemCode;
    const targetItemCode =
      targetItemCodeRaw === null || targetItemCodeRaw === undefined || targetItemCodeRaw === ''
        ? null
        : Number(targetItemCodeRaw);

    if (!survivorProductId) throw new Error('survivorProductId is required');
    if (sourceProductIds.length < 1) throw new Error('At least one source product ID is required');
    if (!targetName) throw new Error('targetName is required');
    if (sourceProductIds.includes(survivorProductId)) throw new Error('Source IDs must not include the survivor ID');
    if (targetItemCode !== null && Number.isNaN(targetItemCode)) throw new Error('targetItemCode must be a valid number');

    const { data, error } = await getSupabaseAdmin().rpc('bhs_merge_products', {
      p_survivor: survivorProductId,
      p_sources: sourceProductIds,
      p_name: targetName,
      p_barcode: targetBarcode,
      p_category: targetCategory,
      p_item_code: targetItemCode,
      p_unit: targetUnit,
    });
    if (error) throw new Error(mergeErrorMessage(error));

    await rebuildSalesCacheSafe('Product merge');

    return {
      success: true,
      survivorProductId,
      mergedCount: sourceProductIds.length,
      updateSummary: (data || {}) as Record<string, number>,
    };
  } catch (error: any) {
    console.error('mergeProductsAction error:', error);
    return { success: false, error: error.message };
  }
}

export async function updateProductIdCascade(oldId: string, newId: string) {
  await requireSession();
  if (!oldId || !newId || oldId === newId) return { success: true };

  try {
    const oldIdNormalized = normalizeId(oldId);
    const newIdNormalized = normalizeId(newId);

    // Preferred: one transaction over every table with a PRODUCT ID column
    const { error: rpcError } = await getSupabaseAdmin().rpc('bhs_merge_ids', {
      p_kind: 'product',
      p_survivor: newIdNormalized,
      p_sources: [oldIdNormalized],
    });

    if (rpcError) {
      if (!isMissingFunction(rpcError) && rpcError.code !== '42501') throw new Error(rpcError.message);
      // Fallback (SQL not installed yet): previous table list
      for (const entry of PRODUCT_ID_TABLES) {
        await updateProductIdReferences(entry, newIdNormalized, oldIdNormalized);
      }
    }

    await rebuildSalesCacheSafe('Product ID update');
    return { success: true };
  } catch (error: any) {
    console.error('updateProductIdCascade error:', error);
    return { success: false, error: error.message };
  }
}

// ------------------------------------------------------------------------------------------------
// EMAILS ACTIONS (debit_EMILS)
// ------------------------------------------------------------------------------------------------

export async function fetchNormalEmails() {
  await requireSession();
  try {
    const { data, error } = await bhs_supabase.from('debit_EMILS').select('*');
    if (error) throw error;

    const { data: customersData } = await bhs_supabase.from('bhs_CUSTOMERS').select('"CUSTOMER ID", "CUSTOMER MAIN NAME"');
    const customerMap = new Map();
    if (customersData) {
      customersData.forEach((c: any) => {
        if (c['CUSTOMER ID']) {
          customerMap.set(c['CUSTOMER ID'].toString().trim(), c['CUSTOMER MAIN NAME']);
        }
      });
    }

    const enrichedData = data.map((item: any) => {
      const cid = item['CUSTOMER ID'] ? item['CUSTOMER ID'].toString().trim() : '';
      return {
        ...item,
        'Customer Name': customerMap.get(cid) || item['CUSTOMER ID']
      };
    });

    enrichedData.sort((a, b) => {
      const nameA = (a['Customer Name'] || '').toString();
      const nameB = (b['Customer Name'] || '').toString();
      return nameA.localeCompare(nameB, undefined, { numeric: true, sensitivity: 'base' });
    });

    return { success: true, data: enrichedData };
  } catch (error: any) {
    console.error('Error fetching emails:', error);
    return { success: false, error: error.message };
  }
}

/**
 * One row per customer: emails are stored comma-separated in that row.
 * Adding an email for a customer that already has a row adds it to that row.
 */
export async function addNormalEmail(customerId: string, email: string) {
  await requireSession();
  try {
    const id = String(customerId || '').trim();
    const newEmails = String(email || '').split(/[,;\n]+/).map((e) => e.trim()).filter(Boolean);
    if (!id) throw new Error('Customer is required');
    if (newEmails.length === 0) throw new Error('Email is required');

    const { data: existing, error: findErr } = await bhs_supabase
      .from('debit_EMILS')
      .select('*')
      .eq('CUSTOMER ID', id);
    if (findErr) throw findErr;

    if (existing && existing.length > 0) {
      const merged: string[] = [];
      [...existing.map((r: any) => r['EMAIL_NAME']), ...newEmails].forEach((v) => {
        String(v || '').split(/[,;\n]+/).map((e) => e.trim()).filter(Boolean).forEach((e) => {
          if (!merged.some((m) => m.toLowerCase() === e.toLowerCase())) merged.push(e);
        });
      });
      const keep = existing[0];
      const { data, error } = await bhs_supabase
        .from('debit_EMILS')
        .update({ 'EMAIL_NAME': merged.join(', ') })
        .eq('ID', keep.ID)
        .select();
      if (error) throw error;
      // Old duplicate rows for the same customer are folded into the kept row
      const extraIds = existing.slice(1).map((r: any) => r.ID).filter(Boolean);
      if (extraIds.length > 0) {
        const { error: delErr } = await bhs_supabase.from('debit_EMILS').delete().in('ID', extraIds);
        if (delErr) throw delErr;
      }
      return { success: true, data, mergedIntoExisting: true };
    }

    const { data, error } = await bhs_supabase.from('debit_EMILS').insert({
      'CUSTOMER ID': id,
      'EMAIL_NAME': newEmails.join(', ')
    }).select();

    if (error) throw error;
    return { success: true, data };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateNormalEmail(id: string, customerId: string, email: string) {
  await requireSession();
  try {
    let query = bhs_supabase.from('debit_EMILS').update({
      'CUSTOMER ID': customerId,
      'EMAIL_NAME': email
    });
    
    if (id) {
      query = query.eq('ID', id);
    } else {
      query = query.eq('CUSTOMER ID', customerId); // Fallback
    }

    const { data, error } = await query.select();
    if (error) throw error;
    return { success: true, data };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteNormalEmail(id: string | null, customerId: string | null) {
  await requireSession();
  try {
    let query = bhs_supabase.from('debit_EMILS').delete();
    if (id) {
      query = query.eq('ID', id);
    } else if (customerId) {
      query = query.eq('CUSTOMER ID', customerId);
    } else {
      throw new Error('ID or CUSTOMER ID is required to delete');
    }

    const { error } = await query;
    if (error) throw error;
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

// ------------------------------------------------------------------------------------------------
// LULU EMAILS ACTIONS (debit_EMILS_LULU)
// ------------------------------------------------------------------------------------------------

export async function fetchLuluEmails() {
  await requireSession();
  try {
    const { data, error } = await bhs_supabase.from('debit_EMILS_LULU').select('*');
    if (error) throw error;

    const { data: customersData } = await bhs_supabase.from('bhs_CUSTOMERS').select('"CUSTOMER ID", "CUSTOMER MAIN NAME"');
    const customerMap = new Map();
    if (customersData) {
      customersData.forEach((c: any) => {
        if (c['CUSTOMER ID']) {
          customerMap.set(c['CUSTOMER ID'].toString().trim(), c['CUSTOMER MAIN NAME']);
        }
      });
    }

    const enrichedData = data.map((item: any) => {
      const cid = item['CUSTOMER ID'] ? item['CUSTOMER ID'].toString().trim() : '';
      return {
        ...item,
        'Customer Name': customerMap.get(cid) || item['CUSTOMER ID']
      };
    });

    enrichedData.sort((a, b) => {
      const nameA = (a['Customer Name'] || '').toString();
      const nameB = (b['Customer Name'] || '').toString();
      return nameA.localeCompare(nameB, undefined, { numeric: true, sensitivity: 'base' });
    });

    return { success: true, data: enrichedData };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function addLuluEmail(customerId: string, customerCode: string, to: string, cc: string) {
  await requireSession();
  try {
    const { data: existing, error: findErr } = await bhs_supabase
      .from('debit_EMILS_LULU')
      .select('ID')
      .eq('CUSTOMER ID', String(customerId || '').trim())
      .limit(1);
    if (findErr) throw findErr;
    if (existing && existing.length > 0) {
      throw new Error('This customer already has a Lulu email row — edit that row and add the emails separated by commas.');
    }

    const { data, error } = await bhs_supabase.from('debit_EMILS_LULU').insert({
      'CUSTOMER ID': customerId,
      'CUSTOMER CODE': customerCode,
      'TO:': to,
      'CC:': cc
    }).select();
    
    if (error) throw error;
    return { success: true, data };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateLuluEmail(id: string, customerId: string, customerCode: string, to: string, cc: string) {
  await requireSession();
  try {
    let query = bhs_supabase.from('debit_EMILS_LULU').update({
      'CUSTOMER ID': customerId,
      'CUSTOMER CODE': customerCode,
      'TO:': to,
      'CC:': cc
    });
    
    if (id) {
      query = query.eq('ID', id);
    } else {
      query = query.eq('CUSTOMER ID', customerId);
    }

    const { data, error } = await query.select();
    if (error) throw error;
    return { success: true, data };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteLuluEmail(id: string | null, customerId: string | null) {
  await requireSession();
  try {
    let query = bhs_supabase.from('debit_EMILS_LULU').delete();
    if (id) {
      query = query.eq('ID', id);
    } else if (customerId) {
      query = query.eq('CUSTOMER ID', customerId);
    } else {
      throw new Error('ID or CUSTOMER ID is required to delete');
    }

    const { error } = await query;
    if (error) throw error;
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

// ------------------------------------------------------------------------------------------------
// DEBIT DATABASE ACTIONS (mix_DEBIT bulk operations)
// ------------------------------------------------------------------------------------------------

export async function deleteDebitData() {
  await requireSession();
  try {
    const { error } = await bhs_supabase.from('mix_DEBIT').delete().neq('ID', 0); // Delete all rows
    if (error) throw error;
    
    return { success: true, message: 'All data deleted successfully.' };
  } catch (error: any) {
    console.error('Delete Error:', error);
    return { success: false, error: error.message };
  }
}

export async function uploadDebitData(payload: any[] | string) {
  await requireSession();
  try {
    const data = typeof payload === 'string' ? JSON.parse(payload) : payload;
    if (!data || !Array.isArray(data)) {
      throw new Error('Invalid data format');
    }

    // Validation: Ensure all CUSTOMER IDs exist in bhs_CUSTOMERS, or map names to IDs
    const pageSize = 1000;
    let from = 0;
    const customersData: { 'CUSTOMER ID': string, 'CUSTOMER MAIN NAME': string }[] = [];

    while (true) {
      const { data, error } = await bhs_supabase
        .from('bhs_CUSTOMERS')
        .select('"CUSTOMER ID", "CUSTOMER MAIN NAME"')
        .range(from, from + pageSize - 1);
        
      if (error) {
        throw new Error('Failed to fetch customers for validation: ' + error.message);
      }
      
      if (!data || data.length === 0) break;
      customersData.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }

    const validCustomerIdsMap = new Map<string, string>();
    const nameToIdMap = new Map<string, string>();
    customersData.forEach((c: any) => {
        const id = c['CUSTOMER ID']?.toString().trim();
        const name = c['CUSTOMER MAIN NAME']?.toString().trim();
        if (id) {
            validCustomerIdsMap.set(id.toLowerCase(), id);
            if (name) {
                nameToIdMap.set(name.toLowerCase(), id);
            }
        }
    });

    const invalidEntries = new Set<string>();

    data.forEach((row: any) => {
      const custId = row['CUSTOMER ID']?.toString().trim();
      const custName = row['CUSTOMER NAME']?.toString().trim();

      if (custName) {
          const lowerCustName = custName.toLowerCase();
          if (validCustomerIdsMap.has(lowerCustName)) {
              row['CUSTOMER ID'] = validCustomerIdsMap.get(lowerCustName);
              delete row['CUSTOMER NAME'];
          } else {
              const matchedId = nameToIdMap.get(lowerCustName);
              if (matchedId) {
                  row['CUSTOMER ID'] = matchedId;
                  delete row['CUSTOMER NAME'];
              } else {
                  invalidEntries.add(custName);
              }
          }
      } else if (custId) {
          const lowerCustId = custId.toLowerCase();
          if (validCustomerIdsMap.has(lowerCustId)) {
              row['CUSTOMER ID'] = validCustomerIdsMap.get(lowerCustId);
          } else if (nameToIdMap.has(lowerCustId)) {
              row['CUSTOMER ID'] = nameToIdMap.get(lowerCustId);
          } else {
              invalidEntries.add(custId);
          }
      }
    });

    if (invalidEntries.size > 0) {
      const invalidList = Array.from(invalidEntries).join('\n');
      return { 
        success: false, 
        error: 'Upload stopped! Some Customer Names/IDs do not exist in the Customers database.', 
        details: `Invalid Entries:\n${invalidList}` 
      };
    }

    // Fetch all existing IDs to find the true numeric max
    const { data: allIds } = await bhs_supabase.from('mix_DEBIT').select('ID');
    let currentMaxId = 0;
    if (allIds && allIds.length > 0) {
      allIds.forEach(row => {
        const match = row.ID?.match(/R-(\d+)/);
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > currentMaxId) currentMaxId = num;
        }
      });
    }

    const uploadTimestamp = new Date().toISOString();

    // Upsert or Insert data
    const chunkSize = 1000;
    for (let i = 0; i < data.length; i += chunkSize) {
      const chunk = data.slice(i, i + chunkSize).map((row: any) => {
        const { ID, id, ...rest } = row;
        currentMaxId += 1;
        // Pad with zeros to ensure 4 digits minimum (e.g., R-0001)
        const newId = `R-${currentMaxId.toString().padStart(4, '0')}`;
        return {
          ...rest,
          ID: newId,
          CREATED_AT: uploadTimestamp
        };
      });
      const { error } = await bhs_supabase.from('mix_DEBIT').insert(chunk);
      if (error) throw error;
    }

    return { success: true, message: `${data.length} rows inserted successfully.` };
  } catch (error: any) {
    console.error('Insert Error:', error);
    return { success: false, error: error.message };
  }
}

// ------------------------------------------------------------------------------------------------
// DEBIT UPLOAD IN BATCHES
// The browser validates the file and sends it in small batches, so one request never gets too big
// or too slow (the old single-request upload failed with "An unexpected response was received
// from the server" on large files).
// ------------------------------------------------------------------------------------------------

/** Everything the browser needs before uploading: known customers + the highest R-#### number. */
export async function getDebitUploadContext() {
  await requireSession();
  try {
    const pageSize = 1000;

    const customers: { id: string; name: string }[] = [];
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await bhs_supabase
        .from('bhs_CUSTOMERS')
        .select('"CUSTOMER ID", "CUSTOMER MAIN NAME"')
        .order('CUSTOMER ID')
        .range(from, from + pageSize - 1);
      if (error) throw new Error('Failed to fetch customers for validation: ' + error.message);
      if (!data || data.length === 0) break;
      for (const c of data as any[]) {
        customers.push({ id: String(c['CUSTOMER ID'] ?? ''), name: String(c['CUSTOMER MAIN NAME'] ?? '') });
      }
      if (data.length < pageSize) break;
    }

    // Highest R-number. The numbers are zero-padded, so inside the same digit count the text order is the numeric order:
    // one small query per digit count (in parallel) instead of reading every row of the table.
    let maxId = 0;
    const tops = await Promise.all(
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map(async (digits) => {
        const { data, error } = await bhs_supabase
          .from('mix_DEBIT')
          .select('ID')
          .like('ID', `R-${'_'.repeat(digits)}`)
          .order('ID', { ascending: false })
          .limit(1);
        if (error) throw new Error('Failed to read existing IDs: ' + error.message);
        return String((data as any[])?.[0]?.ID ?? '');
      }),
    );
    for (const id of tops) {
      const match = id.match(/R-(\d+)/);
      if (match) maxId = Math.max(maxId, parseInt(match[1], 10));
    }

    return { success: true as const, customers, maxId };
  } catch (error: any) {
    console.error('Upload context error:', error);
    return { success: false as const, error: error.message as string };
  }
}

/** Inserts one batch. IDs are R-<startNumber>, R-<startNumber+1>, ... */
export async function insertDebitChunk(payload: string, startNumber: number, uploadTimestamp: string) {
  await requireSession();
  try {
    const rows = JSON.parse(payload);
    if (!Array.isArray(rows)) throw new Error('Invalid data format');
    let n = startNumber;
    const chunk = rows.map((row: any) => {
      const { ID, id, 'CUSTOMER NAME': _name, ...rest } = row; // the name was only used to find the CUSTOMER ID
      const newId = `R-${String(n++).padStart(4, '0')}`;
      return { ...rest, ID: newId, CREATED_AT: uploadTimestamp };
    });
    const { error } = await bhs_supabase.from('mix_DEBIT').insert(chunk);
    if (error) throw error;
    return { success: true as const, inserted: chunk.length };
  } catch (error: any) {
    console.error('Insert chunk error:', error);
    return { success: false as const, error: (error?.message as string) || 'Insert failed' };
  }
}

/** Undo a failed upload: removes every row written with this upload timestamp. */
export async function rollbackDebitUpload(uploadTimestamp: string) {
  await requireSession();
  try {
    const { error } = await bhs_supabase.from('mix_DEBIT').delete().eq('CREATED_AT', uploadTimestamp);
    if (error) throw error;
    return { success: true as const };
  } catch (error: any) {
    console.error('Rollback error:', error);
    return { success: false as const, error: (error?.message as string) || 'Rollback failed' };
  }
}

// ------------------------------------------------------------------------------------------------
// USERS ACTIONS (bhs_USERS)
// ------------------------------------------------------------------------------------------------
// All user/auth actions run with the server-only key (getSupabaseAdmin) and
// identify the caller from the signed session cookie (app/Admin/Utils/session.ts).
// Passwords are never returned to the browser.

const USER_PUBLIC_FIELDS = 'ID, NAME, ROLE, AUTHORITY, FULL_DATA_ACCESS';

function stripPassword<T extends Record<string, any>>(row: T): Omit<T, 'PASSWORD'> {
  if (!row) return row;
  const { PASSWORD: _omit, ...rest } = row as any;
  return rest;
}

export async function fetchUsersList() {
  await requireAdmin();
  try {
    const { data: dbUsers, error } = await getSupabaseAdmin()
      .from('bhs_USERS')
      .select(USER_PUBLIC_FIELDS)
      .order('NAME');

    if (error) throw error;
    return { success: true, users: (dbUsers || []).map(toSessionUser) };
  } catch (error: any) {
    console.error('Service Error:', error);
    return { success: false, error: 'Failed to fetch users' };
  }
}

/**
 * Returns the logged-in user (fresh from DB). The `name` argument is kept for
 * backwards compatibility but ignored — the session decides who the user is.
 */
export async function fetchUserSession(_name?: string) {
  try {
    const user = await getSessionUser();
    if (!user) return { success: false, error: 'Not logged in' };
    return { success: true, user };
  } catch (error: any) {
    console.error('Service Error:', error);
    return { success: false, error: error.message || 'Failed to fetch user session' };
  }
}

/** Current logged-in user from the session cookie, or null. */
export async function getCurrentUser() {
  try {
    return await getSessionUser();
  } catch (error) {
    console.error('Service Error:', error);
    return null;
  }
}

export async function logoutAction() {
  await clearSession();
  return { success: true };
}

export async function updateUserRole(name: string, role: string) {
  await requireAdmin();
  try {
    if (!name || role === undefined) {
      return { success: false, error: 'Name and role are required' };
    }

    const { error } = await getSupabaseAdmin()
      .from('bhs_USERS')
      .update({ AUTHORITY: role })
      .eq('NAME', name);

    if (error) throw error;

    return { success: true };
  } catch (error: any) {
    console.error('Service Error:', error);
    return { success: false, error: error.message || 'Failed to update user' };
  }
}

// Passwords live in "bhs_USER_SECRETS" (ID, PASSWORD) — a table the public key
// cannot read. Until the migration SQL has run, the old bhs_USERS.PASSWORD
// column is used as a fallback and moved over on the user's next login.
const SECRETS_TABLE = 'bhs_USER_SECRETS';

// Hashing + moving passwords out of bhs_USERS is OFF by default, because other
// apps (e.g. the Flutter apps) may still check bhs_USERS.PASSWORD as plain text.
// Turn on with env PASSWORD_HASHING=on once every app logs in through this server.
const PASSWORD_HASHING_ENABLED = process.env.PASSWORD_HASHING === 'on';

async function readStoredPassword(userId: string): Promise<{ value: string | null; source: 'secrets' | 'users' | null; secretsAvailable: boolean }> {
  const db = getSupabaseAdmin();
  const { data: secret, error: secretErr } = await db.from(SECRETS_TABLE).select('PASSWORD').eq('ID', userId).maybeSingle();
  const secretsAvailable = !secretErr;
  if (secret?.PASSWORD) return { value: secret.PASSWORD, source: 'secrets', secretsAvailable };

  const { data: legacy } = await db.from('bhs_USERS').select('PASSWORD').eq('ID', userId).maybeSingle();
  if (legacy?.PASSWORD) return { value: legacy.PASSWORD, source: 'users', secretsAvailable };
  return { value: null, source: null, secretsAvailable };
}

async function writePasswordHash(userId: string, hash: string, secretsAvailable?: boolean) {
  const db = getSupabaseAdmin();
  if (!PASSWORD_HASHING_ENABLED) {
    // compatibility mode: keep the value where the other apps expect it
    const { error } = await db.from('bhs_USERS').update({ PASSWORD: hash }).eq('ID', userId);
    if (error) throw new Error(error.message);
    return;
  }
  const useSecrets = secretsAvailable ?? !(await db.from(SECRETS_TABLE).select('ID').limit(1)).error;
  if (useSecrets) {
    const { error } = await db.from(SECRETS_TABLE).upsert({ ID: userId, PASSWORD: hash, UPDATED_AT: new Date().toISOString() });
    if (error) throw new Error(error.message);
    // remove the copy from the readable users table
    await db.from('bhs_USERS').update({ PASSWORD: '' }).eq('ID', userId);
  } else {
    const { error } = await db.from('bhs_USERS').update({ PASSWORD: hash }).eq('ID', userId);
    if (error) throw new Error(error.message);
  }
}

/**
 * Admin only: returns a user's current password so it can be given back to them.
 * Only possible while passwords are stored as plain text (PASSWORD_HASHING off).
 * Reads one user at a time — passwords are never included in user lists.
 */
export async function adminRevealPassword(id: string): Promise<{ ok: true; password: string } | { ok: false; reason: 'none' | 'hashed' }> {
  await requireAdmin();
  const stored = await readStoredPassword(id);
  if (!stored.value) return { ok: false, reason: 'none' };
  if (isHashedPassword(stored.value)) return { ok: false, reason: 'hashed' };
  return { ok: true, password: stored.value };
}

function storableNewPassword(plain: string) {
  return PASSWORD_HASHING_ENABLED ? hashPassword(plain) : plain;
}

export async function verifyUserCredentials(name: string, password?: string) {
  try {
    if (!name || !password) {
      return { success: false, error: 'Name and password are required' };
    }

    const { data: row, error } = await getSupabaseAdmin()
      .from('bhs_USERS')
      .select('*') // '*' so IS_ACTIVE is read when the column exists (and nothing breaks before)
      .eq('NAME', name)
      .maybeSingle();

    if (error) throw error;
    if (!row) return { success: false, error: 'Invalid credentials' };

    const stored = await readStoredPassword((row as any).ID);
    const check = verifyPassword(password, stored.value);
    if (!check.ok) return { success: false, error: 'Invalid credentials' };
    // inactive: the same answer as a wrong password, so the user is not told he was stopped
    if (!isActiveUserRow(row)) return { success: false, error: 'Invalid credentials' };

    // Upgrade plain text -> hash, and move it out of bhs_USERS (best effort)
    if (PASSWORD_HASHING_ENABLED && (check.legacy || stored.source === 'users')) {
      try {
        await writePasswordHash((row as any).ID, check.legacy ? hashPassword(password) : String(stored.value), stored.secretsAvailable);
      } catch (e: any) {
        console.warn('Password upgrade failed:', e?.message || e);
      }
    }

    const user = toSessionUser(row);
    await createSession({ id: user.id, name: user.name });
    return { success: true, user };
  } catch (error: any) {
    console.error('Service Error:', error);
    return { success: false, error: 'Internal server error' };
  }
}

// ------------------------------------------------------------------------------------------------
// USERS DB MANAGEMENT (admin only) — used by DataBase/Users
// ------------------------------------------------------------------------------------------------

export async function adminListUsers(search: string = '') {
  await requireAdmin();
  let query = getSupabaseAdmin().from('bhs_USERS').select('*');
  const term = String(search || '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF\u00AD]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[%,()]/g, '');
  if (term) query = query.or(`NAME.ilike.%${term}%,ID.ilike.%${term}%`);
  const { data, error } = await query.order('NAME');
  if (error) throw new Error(error.message);
  return (data || []).map(stripPassword);
}

const inactiveColumnError = (error: any) =>
  /IS_ACTIVE/i.test(String(error?.message || ''))
    ? new Error('The IS_ACTIVE column is not created yet. Run: alter table "bhs_USERS" add column if not exists "IS_ACTIVE" boolean not null default true;')
    : new Error(error?.message || 'Database error');

export async function adminSaveUser(
  fields: {
    NAME: string;
    ROLE: string;
    USER_TYPE: string;
    PASSWORD?: string;
    IS_IN_OFFICE: boolean;
    CANCEL_AUTHORITY: boolean;
    CITY: string;
    FULL_DATA_ACCESS: string;
    /** mobile apps (BHS App) the user can open; null = every app */
    MOBILE_APPS?: string[] | null;
    /** false = the user can't log in (kept in the database) */
    IS_ACTIVE?: boolean;
  },
  editingId?: string | null
) {
  const admin = await requireAdmin();
  const db = getSupabaseAdmin();
  const { PASSWORD, ...rest } = fields;
  const payload: Record<string, any> = { ...rest };
  if (payload.IS_ACTIVE === undefined) delete payload.IS_ACTIVE;
  else payload.IS_ACTIVE = payload.IS_ACTIVE !== false;
  if (editingId && String(editingId) === String(admin.id) && payload.IS_ACTIVE === false) throw new Error('You cannot make your own account inactive');
  if (payload.MOBILE_APPS !== undefined && payload.MOBILE_APPS !== null) {
    payload.MOBILE_APPS = Array.from(
      new Set((payload.MOBILE_APPS as string[]).map((a) => String(a).trim().toLowerCase()).filter(Boolean)),
    );
  }
  const newPassword = String(PASSWORD || '');

  if (editingId) {
    const { data, error } = await db.from('bhs_USERS').update(payload).eq('ID', editingId).select('*').single();
    if (error) throw inactiveColumnError(error);
    if (newPassword) await writePasswordHash(editingId, storableNewPassword(newPassword));
    return stripPassword(data);
  }

  if (!newPassword) throw new Error('Password is required for a new user');

  const { data: maxIdData, error: maxIdError } = await db.from('bhs_USERS_MAX_ID').select('ID').single();
  if (maxIdError && maxIdError.code !== 'PGRST116') throw new Error(maxIdError.message);

  let nextNum = 1;
  const match = String(maxIdData?.ID || '').match(/^R-(\d+)$/i);
  if (match) nextNum = parseInt(match[1], 10) + 1;
  const nextId = `R-${String(nextNum).padStart(4, '0')}`;

  const { data, error } = await db.from('bhs_USERS').insert({ ID: nextId, ...payload, PASSWORD: '' }).select('*').single();
  if (error) throw inactiveColumnError(error);
  await writePasswordHash(nextId, storableNewPassword(newPassword));
  return stripPassword(data);
}

/** Admin: make a user active / inactive (inactive = can't log in, the account and its data stay). */
export async function adminSetUserActive(id: string, active: boolean) {
  const admin = await requireAdmin();
  if (!id) throw new Error('User is required');
  if (!active && String(id) === String(admin.id)) throw new Error('You cannot make your own account inactive');
  const { data, error } = await getSupabaseAdmin().from('bhs_USERS').update({ IS_ACTIVE: !!active }).eq('ID', id).select('*').single();
  if (error) throw inactiveColumnError(error);
  return stripPassword(data);
}

export async function adminDeleteUser(id: string) {
  const admin = await requireAdmin();
  if (String(id) === String(admin.id)) throw new Error('You cannot delete your own account');
  const db = getSupabaseAdmin();
  const { error } = await db.from('bhs_USERS').delete().eq('ID', id);
  if (error) throw new Error(error.message);
  await db.from(SECRETS_TABLE).delete().eq('ID', id); // ignore if table not created yet
  return { success: true };
}

export async function adminGetUserSignature(id: string) {
  await requireAdmin();
  const { data, error } = await getSupabaseAdmin().from('bhs_USERS').select('SIGNATURE').eq('ID', id).single();
  if (error) throw new Error(error.message);
  return (data?.SIGNATURE as string) || null;
}

export async function adminSaveUserSignature(id: string, signatureBase64: string) {
  await requireAdmin();
  const { error } = await getSupabaseAdmin().from('bhs_USERS').update({ SIGNATURE: signatureBase64 }).eq('ID', id);
  if (error) throw new Error(error.message);
  return { success: true };
}
