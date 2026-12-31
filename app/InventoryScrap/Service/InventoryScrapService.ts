'use server';
import { newRowId } from '@/app/Components/Ids/RowId';
import { requireSession } from '@/app/Admin/Utils/Session';

import { bhs_supabas } from '@/app/api/Supabase/Supabase';

// ==========================================
// Types
// ==========================================

export interface ScrapEntry {
  ID: string;
  'PRODUCT ID': string;
  'PRODUCT BARCODE': string;
  'PRODUCT NAME': string;
  QTY: number;
  REASON: 'EXPIRED' | 'DAMAGED';
  CREATED_AT: string;
  SESSION_ID: string;
  REPORT_ID?: string | null;
}

export interface Product {
  ID: string;
  'PRODUCT ID': string;
  'PRODUCT NAME': string;
  'PRODUCT BARCODE': string;
  'ITEM CODE'?: number | null;
}

type ProductLookup = {
  'PRODUCT ID': string;
  'PRODUCT BARCODE': string;
  'PRODUCT NAME': string;
  'PRODUCT COST'?: number | null;
};

const REPORT_TABLE = 'web_INVENTORY_SCRAB_REPORT';

/** Reads every row (Supabase returns max 1000 per request) with a fixed order. */
async function fetchAllRows<T = any>(table: string, select: string, orderBy: string): Promise<T[]> {
  const out: T[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await bhs_supabas
      .from(table)
      .select(select)
      .order(orderBy, { ascending: true })
      .range(from, from + size - 1);
    if (error) throw error;
    out.push(...((data || []) as T[]));
    if (!data || data.length < size) break;
  }
  return out;
}

/** Full product catalog keyed by PRODUCT ID (paginated — Supabase caps at 1000/page). */
async function fetchProductLookupMap(): Promise<Map<string, ProductLookup>> {
  const productMap = new Map<string, ProductLookup>();
  let page = 0;
  const pageSize = 1000;
  let hasMore = true;

  while (hasMore) {
    const start = page * pageSize;
    const end = start + pageSize - 1;
    const { data, error } = await bhs_supabas
      .from('bhs_PRODUCTS')
      .select('"PRODUCT ID", "PRODUCT BARCODE", "PRODUCT NAME", "PRODUCT COST"')
      .range(start, end);

    if (error) throw error;

    if (data && data.length > 0) {
      data.forEach((p: ProductLookup) => {
        const id = p['PRODUCT ID'];
        if (id == null || id === '') return;
        productMap.set(String(id).trim(), p);
      });
      if (data.length < pageSize) {
        hasMore = false;
      } else {
        page++;
      }
    } else {
      hasMore = false;
    }
  }

  return productMap;
}

/**
 * Resolve catalog product for a scrap/report PRODUCT_ID.
 * Supports current numeric IDs and legacy Odoo external IDs:
 * `__export__.product_product_10070_c5fd6181` → `10070`
 */
function resolveProduct(
  productId: unknown,
  productMap: Map<string, ProductLookup>,
): ProductLookup | undefined {
  if (productId == null || productId === '') return undefined;
  const key = String(productId).trim();
  const direct = productMap.get(key);
  if (direct) return direct;

  const odooMatch = key.match(/product_product_(\d+)/i);
  if (odooMatch) return productMap.get(odooMatch[1]);

  return undefined;
}

function enrichScrapWithProduct(
  entry: any,
  productId: unknown,
  productMap: Map<string, ProductLookup>,
) {
  const p = resolveProduct(productId, productMap);
  return {
    ...entry,
    'PRODUCT BARCODE': p?.['PRODUCT BARCODE'] || '',
    'PRODUCT NAME': p?.['PRODUCT NAME'] || 'Unknown Product',
    'PRODUCT COST': Number(p?.['PRODUCT COST'] || 0),
  };
}


// ==========================================
// Products Actions
// ==========================================

export async function fetchAllProductsForScrap(): Promise<Product[]> {
  await requireSession();
  try {
    let allProducts: Product[] = [];
    let page = 0;
    const pageSize = 1000;
    let hasMore = true;

    while (hasMore) {
      const start = page * pageSize;
      const end = start + pageSize - 1;
      const { data, error } = await bhs_supabas
        .from('bhs_PRODUCTS')
        .select('*')
        .order('PRODUCT NAME')
        .range(start, end);

      if (error) throw error;

      if (data && data.length > 0) {
        allProducts = [...allProducts, ...data];
        if (data.length < pageSize) {
          hasMore = false;
        } else {
          page++;
        }
      } else {
        hasMore = false;
      }
    }

    return allProducts;
  } catch (error: any) {
    console.error('Error fetching products for scrap:', error);
    throw new Error(error.message || 'Failed to fetch products');
  }
}

export async function updateProductCosts(costs: { productId: string; cost: number }[]) {
  await requireSession();
  try {
    for (const item of costs) {
      const { error } = await bhs_supabas
        .from('bhs_PRODUCTS')
        .update({ 'PRODUCT COST': item.cost })
        .eq('PRODUCT ID', item.productId);

      if (error) {
        console.error(`Error updating cost for ${item.productId}:`, error);
        throw error;
      }
    }
    return { success: true };
  } catch (error: any) {
    console.error('Error updating product costs:', error);
    throw new Error(error.message || 'Failed to update product costs');
  }
}

// ==========================================
// Report Actions
// ==========================================

export async function fetchSavedScrapReports() {
  await requireSession();
  try {
    // All report lines (no 1000-row cap), newest first by insert order
    const scrapData = (await fetchAllRows<any>(REPORT_TABLE, '*', 'SEQ'))
      .reverse();

    if (scrapData.length === 0) {
      return [];
    }

    const productMap = await fetchProductLookupMap();

    return scrapData.map((entry: any) =>
      enrichScrapWithProduct(entry, entry.PRODUCT_ID, productMap)
    );
  } catch (error: any) {
    console.error('Error fetching saved reports:', error);
    throw new Error(error.message || 'Failed to fetch saved reports');
  }
}

export async function saveDirectScrapReport(items: { productId: string; qty: number; reason: string; unit: string }[]): Promise<{ reportId: string }> {
  await requireSession();
  try {
    if (!items || items.length === 0) {
      throw new Error('No items to save.');
    }

    const currentYear = new Date().getFullYear();
    const reportPattern = new RegExp(`^SCR-${currentYear}-(\\d+)$`);

    // The report number is worked out from every existing line. If another save took the
    // same number at the same moment, this one removes its lines and takes the next number.
    let nextReportId = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await fetchAllRows<{ ID: string; REPORT_ID: string | null }>(REPORT_TABLE, 'ID, REPORT_ID', 'ID');
      const maxReportNum = existing.reduce((max, r) => {
        const m = String(r.REPORT_ID || '').match(reportPattern);
        return m ? Math.max(max, parseInt(m[1], 10)) : max;
      }, 0);

      nextReportId = `SCR-${currentYear}-${String(maxReportNum + 1).padStart(4, '0')}`;

      const insertPayload = items.map((item) => ({
        ID: newRowId(),
        REPORT_ID: nextReportId,
        PRODUCT_ID: item.productId,
        UNIT: item.unit,
        QTY: item.qty,
        REASON: item.reason,
      }));

      const { error } = await bhs_supabas.from(REPORT_TABLE).insert(insertPayload);
      if (error) throw error;

      const myIds = insertPayload.map((r) => r.ID);
      const { data: sameNumber, error: checkError } = await bhs_supabas.from(REPORT_TABLE).select('ID').eq('REPORT_ID', nextReportId);
      if (checkError) throw checkError;
      if ((sameNumber || []).length > myIds.length) {
        const { error: undoError } = await bhs_supabas.from(REPORT_TABLE).delete().in('ID', myIds);
        if (undoError) throw undoError;
        await new Promise((resolve) => setTimeout(resolve, 100 + Math.random() * 400));
        continue;
      }

      return { reportId: nextReportId };
    }
    throw new Error('Could not reserve a report number, please try again.');
  } catch (error: any) {
    console.error('Error saving direct scrap report:', error);
    throw new Error(error.message || 'Failed to save direct scrap report');
  }
}

/**
 * Edit a saved report: changed rows are updated in place, removed rows are deleted and new rows
 * get the next free row numbers. The report number and its date stay the same.
 */
export async function updateScrapReport(
  reportId: string,
  items: { rowId?: string | null; productId: string; qty: number; reason: string; unit: string }[],
): Promise<{ success: true }> {
  await requireSession();
  const rid = String(reportId || '').trim();
  if (!/^SCR-\d{4}-\d+$/.test(rid)) throw new Error('Invalid report number');
  if (!Array.isArray(items) || items.length === 0) throw new Error('A report needs at least one item — delete the report instead.');

  const clean = items.map((it, i) => {
    const qty = Number(it?.qty);
    const reason = String(it?.reason || '').toUpperCase();
    if (!String(it?.productId || '').trim()) throw new Error(`Item ${i + 1}: product is missing`);
    if (!(qty > 0)) throw new Error(`Item ${i + 1}: quantity must be greater than zero`);
    if (reason !== 'EXPIRED' && reason !== 'DAMAGED') throw new Error(`Item ${i + 1}: invalid reason`);
    return { rowId: it?.rowId ? String(it.rowId) : '', productId: String(it.productId).trim(), qty, reason, unit: String(it?.unit || 'PCS') };
  });

  try {
    const { data: current, error: curErr } = await bhs_supabas.from(REPORT_TABLE).select('ID, CREATED_AT').eq('REPORT_ID', rid);
    if (curErr) throw curErr;
    if (!current || current.length === 0) throw new Error(`Report ${rid} no longer exists`);
    const existingIds = new Set(current.map((r: any) => String(r.ID)));
    const createdAt = current.map((r: any) => r.CREATED_AT).filter(Boolean).sort()[0] || null;

    // 1) update kept rows
    const kept = clean.filter((c) => c.rowId && existingIds.has(c.rowId));
    for (const c of kept) {
      const { error } = await bhs_supabas
        .from(REPORT_TABLE)
        .update({ PRODUCT_ID: c.productId, QTY: c.qty, REASON: c.reason, UNIT: c.unit })
        .eq('ID', c.rowId)
        .eq('REPORT_ID', rid);
      if (error) throw error;
    }

    // 2) delete removed rows
    const keptIds = new Set(kept.map((c) => c.rowId));
    const removed = Array.from(existingIds).filter((id) => !keptIds.has(id));
    if (removed.length) {
      const { error } = await bhs_supabas.from(REPORT_TABLE).delete().eq('REPORT_ID', rid).in('ID', removed);
      if (error) throw error;
    }

    // 3) insert new rows (same report number and date); retry if row numbers were taken meanwhile
    const added = clean.filter((c) => !c.rowId || !existingIds.has(c.rowId));
    if (added.length) {
      const payload = added.map((c) => ({
        ID: newRowId(),
        REPORT_ID: rid,
        PRODUCT_ID: c.productId,
        UNIT: c.unit,
        QTY: c.qty,
        REASON: c.reason,
        ...(createdAt ? { CREATED_AT: createdAt } : {}),
      }));
      const { error } = await bhs_supabas.from(REPORT_TABLE).insert(payload);
      if (error) throw error;
    }
    return { success: true };
  } catch (error: any) {
    console.error('Error updating scrap report:', error);
    throw new Error(error.message || 'Failed to update the report');
  }
}

/**
 * Saves the scrap reason and the disposal method of a report (written on every line of the report,
 * so they are remembered and filled in the next time the PDF is downloaded).
 * Needs the columns SCRAP_REASON and DISPOSAL_METHOD on web_INVENTORY_SCRAB_REPORT.
 */
export async function saveScrapReportDetails(reportId: string, scrapReason: string, disposalMethod: string): Promise<{ success: true }> {
  await requireSession();
  const rid = String(reportId || '').trim();
  if (!/^SCR-\d{4}-\d+$/.test(rid)) throw new Error('Invalid report number');
  try {
    const { error } = await bhs_supabas
      .from(REPORT_TABLE)
      .update({ SCRAP_REASON: String(scrapReason || '').trim(), DISPOSAL_METHOD: String(disposalMethod || '').trim() })
      .eq('REPORT_ID', rid);
    if (error) throw error;
    return { success: true };
  } catch (error: any) {
    console.error('Error saving scrap report details:', error);
    throw new Error(error.message || 'Failed to save the report details');
  }
}

export async function deleteScrapReport(reportId: string) {
  await requireSession();
  try {
    const { error } = await bhs_supabas
      .from('web_INVENTORY_SCRAB_REPORT')
      .delete()
      .eq('REPORT_ID', reportId);

    if (error) throw error;
    return { success: true };
  } catch (error: any) {
    console.error('Error deleting report:', error);
    throw new Error(error.message || 'Failed to delete report from database.');
  }
}
