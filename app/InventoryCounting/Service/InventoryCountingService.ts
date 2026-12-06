'use server';
import { requireSession } from '@/lib/session';

import { bhs_supabase } from '@/lib/supabase';

const LIVE_STOCK_CACHE_MS = 60_000;
const PRODUCTS_CACHE_MS = 120_000;

let cachedLiveStockMap: { map: Map<string, number>; expiresAt: number } | null = null;
let cachedCountableProducts: { rows: MixCountProductRow[]; expiresAt: number } | null = null;
let countableProductsInflight: Promise<MixCountProductRow[]> | null = null;
let liveStockInflight: Promise<Map<string, number>> | null = null;

export type CountType = 'Normal' | 'DamageExpire';

export interface ICItem {
  productId: string;
  barcodeName: string;
  productName: string;
  availableQty: number;
  qtyInBox: number;
  countedQty: number;
}

export interface ICRecord {
  rowId: string;
  date: string;
  user: string;
  warehouse: string;
  productId: string;
  barcodeName: string;
  productName: string;
  qtyInBox: number;
  countDetails: string;
  countedQty: number;
  countType: CountType;
}

export interface ICTotalCountItem {
  productId: string;
  barcodeName: string;
  productName: string;
  availableQty: number;
  qtyInBox: number;
  totalCountedQty: number;
  normalQty: number;
  damageQty: number;
  difference: number;
}

export interface ICUserComparisonRow {
  productId: string;
  barcodeName: string;
  productName: string;
  availableQty: number;
  grandTotal: number;
  userQtys: Record<string, number>;
}

type MixCountProductRow = {
  ID?: string;
  'PRODUCT ID': string;
  'PRODUCT BARCODE': string | null;
  'PRODUCT NAME': string;
  'QTY IN BOX': number | null;
};

type MixCountTable =
  | 'bhs_PRODUCTS'
  | 'mix_INVENTORY_COUNT_DETAILS'
  | 'mix_INVENTORY_COUNT_TOTALS';

type MixCountDetailRow = {
  ID: string;
  DATE: string | null;
  USER: string | null;
  WAREHOUSE: string | null;
  'PRODUCT ID': string;
  'QTY IN BOX': number | null;
  'COUNT DETAILS': string | null;
  'COUNTED QTY': number | null;
};

type MixCountDetailRowWithType = MixCountDetailRow & { COUNT_TYPE: string };

type ArchiveTable =
  | 'mix_INVENTORY_COUNT_DETAILS_ARCHIVE'
  | 'mix_INVENTORY_COUNT_TOTALS_ARCHIVE';

export interface ICArchiveHeader {
  archiveId: string;
  countDate: string | null;
  label: string | null;
  detailRowCount: number;
  totalRowCount: number;
  resetLive: boolean;
  closedAt: string;
}

const PRODUCT_SELECT = '"PRODUCT ID","PRODUCT BARCODE","PRODUCT NAME","QTY IN BOX"';
const DETAIL_SELECT =
  'ID,DATE,USER,WAREHOUSE,"PRODUCT ID","QTY IN BOX","COUNT DETAILS","COUNTED QTY"';
const DETAIL_SELECT_WITH_TYPE = `${DETAIL_SELECT},COUNT_TYPE`;
const TOTAL_SELECT = 'ID,"PRODUCT ID",COUNT_TYPE,"COUNTED QTY"';

function parseNum(val: unknown): number {
  const n = parseFloat(String(val ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** Title-case each word for USER / WAREHOUSE display (e.g. "med sabry" → "Med Sabry"). */
function formatICDisplayName(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';

  return raw
    .split(/\s+/)
    .map((word) =>
      word
        .split('-')
        .map((part) => {
          if (!part) return part;
          return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
        })
        .join('-')
    )
    .join(' ');
}

function formatICDateTime(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = String(value).trim();
  if (!raw) return '';

  // Use wall-clock parts from ISO string — DB stores local time without offset correction.
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (isoMatch) {
    const [, year, month, day, hour, minute] = isoMatch;
    return `${day}/${month}/${year} ${hour}:${minute}`;
  }

  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;

  const fmt = (n: number) => String(n).padStart(2, '0');
  return `${fmt(d.getUTCDate())}/${fmt(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${fmt(d.getUTCHours())}:${fmt(d.getUTCMinutes())}`;
}

async function fetchAllMixCountRows<T>(
  table: MixCountTable,
  select: string,
  filter?: { column: string; value: string }
): Promise<T[]> {
  const pageSize = 1000;
  let from = 0;
  const allRows: T[] = [];

  while (true) {
    let query = bhs_supabase.from(table).select(select);
    if (filter) query = query.eq(filter.column, filter.value);

    if (table === 'bhs_PRODUCTS') {
      query = query.eq('IS_COUNTABLE', true);
    }

    // Fixed order so pages never overlap or skip rows
    query = query.order(table === 'bhs_PRODUCTS' ? 'PRODUCT ID' : 'ID', { ascending: true });

    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
}

async function fetchAllArchiveRows<T>(
  table: ArchiveTable,
  archiveId: string,
  select: string,
  filter?: { column: string; value: string }
): Promise<T[]> {
  const pageSize = 1000;
  let from = 0;
  const allRows: T[] = [];

  while (true) {
    let query = bhs_supabase.from(table).select(select).eq('ARCHIVE_ID', archiveId.trim());
    if (filter) query = query.eq(filter.column, filter.value);

    const { data, error } = await query.order('ID', { ascending: true }).range(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
}

async function bulkInsertChunks(
  table: string,
  rows: Record<string, unknown>[],
  chunkSize = 500
): Promise<void> {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await bhs_supabase.from(table).insert(chunk);
    if (error) throw error;
  }
}

async function deleteArchiveSession(archiveId: string): Promise<void> {
  for (const table of [
    'mix_INVENTORY_COUNT_DETAILS_ARCHIVE',
    'mix_INVENTORY_COUNT_TOTALS_ARCHIVE',
    'mix_INVENTORY_COUNT_ARCHIVE',
  ]) {
    const { error } = await bhs_supabase.from(table).delete().eq('ARCHIVE_ID', archiveId);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

async function countArchiveRows(table: ArchiveTable, archiveId: string): Promise<number> {
  const { count, error } = await bhs_supabase
    .from(table)
    .select('ID', { count: 'exact', head: true })
    .eq('ARCHIVE_ID', archiveId);
  if (error) throw error;
  return count ?? 0;
}

/** Deletes exactly these live rows (by ID) — rows added meanwhile are left alone. */
async function deleteLiveRowsByIds(table: 'mix_INVENTORY_COUNT_DETAILS' | 'mix_INVENTORY_COUNT_TOTALS', ids: string[]): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const { error } = await bhs_supabase.from(table).delete().in('ID', chunk);
    if (error) throw new Error(`${table}: ${error.message}`);
    deleted += chunk.length;
  }
  return deleted;
}

function mapArchiveHeader(row: Record<string, unknown>): ICArchiveHeader {
  const countDateRaw = row['COUNT_DATE'];
  return {
    archiveId: String(row['ARCHIVE_ID'] || '').trim(),
    countDate: countDateRaw ? String(countDateRaw).split('T')[0] : null,
    label: row['LABEL'] ? String(row['LABEL']) : null,
    detailRowCount: parseNum(row['DETAIL_ROW_COUNT']),
    totalRowCount: parseNum(row['TOTAL_ROW_COUNT']),
    resetLive: Boolean(row['RESET_LIVE']),
    closedAt: String(row['CLOSED_AT'] || ''),
  };
}

function buildProductMap(products: MixCountProductRow[]): Map<string, MixCountProductRow> {
  return new Map(products.map((p) => [p['PRODUCT ID']?.toString().trim(), p]));
}

async function loadCountableProducts(): Promise<MixCountProductRow[]> {
  const now = Date.now();
  if (cachedCountableProducts && cachedCountableProducts.expiresAt > now) {
    return cachedCountableProducts.rows;
  }
  if (countableProductsInflight) return countableProductsInflight;

  countableProductsInflight = (async () => {
    try {
      const rows = await fetchAllMixCountRows<MixCountProductRow>('bhs_PRODUCTS', PRODUCT_SELECT);
      cachedCountableProducts = { rows, expiresAt: Date.now() + PRODUCTS_CACHE_MS };
      return rows;
    } finally {
      countableProductsInflight = null;
    }
  })();

  return countableProductsInflight;
}

/** Stock per product = the sum of the quantities of its lots (Lots tab, app_INVENTORY_COUNT_LOTS). */
async function loadLotQtyByProduct(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await bhs_supabase
      .from('app_INVENTORY_COUNT_LOTS')
      .select('ID, PRODUCT_ID, QTY')
      .order('ID', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`app_INVENTORY_COUNT_LOTS: ${error.message}`);
    for (const row of data || []) {
      const productId = String(row.PRODUCT_ID ?? '').trim();
      if (!productId) continue;
      map.set(productId, (map.get(productId) || 0) + parseNum(row.QTY));
    }
    if (!data || data.length < pageSize) break;
  }
  return map;
}

/** The Lots tab calls this after an upload / delete so the new quantities show at once. */
export async function invalidateLiveStockCache(): Promise<void> {
  cachedLiveStockMap = null;
}

async function loadAvailableQtyMap(): Promise<Map<string, number>> {
  const now = Date.now();
  if (cachedLiveStockMap && cachedLiveStockMap.expiresAt > now) {
    return cachedLiveStockMap.map;
  }
  if (liveStockInflight) return liveStockInflight;

  liveStockInflight = (async () => {
    try {
      let map = new Map<string, number>();
      try {
        map = await loadLotQtyByProduct();
      } catch (err) {
        console.warn('Error fetching the stock from the lots table:', err);
      }
      cachedLiveStockMap = { map, expiresAt: Date.now() + LIVE_STOCK_CACHE_MS };
      return map;
    } finally {
      liveStockInflight = null;
    }
  })();

  return liveStockInflight;
}

/**
 * Fallback implementation of getProductsBalanceReportData.
 * The original implementation was deleted with InventoryAnalysis.
 * This returns the current stock: the sum of each product's lots (Lots tab).
 */
export async function getProductsBalanceReportData(filters?: { dateTo?: string }): Promise<{ success: boolean; data?: any[]; error?: string }> {
  await requireSession();
  try {
    const { data, error } = await bhs_supabase
      .from('bhs_PRODUCTS')
      .select('PRODUCT ID, PRODUCT NAME, PRODUCT BARCODE');

    if (error) throw error;
    const qtyByProduct = await loadLotQtyByProduct();

    const mapped = (data || []).map((row: any) => ({
      productId: row['PRODUCT ID'] || '',
      productName: row['PRODUCT NAME'] || '',
      barcode: row['PRODUCT BARCODE'] || null,
      endingStock: qtyByProduct.get(String(row['PRODUCT ID'] ?? '').trim()) || 0,
    }));

    return { success: true, data: mapped };
  } catch (error: any) {
    console.error('getProductsBalanceReportData error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Fallback implementation of getProductNamesByIds.
 * Fetches product names for a list of product IDs.
 */
export async function getProductNamesByIds(productIds: string[]): Promise<{ success: boolean; data?: Record<string, string>; error?: string }> {
  await requireSession();
  try {
    if (!productIds || productIds.length === 0) return { success: true, data: {} };

    const { data, error } = await bhs_supabase
      .from('bhs_PRODUCTS')
      .select('PRODUCT ID, PRODUCT NAME')
      .in('PRODUCT ID', productIds);

    if (error) throw error;

    const result: Record<string, string> = {};
    (data || []).forEach((row: any) => {
      const pid = row['PRODUCT ID'];
      if (pid) {
        result[pid] = row['PRODUCT NAME'] || '';
      }
    });

    return { success: true, data: result };
  } catch (error: any) {
    console.error('getProductNamesByIds error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Update the label (note) for a specific archive.
 */
export async function updateArchiveLabel(archiveId: string, newLabel: string): Promise<{ success: boolean; error?: string }> {
  await requireSession();
  try {
    const { error } = await bhs_supabase
      .from('mix_INVENTORY_COUNT_ARCHIVE')
      .update({ LABEL: newLabel })
      .eq('ARCHIVE_ID', archiveId);

    if (error) throw error;
    return { success: true };
  } catch (error: any) {
    console.error('Error in updateArchiveLabel:', error);
    return { success: false, error: error.message };
  }
}
