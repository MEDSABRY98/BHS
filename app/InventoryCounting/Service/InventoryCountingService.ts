'use server';
import { requireSession } from '@/app/Admin/Utils/session';

import { bhs_supabase } from '@/app/api/Supabase/supabase';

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

function invalidateCountableProductsCache() {
  cachedCountableProducts = null;
}

function buildICTotalItems(
  products: MixCountProductRow[],
  totals: { 'PRODUCT ID': string; 'COUNTED QTY': number | null }[],
  liveStockMap: Map<string, number>
): ICItem[] {
  const totalMap = new Map(
    totals.map((t) => [t['PRODUCT ID']?.toString().trim(), parseNum(t['COUNTED QTY'])])
  );

  return products
    .map((p) => {
      const pid = p['PRODUCT ID']?.toString().trim() || '';
      return {
        productId: pid,
        barcodeName: p['PRODUCT BARCODE']?.toString().trim() || '',
        productName: p['PRODUCT NAME']?.toString().trim() || '',
        availableQty: liveStockMap.get(pid) || 0,
        qtyInBox: parseNum(p['QTY IN BOX']),
        countedQty: totalMap.get(pid) || 0,
      };
    })
    .filter((item) => item.productName)
    .sort((a, b) => a.productName.localeCompare(b.productName));
}

function buildICRecords(
  details: MixCountDetailRow[],
  productMap: Map<string, MixCountProductRow>,
  countType: CountType
): ICRecord[] {
  return details
    .map((row) => {
      const productId = row['PRODUCT ID']?.toString().trim() || '';
      const product = productMap.get(productId);
      return {
        rowId: row.ID || '',
        date: formatICDateTime(row.DATE),
        user: formatICDisplayName(row.USER),
        warehouse: formatICDisplayName(row.WAREHOUSE),
        productId,
        barcodeName: product?.['PRODUCT BARCODE']?.toString().trim() || '',
        productName: product?.['PRODUCT NAME']?.toString().trim() || '',
        qtyInBox: parseNum(row['QTY IN BOX'] ?? product?.['QTY IN BOX']),
        countDetails: row['COUNT DETAILS']?.toString() || '',
        countedQty: parseNum(row['COUNTED QTY']),
        countType,
      };
    })
    .filter((record) => record.productId);
}

async function generateNextRowId(table: 'mix_INVENTORY_COUNT_TOTALS'): Promise<string> {
  // Numeric max (text order would put R-9999 above R-10000)
  const rows = await fetchAllMixCountRows<{ ID: string }>(table, 'ID');
  const maxNum = rows.reduce((max, r) => {
    const m = String(r.ID || '').trim().match(/^R-(\d+)$/i);
    return m ? Math.max(max, parseInt(m[1], 10)) : max;
  }, 0);
  return `R-${String(maxNum + 1).padStart(4, '0')}`;
}

async function recalcICTotalForProduct(productId: string, countType: CountType): Promise<void> {
  const { data: details, error: detailsError } = await bhs_supabase
    .from('mix_INVENTORY_COUNT_DETAILS')
    .select('"COUNTED QTY"')
    .eq('PRODUCT ID', productId.trim())
    .eq('COUNT_TYPE', countType);

  if (detailsError) throw detailsError;

  const sum = (details || []).reduce(
    (acc, row) => acc + parseNum((row as Record<string, unknown>)['COUNTED QTY']),
    0
  );

  const { data: existing, error: existingError } = await bhs_supabase
    .from('mix_INVENTORY_COUNT_TOTALS')
    .select('ID')
    .eq('PRODUCT ID', productId.trim())
    .eq('COUNT_TYPE', countType)
    .limit(1);

  if (existingError) throw existingError;

  if (existing && existing.length > 0) {
    const { error } = await bhs_supabase
      .from('mix_INVENTORY_COUNT_TOTALS')
      .update({ 'COUNTED QTY': sum })
      .eq('ID', existing[0].ID);
    if (error) throw error;
  } else if (sum > 0) {
    const nextId = await generateNextRowId('mix_INVENTORY_COUNT_TOTALS');
    const { error } = await bhs_supabase.from('mix_INVENTORY_COUNT_TOTALS').insert({
      ID: nextId,
      'PRODUCT ID': productId.trim(),
      COUNT_TYPE: countType,
      'COUNTED QTY': sum,
    });
    if (error) throw error;
  }
}

/** Combined Normal + Damage totals with live available stock. */
export async function fetchICTotalCountData() {
  await requireSession();
  try {
    const [products, normalTotals, damageTotals, liveStockMap] = await Promise.all([
      loadCountableProducts(),
      fetchAllMixCountRows<{ 'PRODUCT ID': string; 'COUNTED QTY': number | null }>(
        'mix_INVENTORY_COUNT_TOTALS',
        '"PRODUCT ID","COUNTED QTY"',
        { column: 'COUNT_TYPE', value: 'Normal' }
      ),
      fetchAllMixCountRows<{ 'PRODUCT ID': string; 'COUNTED QTY': number | null }>(
        'mix_INVENTORY_COUNT_TOTALS',
        '"PRODUCT ID","COUNTED QTY"',
        { column: 'COUNT_TYPE', value: 'DamageExpire' }
      ),
      loadAvailableQtyMap(),
    ]);

    const normalMap = new Map(
      normalTotals.map((t) => [t['PRODUCT ID']?.toString().trim(), parseNum(t['COUNTED QTY'])])
    );
    const damageMap = new Map(
      damageTotals.map((t) => [t['PRODUCT ID']?.toString().trim(), parseNum(t['COUNTED QTY'])])
    );

    const data: ICTotalCountItem[] = products
      .map((p) => {
        const pid = p['PRODUCT ID']?.toString().trim() || '';
        const normalQty = normalMap.get(pid) || 0;
        const damageQty = damageMap.get(pid) || 0;
        const totalCountedQty = normalQty + damageQty;
        const availableQty = liveStockMap.get(pid) || 0;
        return {
          productId: pid,
          barcodeName: p['PRODUCT BARCODE']?.toString().trim() || '',
          productName: p['PRODUCT NAME']?.toString().trim() || '',
          availableQty,
          qtyInBox: parseNum(p['QTY IN BOX']),
          totalCountedQty,
          normalQty,
          damageQty,
          difference: totalCountedQty - availableQty,
        };
      })
      .filter((item) => item.productName)
      .sort((a, b) => a.productName.localeCompare(b.productName));

    return { success: true, data };
  } catch (error: any) {
    console.error('Error in fetchICTotalCountData:', error);
    return { success: false, error: 'Failed to fetch total count data', details: error.message };
  }
}

/** Per-user comparison — official grand total + detail sums by USER (Normal + Damage). */
export async function fetchICUserComparisonData() {
  await requireSession();
  try {
    const [products, normalTotals, damageTotals, normalDetails, damageDetails, liveStockMap] =
      await Promise.all([
        loadCountableProducts(),
        fetchAllMixCountRows<{ 'PRODUCT ID': string; 'COUNTED QTY': number | null }>(
          'mix_INVENTORY_COUNT_TOTALS',
          '"PRODUCT ID","COUNTED QTY"',
          { column: 'COUNT_TYPE', value: 'Normal' }
        ),
        fetchAllMixCountRows<{ 'PRODUCT ID': string; 'COUNTED QTY': number | null }>(
          'mix_INVENTORY_COUNT_TOTALS',
          '"PRODUCT ID","COUNTED QTY"',
          { column: 'COUNT_TYPE', value: 'DamageExpire' }
        ),
        fetchAllMixCountRows<MixCountDetailRow>(
          'mix_INVENTORY_COUNT_DETAILS',
          DETAIL_SELECT,
          { column: 'COUNT_TYPE', value: 'Normal' }
        ),
        fetchAllMixCountRows<MixCountDetailRow>(
          'mix_INVENTORY_COUNT_DETAILS',
          DETAIL_SELECT,
          { column: 'COUNT_TYPE', value: 'DamageExpire' }
        ),
        loadAvailableQtyMap(),
      ]);

    const productMap = buildProductMap(products);
    const normalMap = new Map(
      normalTotals.map((t) => [t['PRODUCT ID']?.toString().trim(), parseNum(t['COUNTED QTY'])])
    );
    const damageMap = new Map(
      damageTotals.map((t) => [t['PRODUCT ID']?.toString().trim(), parseNum(t['COUNTED QTY'])])
    );

    const normalRecords = buildICRecords(normalDetails, productMap, 'Normal');
    const damageRecords = buildICRecords(damageDetails, productMap, 'DamageExpire');
    const allRecords = [...normalRecords, ...damageRecords];

    const userSet = new Set<string>();
    allRecords.forEach((r) => {
      if (r.user) userSet.add(r.user);
    });
    const users = Array.from(userSet).sort((a, b) => a.localeCompare(b));

    const userQtyByProduct = new Map<string, Record<string, number>>();
    allRecords.forEach((record) => {
      if (!record.productId || !record.user) return;
      const byUser = userQtyByProduct.get(record.productId) || {};
      byUser[record.user] = (byUser[record.user] || 0) + record.countedQty;
      userQtyByProduct.set(record.productId, byUser);
    });

    const data: ICUserComparisonRow[] = products
      .map((p) => {
        const pid = p['PRODUCT ID']?.toString().trim() || '';
        const grandTotal = (normalMap.get(pid) || 0) + (damageMap.get(pid) || 0);
        return {
          productId: pid,
          barcodeName: p['PRODUCT BARCODE']?.toString().trim() || '',
          productName: p['PRODUCT NAME']?.toString().trim() || '',
          availableQty: liveStockMap.get(pid) || 0,
          grandTotal,
          userQtys: userQtyByProduct.get(pid) || {},
        };
      })
      .filter((item) => item.productName)
      .sort((a, b) => a.productName.localeCompare(b.productName));

    return { success: true, data, users, normalRecords, damageRecords };
  } catch (error: any) {
    console.error('Error in fetchICUserComparisonData:', error);
    return {
      success: false,
      error: 'Failed to fetch user comparison data',
      details: error.message,
    };
  }
}

/**
 * Lightweight detail records for user/warehouse scope filters.
 * Does not rebuild product×stock tables or call live stock.
 */
export async function fetchICDetailRecords() {
  await requireSession();
  try {
    const [products, normalDetails, damageDetails] = await Promise.all([
      loadCountableProducts(),
      fetchAllMixCountRows<MixCountDetailRow>(
        'mix_INVENTORY_COUNT_DETAILS',
        DETAIL_SELECT,
        { column: 'COUNT_TYPE', value: 'Normal' }
      ),
      fetchAllMixCountRows<MixCountDetailRow>(
        'mix_INVENTORY_COUNT_DETAILS',
        DETAIL_SELECT,
        { column: 'COUNT_TYPE', value: 'DamageExpire' }
      ),
    ]);

    const productMap = buildProductMap(products);
    return {
      success: true as const,
      normalRecords: buildICRecords(normalDetails, productMap, 'Normal'),
      damageRecords: buildICRecords(damageDetails, productMap, 'DamageExpire'),
    };
  } catch (error: any) {
    console.error('Error in fetchICDetailRecords:', error);
    return {
      success: false as const,
      error: 'Failed to fetch IC detail records',
      details: error.message,
    };
  }
}

export async function fetchArchivedICDetailRecords(archiveId: string) {
  await requireSession();
  try {
    const [products, normalDetails, damageDetails] = await Promise.all([
      loadCountableProducts(),
      fetchAllArchiveRows<MixCountDetailRow>(
        'mix_INVENTORY_COUNT_DETAILS_ARCHIVE',
        archiveId,
        DETAIL_SELECT,
        { column: 'COUNT_TYPE', value: 'Normal' }
      ),
      fetchAllArchiveRows<MixCountDetailRow>(
        'mix_INVENTORY_COUNT_DETAILS_ARCHIVE',
        archiveId,
        DETAIL_SELECT,
        { column: 'COUNT_TYPE', value: 'DamageExpire' }
      ),
    ]);

    const productMap = buildProductMap(products);
    return {
      success: true as const,
      normalRecords: buildICRecords(normalDetails, productMap, 'Normal'),
      damageRecords: buildICRecords(damageDetails, productMap, 'DamageExpire'),
    };
  } catch (error: any) {
    console.error('Error in fetchArchivedICDetailRecords:', error);
    return {
      success: false as const,
      error: 'Failed to fetch archived IC detail records',
      details: error.message,
    };
  }
}

export async function fetchICTotal(countType: CountType) {
  await requireSession();
  try {
    const [products, totals, liveStockMap] = await Promise.all([
      loadCountableProducts(),
      fetchAllMixCountRows<{ 'PRODUCT ID': string; 'COUNTED QTY': number | null }>(
        'mix_INVENTORY_COUNT_TOTALS',
        '"PRODUCT ID","COUNTED QTY"',
        { column: 'COUNT_TYPE', value: countType }
      ),
      loadAvailableQtyMap(),
    ]);

    return { success: true, data: buildICTotalItems(products, totals, liveStockMap) };
  } catch (error: any) {
    console.error('Error in fetchICTotal:', error);
    return { success: false, error: 'Failed to fetch IC total', details: error.message };
  }
}

export async function fetchAllICDetails() {
  await requireSession();
  try {
    const [normalDetails, damageDetails, products] = await Promise.all([
      fetchAllMixCountRows<MixCountDetailRow>(
        'mix_INVENTORY_COUNT_DETAILS',
        DETAIL_SELECT,
        { column: 'COUNT_TYPE', value: 'Normal' }
      ),
      fetchAllMixCountRows<MixCountDetailRow>(
        'mix_INVENTORY_COUNT_DETAILS',
        DETAIL_SELECT,
        { column: 'COUNT_TYPE', value: 'DamageExpire' }
      ),
      loadCountableProducts(),
    ]);

    const productMap = buildProductMap(products);
    const taggedDetails: Array<{ row: MixCountDetailRow; countType: CountType }> = [
      ...normalDetails.map((row) => ({ row, countType: 'Normal' as CountType })),
      ...damageDetails.map((row) => ({ row, countType: 'DamageExpire' as CountType })),
    ];

    taggedDetails.sort((a, b) => {
      const dateA = new Date(String(a.row.DATE || '')).getTime();
      const dateB = new Date(String(b.row.DATE || '')).getTime();
      return (Number.isFinite(dateB) ? dateB : 0) - (Number.isFinite(dateA) ? dateA : 0);
    });

    const recordByKey = new Map<string, ICRecord>();
    buildICRecords(normalDetails, productMap, 'Normal').forEach((record) => {
      recordByKey.set(`Normal:${record.rowId}`, record);
    });
    buildICRecords(damageDetails, productMap, 'DamageExpire').forEach((record) => {
      recordByKey.set(`DamageExpire:${record.rowId}`, record);
    });

    const data: ICRecord[] = taggedDetails
      .map(({ row, countType }) => recordByKey.get(`${countType}:${row.ID}`))
      .filter((record): record is ICRecord => !!record);

    return { success: true, data };
  } catch (error: any) {
    console.error('Error in fetchAllICDetails:', error);
    return { success: false, error: 'Failed to fetch IC details', details: error.message };
  }
}

export async function updateICRecord(
  rowId: string,
  oldCountType: CountType,
  oldProductId: string,
  values: {
    qtyInBox: number;
    countedQty: number;
    countDetails: string;
    countType?: CountType;
    productId?: string;
    user?: string;
    warehouse?: string;
  }
) {
  await requireSession();
  try {
    const updatePayload: Record<string, any> = {
      'QTY IN BOX': parseNum(values.qtyInBox),
      'COUNT DETAILS': values.countDetails.trim(),
      'COUNTED QTY': parseNum(values.countedQty),
    };

    if (values.countType) updatePayload['COUNT_TYPE'] = values.countType;
    if (values.productId) updatePayload['PRODUCT ID'] = values.productId.trim();
    if (values.user) updatePayload['USER'] = values.user.trim();
    if (values.warehouse) updatePayload['WAREHOUSE'] = values.warehouse.trim();

    const { error } = await bhs_supabase
      .from('mix_INVENTORY_COUNT_DETAILS')
      .update(updatePayload)
      .eq('ID', rowId.trim());

    if (error) throw error;

    const newProductId = values.productId || oldProductId;
    const newCountType = values.countType || oldCountType;

    // Recalculate old product/type totals
    await recalcICTotalForProduct(oldProductId, oldCountType);

    // If product or count type changed, also recalculate new product/type totals
    if (newProductId.trim() !== oldProductId.trim() || newCountType !== oldCountType) {
      await recalcICTotalForProduct(newProductId, newCountType);
    }

    return { success: true };
  } catch (error: any) {
    console.error('Error in updateICRecord:', error);
    return { success: false, error: 'Failed to update record', details: error.message };
  }
}

export async function deleteICRecord(rowId: string, countType: CountType, productId: string) {
  await requireSession();
  try {
    const { error } = await bhs_supabase
      .from('mix_INVENTORY_COUNT_DETAILS')
      .delete()
      .eq('ID', rowId.trim());

    if (error) throw error;

    await recalcICTotalForProduct(productId, countType);
    return { success: true };
  } catch (error: any) {
    console.error('Error in deleteICRecord:', error);
    return { success: false, error: 'Failed to delete record', details: error.message };
  }
}

export async function fetchICDetails(countType: CountType) {
  await requireSession();
  try {
    const [details, products] = await Promise.all([
      fetchAllMixCountRows<MixCountDetailRow>(
        'mix_INVENTORY_COUNT_DETAILS',
        DETAIL_SELECT,
        { column: 'COUNT_TYPE', value: countType }
      ),
      loadCountableProducts(),
    ]);

    return {
      success: true,
      data: buildICRecords(details, buildProductMap(products), countType),
    };
  } catch (error: any) {
    console.error('Error in fetchICDetails:', error);
    return { success: false, error: 'Failed to fetch IC details', details: error.message };
  }
}

export async function updateICItem(
  _sheetName: string,
  productId: string,
  newValues: { barcodeName: string; productName: string; availableQty: number; qtyInBox: number }
) {
  await requireSession();
  try {
    const { data, error } = await bhs_supabase
      .from('bhs_PRODUCTS')
      .update({
        'PRODUCT BARCODE': newValues.barcodeName.trim(),
        'PRODUCT NAME': newValues.productName.trim(),
        'QTY IN BOX': parseNum(newValues.qtyInBox),
      })
      .eq('PRODUCT ID', productId.trim())
      .select('ID');

    if (error) throw error;

    invalidateCountableProductsCache();
    return { success: true, data: !!(data && data.length > 0) };
  } catch (error: any) {
    console.error('Error in updateICItem:', error);
    return { success: false, error: 'Failed to update item', details: error.message };
  }
}

/** Users & warehouses for shared parent-level filters. */
export async function fetchICFilterOptions() {
  await requireSession();
  try {
    const { data: details, error } = await bhs_supabase
      .from('mix_INVENTORY_COUNT_DETAILS')
      .select('USER, WAREHOUSE');

    if (error) throw error;

    const userNames = new Set<string>();
    (details || []).forEach((row) => {
      const name = formatICDisplayName(row.USER);
      if (name) userNames.add(name);
    });

    const warehouseNames = new Set<string>();
    (details || []).forEach((row) => {
      const name = formatICDisplayName(row.WAREHOUSE);
      if (name) warehouseNames.add(name);
    });

    return {
      success: true,
      users: Array.from(userNames).sort((a, b) => a.localeCompare(b)),
      warehouses: Array.from(warehouseNames).sort((a, b) => a.localeCompare(b)),
    };
  } catch (error: any) {
    console.error('Error in fetchICFilterOptions:', error);
    return {
      success: false,
      users: [],
      warehouses: [],
      error: error.message,
    };
  }
}

export interface ICProductSearchResult {
  productId: string;
  productName: string;
  barcodeName: string;
}

/** Fetch product barcodes by ID from bhs_PRODUCTS. */
export async function getICProductBarcodesByIds(productIds: string[]) {
  await requireSession();
  try {
    const uniqueIds = [...new Set(productIds.map((id) => id.trim()).filter(Boolean))];
    if (uniqueIds.length === 0) {
      return { success: true as const, data: {} as Record<string, string> };
    }

    const barcodeMap: Record<string, string> = {};
    const chunkSize = 200;

    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const { data, error } = await bhs_supabase
        .from('bhs_PRODUCTS')
        .select('"PRODUCT ID","PRODUCT BARCODE"')
        .in('PRODUCT ID', chunk);

      if (error) throw error;

      (data || []).forEach((row: { 'PRODUCT ID'?: string | null; 'PRODUCT BARCODE'?: string | null }) => {
        const productId = row['PRODUCT ID']?.toString().trim();
        if (!productId) return;
        barcodeMap[productId] = row['PRODUCT BARCODE']?.toString().trim() || '';
      });
    }

    return { success: true as const, data: barcodeMap };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch product barcodes';
    console.error('Error in getICProductBarcodesByIds:', error);
    return { success: false as const, error: message, data: {} as Record<string, string> };
  }
}

/** Search countable products by name, barcode, or ID. */
export async function searchICProducts(query: string, limit = 12) {
  await requireSession();
  try {
    const q = query.trim();
    if (q.length < 2) {
      return { success: true as const, data: [] as ICProductSearchResult[] };
    }

    const term = `%${q}%`;
    const { data, error } = await bhs_supabase
      .from('bhs_PRODUCTS')
      .select('"PRODUCT ID","PRODUCT BARCODE","PRODUCT NAME"')
      .eq('IS_COUNTABLE', true)
      .or(`"PRODUCT NAME".ilike.${term},"PRODUCT BARCODE".ilike.${term},"PRODUCT ID".ilike.${term}`)
      .order('PRODUCT NAME')
      .limit(limit);

    if (error) throw error;

    const results: ICProductSearchResult[] = (data || [])
      .map((row) => ({
        productId: row['PRODUCT ID']?.toString().trim() || '',
        barcodeName: row['PRODUCT BARCODE']?.toString().trim() || '',
        productName: row['PRODUCT NAME']?.toString().trim() || '',
      }))
      .filter((row) => row.productId && row.productName);

    return { success: true as const, data: results };
  } catch (error: any) {
    console.error('Error in searchICProducts:', error);
    return {
      success: false as const,
      error: 'Failed to search products',
      details: error.message,
      data: [] as ICProductSearchResult[],
    };
  }
}

export interface ICProductCategory {
  name: string;
  count: number;
}

async function fetchAllCountableProductsByCategory(categoryName: string): Promise<ICProductSearchResult[]> {
  const pageSize = 1000;
  let from = 0;
  const allRows: ICProductSearchResult[] = [];
  const normalized = categoryName.trim();

  while (true) {
    let query = bhs_supabase
      .from('bhs_PRODUCTS')
      .select('"PRODUCT ID","PRODUCT BARCODE","PRODUCT NAME"')
      .eq('IS_COUNTABLE', true);

    if (normalized === 'Uncategorized') {
      query = query.or('"PRODUCT CATEGORY".eq."","PRODUCT CATEGORY".is.null');
    } else {
      query = query.eq('PRODUCT CATEGORY', normalized);
    }

    const { data, error } = await query.order('PRODUCT NAME').range(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;

    allRows.push(
      ...data
        .map((row) => ({
          productId: row['PRODUCT ID']?.toString().trim() || '',
          barcodeName: row['PRODUCT BARCODE']?.toString().trim() || '',
          productName: row['PRODUCT NAME']?.toString().trim() || '',
        }))
        .filter((row) => row.productId && row.productName)
    );

    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
}

/** Distinct product categories for countable products. */
export async function fetchICProductCategories() {
  await requireSession();
  try {
    const products = await fetchAllMixCountRows<{ 'PRODUCT CATEGORY': string | null }>(
      'bhs_PRODUCTS',
      '"PRODUCT CATEGORY"'
    );

    const counts = new Map<string, number>();
    for (const product of products) {
      const name = product['PRODUCT CATEGORY']?.toString().trim() || 'Uncategorized';
      counts.set(name, (counts.get(name) || 0) + 1);
    }

    const data: ICProductCategory[] = Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    return { success: true as const, data };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch product categories';
    console.error('Error in fetchICProductCategories:', error);
    return { success: false as const, error: message, data: [] as ICProductCategory[] };
  }
}

/** All countable products in a category. */
export async function fetchICProductsByCategory(categoryName: string) {
  await requireSession();
  try {
    const name = categoryName.trim();
    if (!name) {
      return { success: true as const, data: [] as ICProductSearchResult[] };
    }

    const data = await fetchAllCountableProductsByCategory(name);
    return { success: true as const, data };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch products by category';
    console.error('Error in fetchICProductsByCategory:', error);
    return {
      success: false as const,
      error: message,
      data: [] as ICProductSearchResult[],
    };
  }
}

// ─── Archive session ───────────────────────────────────────────────────────

export async function generateNextArchiveId(): Promise<string> {
  await requireSession();
  const year = new Date().getFullYear();
  const prefix = `IC-${year}-`;

  const { data, error } = await bhs_supabase
    .from('mix_INVENTORY_COUNT_ARCHIVE')
    .select('ARCHIVE_ID')
    .like('ARCHIVE_ID', `${prefix}%`)
    .order('ARCHIVE_ID', { ascending: false })
    .limit(1);

  if (error) throw error;

  let nextNum = 1;
  const latest = data?.[0]?.ARCHIVE_ID;
  if (latest) {
    const parts = String(latest).split('-');
    const num = parseInt(parts[2] || '', 10);
    if (Number.isFinite(num)) nextNum = num + 1;
  }

  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

export async function fetchInventoryCountArchives() {
  await requireSession();
  try {
    const { data, error } = await bhs_supabase
      .from('mix_INVENTORY_COUNT_ARCHIVE')
      .select(
        'ARCHIVE_ID,COUNT_DATE,LABEL,DETAIL_ROW_COUNT,TOTAL_ROW_COUNT,RESET_LIVE,CLOSED_AT'
      )
      .order('CLOSED_AT', { ascending: false });

    if (error) throw error;

    return {
      success: true as const,
      data: (data || []).map((row) => mapArchiveHeader(row as Record<string, unknown>)),
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch archives';
    console.error('Error in fetchInventoryCountArchives:', error);
    return { success: false as const, error: message, data: [] as ICArchiveHeader[] };
  }
}

export async function closeInventoryCountSession(input: {
  label?: string;
  countDate?: string;
  resetLive: boolean;
}) {
  await requireSession();
  let archiveId = '';

  try {
    const [allDetails, allTotals] = await Promise.all([
      fetchAllMixCountRows<MixCountDetailRowWithType>(
        'mix_INVENTORY_COUNT_DETAILS',
        DETAIL_SELECT_WITH_TYPE
      ),
      fetchAllMixCountRows<{
        ID: string;
        'PRODUCT ID': string;
        COUNT_TYPE: string;
        'COUNTED QTY': number | null;
      }>('mix_INVENTORY_COUNT_TOTALS', TOTAL_SELECT),
    ]);

    archiveId = await generateNextArchiveId();
    const countDate = input.countDate?.trim() || new Date().toISOString().split('T')[0];
    const label = input.label?.trim() || null;

    const { error: headerError } = await bhs_supabase.from('mix_INVENTORY_COUNT_ARCHIVE').insert({
      ARCHIVE_ID: archiveId,
      COUNT_DATE: countDate,
      LABEL: label,
      DETAIL_ROW_COUNT: allDetails.length,
      TOTAL_ROW_COUNT: allTotals.length,
      RESET_LIVE: input.resetLive,
    });

    if (headerError) throw headerError;

    // 1) Copy to the archive. If this fails, the archive is removed and the live count is untouched.
    try {
      const detailRows = allDetails.map((row) => ({
        ARCHIVE_ID: archiveId,
        ID: row.ID,
        DATE: row.DATE,
        USER: row.USER,
        WAREHOUSE: row.WAREHOUSE,
        'PRODUCT ID': row['PRODUCT ID'],
        'QTY IN BOX': row['QTY IN BOX'],
        'COUNT DETAILS': row['COUNT DETAILS'],
        'COUNTED QTY': row['COUNTED QTY'],
        COUNT_TYPE: row.COUNT_TYPE,
      }));

      const totalRows = allTotals.map((row) => ({
        ARCHIVE_ID: archiveId,
        ID: row.ID,
        'PRODUCT ID': row['PRODUCT ID'],
        COUNT_TYPE: row.COUNT_TYPE,
        'COUNTED QTY': row['COUNTED QTY'],
      }));

      if (detailRows.length > 0) {
        await bulkInsertChunks('mix_INVENTORY_COUNT_DETAILS_ARCHIVE', detailRows);
      }
      if (totalRows.length > 0) {
        await bulkInsertChunks('mix_INVENTORY_COUNT_TOTALS_ARCHIVE', totalRows);
      }

      // 2) Make sure the archive really holds every row before anything is deleted
      const [archivedDetails, archivedTotals] = await Promise.all([
        countArchiveRows('mix_INVENTORY_COUNT_DETAILS_ARCHIVE', archiveId),
        countArchiveRows('mix_INVENTORY_COUNT_TOTALS_ARCHIVE', archiveId),
      ]);
      if (archivedDetails !== detailRows.length || archivedTotals !== totalRows.length) {
        throw new Error(
          `Archive check failed (details ${archivedDetails}/${detailRows.length}, totals ${archivedTotals}/${totalRows.length}). Nothing was deleted.`
        );
      }
    } catch (insertError) {
      await deleteArchiveSession(archiveId).catch((cleanupError) =>
        console.error('Could not remove the incomplete archive', archiveId, cleanupError)
      );
      throw insertError;
    }

    // 3) Reset: delete ONLY the rows that were archived (counts entered meanwhile stay).
    //    The archive is complete at this point, so it is never removed here.
    if (input.resetLive) {
      try {
        await deleteLiveRowsByIds('mix_INVENTORY_COUNT_DETAILS', allDetails.map((r) => String(r.ID)));
        await deleteLiveRowsByIds('mix_INVENTORY_COUNT_TOTALS', allTotals.map((r) => String(r.ID)));
      } catch (deleteError) {
        const msg = deleteError instanceof Error ? deleteError.message : 'delete failed';
        return {
          success: false as const,
          error: `The count was archived safely as ${archiveId}, but clearing the live count stopped part-way (${msg}). The archive is complete. The rows that were not cleared are still in the live count — check them before closing again (closing again archives them a second time).`,
          archiveId,
        };
      }
    }

    return {
      success: true as const,
      archiveId,
      detailCount: allDetails.length,
      totalCount: allTotals.length,
      resetLive: input.resetLive,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to close session';
    console.error('Error in closeInventoryCountSession:', error);
    return { success: false as const, error: message };
  }
}

export async function fetchArchivedICTotalCountData(archiveId: string) {
  await requireSession();
  try {
    const [products, normalTotals, damageTotals, liveStockMap] = await Promise.all([
      loadCountableProducts(),
      fetchAllArchiveRows<{ 'PRODUCT ID': string; 'COUNTED QTY': number | null }>(
        'mix_INVENTORY_COUNT_TOTALS_ARCHIVE',
        archiveId,
        '"PRODUCT ID","COUNTED QTY"',
        { column: 'COUNT_TYPE', value: 'Normal' }
      ),
      fetchAllArchiveRows<{ 'PRODUCT ID': string; 'COUNTED QTY': number | null }>(
        'mix_INVENTORY_COUNT_TOTALS_ARCHIVE',
        archiveId,
        '"PRODUCT ID","COUNTED QTY"',
        { column: 'COUNT_TYPE', value: 'DamageExpire' }
      ),
      loadAvailableQtyMap(),
    ]);

    const normalMap = new Map(
      normalTotals.map((t) => [t['PRODUCT ID']?.toString().trim(), parseNum(t['COUNTED QTY'])])
    );
    const damageMap = new Map(
      damageTotals.map((t) => [t['PRODUCT ID']?.toString().trim(), parseNum(t['COUNTED QTY'])])
    );

    const data: ICTotalCountItem[] = products
      .map((p) => {
        const pid = p['PRODUCT ID']?.toString().trim() || '';
        const normalQty = normalMap.get(pid) || 0;
        const damageQty = damageMap.get(pid) || 0;
        const totalCountedQty = normalQty + damageQty;
        const availableQty = liveStockMap.get(pid) || 0;
        return {
          productId: pid,
          barcodeName: p['PRODUCT BARCODE']?.toString().trim() || '',
          productName: p['PRODUCT NAME']?.toString().trim() || '',
          availableQty,
          qtyInBox: parseNum(p['QTY IN BOX']),
          totalCountedQty,
          normalQty,
          damageQty,
          difference: totalCountedQty - availableQty,
        };
      })
      .filter((item) => item.productName)
      .sort((a, b) => a.productName.localeCompare(b.productName));

    return { success: true, data };
  } catch (error: any) {
    console.error('Error in fetchArchivedICTotalCountData:', error);
    return { success: false, error: 'Failed to fetch archived total count data', details: error.message };
  }
}

export async function fetchArchivedICUserComparisonData(archiveId: string) {
  await requireSession();
  try {
    const [products, normalTotals, damageTotals, normalDetails, damageDetails, liveStockMap] =
      await Promise.all([
        loadCountableProducts(),
        fetchAllArchiveRows<{ 'PRODUCT ID': string; 'COUNTED QTY': number | null }>(
          'mix_INVENTORY_COUNT_TOTALS_ARCHIVE',
          archiveId,
          '"PRODUCT ID","COUNTED QTY"',
          { column: 'COUNT_TYPE', value: 'Normal' }
        ),
        fetchAllArchiveRows<{ 'PRODUCT ID': string; 'COUNTED QTY': number | null }>(
          'mix_INVENTORY_COUNT_TOTALS_ARCHIVE',
          archiveId,
          '"PRODUCT ID","COUNTED QTY"',
          { column: 'COUNT_TYPE', value: 'DamageExpire' }
        ),
        fetchAllArchiveRows<MixCountDetailRow>(
          'mix_INVENTORY_COUNT_DETAILS_ARCHIVE',
          archiveId,
          DETAIL_SELECT,
          { column: 'COUNT_TYPE', value: 'Normal' }
        ),
        fetchAllArchiveRows<MixCountDetailRow>(
          'mix_INVENTORY_COUNT_DETAILS_ARCHIVE',
          archiveId,
          DETAIL_SELECT,
          { column: 'COUNT_TYPE', value: 'DamageExpire' }
        ),
        loadAvailableQtyMap(),
      ]);

    const productMap = buildProductMap(products);
    const normalMap = new Map(
      normalTotals.map((t) => [t['PRODUCT ID']?.toString().trim(), parseNum(t['COUNTED QTY'])])
    );
    const damageMap = new Map(
      damageTotals.map((t) => [t['PRODUCT ID']?.toString().trim(), parseNum(t['COUNTED QTY'])])
    );

    const normalRecords = buildICRecords(normalDetails, productMap, 'Normal');
    const damageRecords = buildICRecords(damageDetails, productMap, 'DamageExpire');
    const allRecords = [...normalRecords, ...damageRecords];

    const userSet = new Set<string>();
    allRecords.forEach((r) => {
      if (r.user) userSet.add(r.user);
    });
    const users = Array.from(userSet).sort((a, b) => a.localeCompare(b));

    const userQtyByProduct = new Map<string, Record<string, number>>();
    allRecords.forEach((record) => {
      if (!record.productId || !record.user) return;
      const byUser = userQtyByProduct.get(record.productId) || {};
      byUser[record.user] = (byUser[record.user] || 0) + record.countedQty;
      userQtyByProduct.set(record.productId, byUser);
    });

    const data: ICUserComparisonRow[] = products
      .map((p) => {
        const pid = p['PRODUCT ID']?.toString().trim() || '';
        const grandTotal = (normalMap.get(pid) || 0) + (damageMap.get(pid) || 0);
        return {
          productId: pid,
          barcodeName: p['PRODUCT BARCODE']?.toString().trim() || '',
          productName: p['PRODUCT NAME']?.toString().trim() || '',
          availableQty: liveStockMap.get(pid) || 0,
          grandTotal,
          userQtys: userQtyByProduct.get(pid) || {},
        };
      })
      .filter((item) => item.productName)
      .sort((a, b) => a.productName.localeCompare(b.productName));

    return { success: true, data, users, normalRecords, damageRecords };
  } catch (error: any) {
    console.error('Error in fetchArchivedICUserComparisonData:', error);
    return {
      success: false,
      error: 'Failed to fetch archived user comparison data',
      details: error.message,
    };
  }
}

export async function fetchArchivedAllICDetails(archiveId: string) {
  await requireSession();
  try {
    const [normalDetails, damageDetails, products] = await Promise.all([
      fetchAllArchiveRows<MixCountDetailRow>(
        'mix_INVENTORY_COUNT_DETAILS_ARCHIVE',
        archiveId,
        DETAIL_SELECT,
        { column: 'COUNT_TYPE', value: 'Normal' }
      ),
      fetchAllArchiveRows<MixCountDetailRow>(
        'mix_INVENTORY_COUNT_DETAILS_ARCHIVE',
        archiveId,
        DETAIL_SELECT,
        { column: 'COUNT_TYPE', value: 'DamageExpire' }
      ),
      loadCountableProducts(),
    ]);

    const productMap = buildProductMap(products);
    const taggedDetails: Array<{ row: MixCountDetailRow; countType: CountType }> = [
      ...normalDetails.map((row) => ({ row, countType: 'Normal' as CountType })),
      ...damageDetails.map((row) => ({ row, countType: 'DamageExpire' as CountType })),
    ];

    taggedDetails.sort((a, b) => {
      const dateA = new Date(String(a.row.DATE || '')).getTime();
      const dateB = new Date(String(b.row.DATE || '')).getTime();
      return (Number.isFinite(dateB) ? dateB : 0) - (Number.isFinite(dateA) ? dateA : 0);
    });

    const recordByKey = new Map<string, ICRecord>();
    buildICRecords(normalDetails, productMap, 'Normal').forEach((record) => {
      recordByKey.set(`Normal:${record.rowId}`, record);
    });
    buildICRecords(damageDetails, productMap, 'DamageExpire').forEach((record) => {
      recordByKey.set(`DamageExpire:${record.rowId}`, record);
    });

    const data: ICRecord[] = taggedDetails
      .map(({ row, countType }) => recordByKey.get(`${countType}:${row.ID}`))
      .filter((record): record is ICRecord => !!record);

    return { success: true, data };
  } catch (error: any) {
    console.error('Error in fetchArchivedAllICDetails:', error);
    return { success: false, error: 'Failed to fetch archived IC details', details: error.message };
  }
}

export async function fetchArchivedICFilterOptions(archiveId: string) {
  await requireSession();
  try {
    const details = await fetchAllArchiveRows<{
      USER: string | null;
      WAREHOUSE: string | null;
    }>('mix_INVENTORY_COUNT_DETAILS_ARCHIVE', archiveId, 'USER,WAREHOUSE');

    const userNames = new Set<string>();
    details.forEach((row) => {
      const name = formatICDisplayName(row.USER);
      if (name) userNames.add(name);
    });

    const warehouseNames = new Set<string>();
    details.forEach((row) => {
      const name = formatICDisplayName(row.WAREHOUSE);
      if (name) warehouseNames.add(name);
    });

    return {
      success: true,
      users: Array.from(userNames).sort((a, b) => a.localeCompare(b)),
      warehouses: Array.from(warehouseNames).sort((a, b) => a.localeCompare(b)),
    };
  } catch (error: any) {
    console.error('Error in fetchArchivedICFilterOptions:', error);
    return {
      success: false,
      users: [],
      warehouses: [],
      error: error.message,
    };
  }
}

// ─── Reconciliation sessions (independent from count archive) ───────────────

export type ICReconciliationSourceType = 'none' | 'user' | 'manual';
export type ICReconciliationMatchStatus = 'Matched' | 'Not Found';

export interface ICReconciliationSaveLine {
  productId: string;
  sourceType: ICReconciliationSourceType;
  sourceUser: string | null;
  resultQty: number;
  endingBalance: number | null;
  difference: number | null;
  matchStatus: ICReconciliationMatchStatus;
  isManuallyAdded: boolean;
}

export interface ICReconciliationSessionSummary {
  reconciliationId: string;
  countDate: string | null;
  savedAt: string;
  rowCount: number;
}

export interface ICReconciliationLoadedRow {
  productId: string;
  barcodeName: string;
  productName: string;
  sourceType: ICReconciliationSourceType;
  sourceUser: string | null;
  resultQty: number;
  endingBalance: number | null;
  difference: number | null;
  matchStatus: ICReconciliationMatchStatus;
  isManuallyAdded: boolean;
}

type MixReconciliationDbRow = {
  RECONCILIATION_ID: string;
  LINE_NO: number;
  COUNT_DATE: string | null;
  'PRODUCT ID': string;
  SOURCE_TYPE: string;
  SOURCE_USER: string | null;
  RESULT_QTY: number | null;
  ENDING_BALANCE: number | null;
  DIFFERENCE: number | null;
  MATCH_STATUS: string;
  IS_MANUALLY_ADDED: boolean;
  SAVED_AT: string;
};

const RECONCILIATION_SELECT =
  'RECONCILIATION_ID,LINE_NO,COUNT_DATE,"PRODUCT ID",SOURCE_TYPE,SOURCE_USER,RESULT_QTY,ENDING_BALANCE,DIFFERENCE,MATCH_STATUS,IS_MANUALLY_ADDED,SAVED_AT';

async function fetchAllReconciliationRows(
  reconciliationId?: string
): Promise<MixReconciliationDbRow[]> {
  const pageSize = 1000;
  let from = 0;
  const allRows: MixReconciliationDbRow[] = [];

  while (true) {
    let query = bhs_supabase.from('mix_INVENTORY_COUNT_RECONCILIATION').select(RECONCILIATION_SELECT);
    if (reconciliationId) {
      query = query.eq('RECONCILIATION_ID', reconciliationId.trim());
    }

    const { data, error } = await query
      .order('RECONCILIATION_ID', { ascending: true })
      .order('LINE_NO', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...(data as MixReconciliationDbRow[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
}

export async function generateNextReconciliationId(): Promise<string> {
  await requireSession();
  const year = new Date().getFullYear();
  const prefix = `ICR-${year}-`;

  const { data, error } = await bhs_supabase
    .from('mix_INVENTORY_COUNT_RECONCILIATION')
    .select('RECONCILIATION_ID')
    .like('RECONCILIATION_ID', `${prefix}%`)
    .order('RECONCILIATION_ID', { ascending: false })
    .limit(1);

  if (error) throw error;

  let nextNum = 1;
  const latest = data?.[0]?.RECONCILIATION_ID;
  if (latest) {
    const parts = String(latest).split('-');
    const num = parseInt(parts[2] || '', 10);
    if (Number.isFinite(num)) nextNum = num + 1;
  }

  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

export async function saveReconciliationSession(input: {
  countDate: string;
  lines: ICReconciliationSaveLine[];
  reconciliationId?: string;
}) {
  await requireSession();
  try {
    const lines = input.lines.filter((line) => line.productId.trim() && line.resultQty !== null);
    if (lines.length === 0) {
      return { success: false as const, error: 'No rows with result quantity to save' };
    }

    const existingId = input.reconciliationId?.trim() || '';
    const isUpdate = Boolean(existingId);
    const reconciliationId = isUpdate ? existingId : await generateNextReconciliationId();
    const countDate = input.countDate.trim() || new Date().toISOString().split('T')[0];
    const savedAt = new Date().toISOString();

    if (isUpdate) {
      const { error: deleteError } = await bhs_supabase
        .from('mix_INVENTORY_COUNT_RECONCILIATION')
        .delete()
        .eq('RECONCILIATION_ID', reconciliationId);

      if (deleteError) throw deleteError;
    }

    const dbRows = lines.map((line, index) => ({
      RECONCILIATION_ID: reconciliationId,
      LINE_NO: index + 1,
      COUNT_DATE: countDate,
      'PRODUCT ID': line.productId.trim(),
      SOURCE_TYPE: line.sourceType,
      SOURCE_USER: line.sourceType === 'user' ? line.sourceUser?.trim() || null : null,
      RESULT_QTY: line.resultQty,
      ENDING_BALANCE: line.endingBalance,
      DIFFERENCE: line.difference,
      MATCH_STATUS: line.matchStatus,
      IS_MANUALLY_ADDED: line.isManuallyAdded,
      SAVED_AT: savedAt,
    }));

    await bulkInsertChunks('mix_INVENTORY_COUNT_RECONCILIATION', dbRows);

    return {
      success: true as const,
      reconciliationId,
      rowCount: dbRows.length,
      savedAt,
      updated: isUpdate,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to save reconciliation';
    console.error('Error in saveReconciliationSession:', error);
    return { success: false as const, error: message };
  }
}

export async function fetchReconciliationSessions() {
  await requireSession();
  try {
    const rows = await fetchAllReconciliationRows();
    const sessionMap = new Map<string, ICReconciliationSessionSummary>();

    for (const row of rows) {
      const id = String(row.RECONCILIATION_ID || '').trim();
      if (!id) continue;

      const existing = sessionMap.get(id);
      const countDateRaw = row.COUNT_DATE;
      const countDate = countDateRaw ? String(countDateRaw).split('T')[0] : null;
      const savedAt = String(row.SAVED_AT || '');

      if (!existing) {
        sessionMap.set(id, {
          reconciliationId: id,
          countDate,
          savedAt,
          rowCount: 1,
        });
        continue;
      }

      existing.rowCount += 1;
      if (savedAt && savedAt > existing.savedAt) {
        existing.savedAt = savedAt;
      }
    }

    const data = Array.from(sessionMap.values()).sort((a, b) =>
      b.savedAt.localeCompare(a.savedAt)
    );

    return { success: true as const, data };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch reconciliation sessions';
    console.error('Error in fetchReconciliationSessions:', error);
    return { success: false as const, error: message, data: [] as ICReconciliationSessionSummary[] };
  }
}

export async function fetchReconciliationSession(reconciliationId: string) {
  await requireSession();
  try {
    const id = reconciliationId.trim();
    if (!id) {
      return { success: false as const, error: 'Reconciliation ID is required' };
    }

    const rows = await fetchAllReconciliationRows(id);
    if (rows.length === 0) {
      return { success: false as const, error: 'Reconciliation session not found' };
    }

    const first = rows[0];
    const countDateRaw = first.COUNT_DATE;
    const productIds = rows.map((row) => String(row['PRODUCT ID'] || '').trim()).filter(Boolean);
    const uniqueProductIds = [...new Set(productIds)];

    const nameMap = new Map<string, string>();
    const barcodeFromProducts = new Map<string, string>();
    const chunkSize = 200;

    for (let i = 0; i < uniqueProductIds.length; i += chunkSize) {
      const chunk = uniqueProductIds.slice(i, i + chunkSize);
      const { data, error } = await bhs_supabase
        .from('bhs_PRODUCTS')
        .select('"PRODUCT ID","PRODUCT NAME","PRODUCT BARCODE"')
        .in('PRODUCT ID', chunk);

      if (error) throw error;

      (data || []).forEach((row: Record<string, unknown>) => {
        const pid = String(row['PRODUCT ID'] || '').trim();
        if (!pid) return;
        nameMap.set(pid, String(row['PRODUCT NAME'] || '').trim());
        barcodeFromProducts.set(pid, String(row['PRODUCT BARCODE'] || '').trim());
      });
    }

    const barcodesRes = await getICProductBarcodesByIds(productIds);
    const barcodeLookup = barcodesRes.success ? barcodesRes.data : {};

    const data: ICReconciliationLoadedRow[] = rows.map((row) => {
      const productId = String(row['PRODUCT ID'] || '').trim();
      const sourceType = (row.SOURCE_TYPE || 'none') as ICReconciliationSourceType;
      return {
        productId,
        barcodeName: barcodeFromProducts.get(productId) || barcodeLookup[productId] || '',
        productName: nameMap.get(productId) || productId,
        sourceType,
        sourceUser: row.SOURCE_USER ? String(row.SOURCE_USER) : null,
        resultQty: parseNum(row.RESULT_QTY),
        endingBalance: row.ENDING_BALANCE !== null ? parseNum(row.ENDING_BALANCE) : null,
        difference: row.DIFFERENCE !== null ? parseNum(row.DIFFERENCE) : null,
        matchStatus: (row.MATCH_STATUS === 'Matched' ? 'Matched' : 'Not Found') as ICReconciliationMatchStatus,
        isManuallyAdded: Boolean(row.IS_MANUALLY_ADDED),
      };
    });

    return {
      success: true as const,
      reconciliationId: id,
      countDate: countDateRaw ? String(countDateRaw).split('T')[0] : null,
      savedAt: String(first.SAVED_AT || ''),
      data,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load reconciliation session';
    console.error('Error in fetchReconciliationSession:', error);
    return { success: false as const, error: message };
  }
}

export async function deleteReconciliationSession(reconciliationId: string) {
  await requireSession();
  try {
    const id = reconciliationId.trim();
    if (!id) {
      return { success: false as const, error: 'Reconciliation ID is required' };
    }

    const { error } = await bhs_supabase
      .from('mix_INVENTORY_COUNT_RECONCILIATION')
      .delete()
      .eq('RECONCILIATION_ID', id);

    if (error) throw error;

    return { success: true as const };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete reconciliation session';
    console.error('Error in deleteReconciliationSession:', error);
    return { success: false as const, error: message };
  }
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
