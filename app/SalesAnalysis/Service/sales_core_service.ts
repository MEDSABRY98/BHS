'use server';
import { isSalesInvoiceNo, isReturnInvoiceNo } from '@/app/SalesAnalysis/Utils/InvoiceNumber';
import { inSel } from '@/app/SalesAnalysis/Utils/MultiSelect';
import { requireSession, getSessionUser, isAdminUser, UnauthorizedError } from '@/app/Admin/Utils/session';
import { after } from 'next/server';

/** Deleting sales needs the same right as the Delete button in DataBase (database-actions: delete). */
async function requireSalesDeleteRight() {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (isAdminUser(user, 'sales')) return user;
  let perms: any = null;
  try {
    perms = JSON.parse(String(user.role || '').trim() || 'null');
  } catch {
    perms = null;
  }
  const actions = perms?.['database-actions'];
  if (!perms || !Array.isArray(actions) || !actions.includes('delete')) {
    throw new UnauthorizedError("You don't have permission to delete sales data.");
  }
  return user;
}

import { 
  getMappingServer,
  getFilteredSalesData,
  invalidateMappingCache, 
  checkHasSalesDataAccess, 
  isLegacyMappingRowId, 
  loadUserMaps, 
  loadCustomerMaps, 
  resolveCustomerId, 
  resolveMerchandiserUserId, 
  resolveSalesRepUserId 
} from '@/app/SalesAnalysis/Cache/SalesMappingCache';
import { buildAndSaveCache, invalidateMemoryCache, getSalesWatermark, getSalesDelta, getSalesDataServer } from '@/app/SalesAnalysis/Cache/SalesCache';
import { buildDailySalesFromRaw, buildStatisticsFromRaw } from '@/app/SalesAnalysis/Utils/SalesRawAggregations';
import { applySalesCommonFilters } from '@/app/SalesAnalysis/Utils/SalesDataFilters';
import { buildOverviewFromFilteredData } from '@/app/SalesAnalysis/Overview/SalesOverviewAggregation';
import { bhs_supabas } from '@/app/api/Supabase/supabase';
import { memoSalesResult } from '@/app/SalesAnalysis/Cache/SalesMappingCache';

// -------------------------------------------------------------
// 0. Cache & Metadata (From api/Sales/route.ts, Build, Metadata, Mapping)
// -------------------------------------------------------------
export async function getSalesMonthsCache(refresh: boolean = false) {
  await requireSession();
  if (!refresh) {
    const { data: cacheRow, error: cacheErr } = await bhs_supabas
      .from('web_Sales_DB_Cache')
      .select('DATA')
      .eq('KEY', 'months_data')
      .single();

    if (!cacheErr && cacheRow && cacheRow.DATA) {
      return cacheRow.DATA;
    }
  }

  const { data, error } = await bhs_supabas.rpc('get_sales_months_summary');
  if (error) throw error;

  const monthsList = (data || []).map((row: any) => ({
    year: Number(row.year),
    month: Number(row.month),
    count: Number(row.count),
  }));

  await bhs_supabas
    .from('web_Sales_DB_Cache')
    .update({ DATA: monthsList, UPDATED_AT: new Date().toISOString() })
    .eq('KEY', 'months_data');

  return monthsList;
}

export async function getSalesDataCache(refresh: boolean = false) {
  await requireSession();
  if (!refresh) {
    const { data: cacheRow, error: cacheErr } = await bhs_supabas
      .from('web_Sales_DB_Cache')
      .select('DATA')
      .eq('KEY', 'sales_data')
      .single();

    if (!cacheErr && cacheRow && cacheRow.DATA) {
      return cacheRow.DATA;
    }
  }

  const { error: rpcErr } = await bhs_supabas.rpc('refresh_sales_cache');
  if (rpcErr) throw rpcErr;

  const { data: freshCache, error: fetchErr } = await bhs_supabas
    .from('web_Sales_DB_Cache')
    .select('DATA')
    .eq('KEY', 'sales_data')
    .single();

  if (fetchErr) throw fetchErr;
  return freshCache?.DATA || [];
}

export async function deleteSalesMonth(year: number, month: number) {
  await requireSalesDeleteRight();
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = month === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(month + 1).padStart(2, '0')}-01`;

  const { error } = await bhs_supabas
    .from('web_Sales_DB')
    .delete()
    .gte('INVOICE DATE', startDate)
    .lt('INVOICE DATE', endDate);

  if (error) throw error;

  await bhs_supabas.from('web_Sales_DB_Cache').update({ DATA: null }).eq('KEY', 'sales_data');
  await bhs_supabas.from('web_Sales_DB_Cache').update({ DATA: null }).eq('KEY', 'months_data');
  await rebuildCacheAfterDelete();

  return { success: true };
}

/**
 * The Sales tabs read the saved cache file — rebuild it so deleted rows disappear there too.
 * The rebuild reads the whole Sales table, so it runs AFTER the answer is sent (the delete returns at once).
 */
async function rebuildCacheAfterDelete() {
  invalidateMemoryCache();
  const job = async () => {
    try {
      await buildAndSaveCache();
    } catch (e) {
      console.error('Sales deleted but cache rebuild failed (press Refresh in Sales):', e);
      invalidateMemoryCache();
    }
  };
  try {
    after(job);
  } catch {
    void job(); // not inside a request: run it without waiting
  }
}

export async function deleteAllSalesData() {
  await requireSalesDeleteRight();
  const { error } = await bhs_supabas
    .from('web_Sales_DB')
    .delete()
    .neq('ID', 'dummy_id_to_match_all'); // .neq acts as a hack to delete all rows

  if (error) throw error;

  await bhs_supabas.from('web_Sales_DB_Cache').update({ DATA: null }).eq('KEY', 'sales_data');
  await bhs_supabas.from('web_Sales_DB_Cache').update({ DATA: null }).eq('KEY', 'months_data');

  await rebuildCacheAfterDelete();

  return { success: true };
}

export async function buildSalesCache() {
  await requireSession();
  const { rows } = await buildAndSaveCache();
  return { success: true, rows };
}

async function getSalesMetadataUncached(userId: string, forceRefresh: boolean = false) {
  await requireSession();
  if (forceRefresh) {
    invalidateMemoryCache();
    invalidateMappingCache();
    await buildAndSaveCache();
  }

  const augmentedData = await getFilteredSalesData(userId);
  const myMappings = await getMappingServer(userId);

  const areas = new Set<string>();
  const markets = new Set<string>();
  const merchandisers = new Set<string>();
  const salesReps = new Set<string>();
  const productTags = new Set<string>();
  const products = new Set<string>();
  const productCategoryByName: Record<string, string> = {};
  const customerMainNames = new Set<string>();
  const customerSubNames = new Set<string>();
  const customerTags = new Set<string>();
  const customerClasses = new Set<string>();
  const years = new Set<string>();

  myMappings.forEach(m => {
    if (m.area) areas.add(m.area);
    if (m.market) markets.add(m.market);
    if (m.merchandiser) merchandisers.add(m.merchandiser);
    if (m.salesRep) salesReps.add(m.salesRep);
    if (m.customerMainName) customerMainNames.add(m.customerMainName);
    if (m.customerSubName) customerSubNames.add(m.customerSubName);
    if (m.customerTag) customerTags.add(m.customerTag);
    if (m.customerClass) customerClasses.add(m.customerClass);
  });

  let latestDate = 0;

  augmentedData.forEach(item => {
    if (item.area) areas.add(item.area);
    if (item.market) markets.add(item.market);
    if (item.merchandiser) merchandisers.add(item.merchandiser);
    if (item.salesRep) salesReps.add(item.salesRep);
    if (item.productTag) productTags.add(item.productTag);
    if (item.product) {
      products.add(item.product);
      if (item.productTag) productCategoryByName[item.product] = item.productTag;
    }
    if (item.customerMainName) customerMainNames.add(item.customerMainName);
    if (item.customerName) customerSubNames.add(item.customerName);
    if (item.customerTag) customerTags.add(item.customerTag);
    if (item.customerClass) customerClasses.add(item.customerClass);

    if (item.invoiceDate) {
      const d = new Date(item.invoiceDate);
      if (!isNaN(d.getTime())) {
        years.add(d.getFullYear().toString());
        if (d.getTime() > latestDate) latestDate = d.getTime();
      }
    }
  });

  const lastUpdated = latestDate > 0
    ? new Date(latestDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : null;

  return {
    uniqueValues: {
      areas: Array.from(areas).sort(),
      markets: Array.from(markets).sort(),
      merchandisers: Array.from(merchandisers).sort(),
      salesReps: Array.from(salesReps).sort(),
      productTags: Array.from(productTags).sort(),
      products: Array.from(products).sort(),
      productCategoryByName,
      customerMainNames: Array.from(customerMainNames).sort(),
      customerSubNames: Array.from(customerSubNames).sort(),
      customerTags: Array.from(customerTags).sort(),
      customerClasses: Array.from(customerClasses).sort(),
      years: Array.from(years).sort((a, b) => b.localeCompare(a))
    },
    lastUpdated
  };
}

export async function uploadSalesMappingsBulk(userId: string, mapping: any) {
  await requireSession();
  const isManager = await checkHasSalesDataAccess(userId);
  if (!isManager) {
    throw new Error('Unauthorized. Only sales managers can upload mappings.');
  }

  if (!mapping || Object.keys(mapping).length === 0) {
    return { success: true, message: 'No mapping data provided' };
  }

  const { userMapById, userMapByName } = await loadUserMaps();
  const { custMapById, custMapByName } = await loadCustomerMaps();

  const updates: { customerId: string; data: any }[] = [];
  
  for (const rawCustomerId of Object.keys(mapping)) {
    const customerId = resolveCustomerId(rawCustomerId, custMapById, custMapByName);
    if (!customerId) continue;

    const data = mapping[rawCustomerId];
    const repRaw = String(data.salesRep || data.salesRepId || '').trim();
    const repId = resolveSalesRepUserId(repRaw, userMapById, userMapByName);
    const merchRaw = String(data.merchandiserId || data.merchandiser || '').trim();
    const merchId = resolveMerchandiserUserId(merchRaw, userMapById, userMapByName);

    updates.push({
      customerId,
      data: {
        SALES_REP: repId,
        MARKET: data.market || '',
        MERCHANDISER: merchId,
      }
    });
  }

  const chunkSize = 50;
  for (let i = 0; i < updates.length; i += chunkSize) {
    const chunk = updates.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(u => 
        bhs_supabas
          .from('bhs_CUSTOMERS')
          .update(u.data)
          .eq('CUSTOMER ID', u.customerId)
      )
    );
  }

  invalidateMappingCache();

  return { success: true, message: `Uploaded ${updates.length} mappings successfully` };
}

// -------------------------------------------------------------
// 1. Overview Data
// -------------------------------------------------------------



async function getOverviewDataUncached(userId: string, filters: any) {
  await requireSession();
  const augmentedData = await getFilteredSalesData(userId);
  return buildOverviewFromFilteredData(augmentedData, filters);
}

// -------------------------------------------------------------
// 2. Daily Sales Data
// -------------------------------------------------------------
export async function fetchSalesStockRawData(userId: string, filters: any) {
  await requireSession();
  const data = await getFilteredSalesData(userId);
  return applySalesCommonFilters(data, filters);
}

export async function getDailySalesData(userId: string, filters: any, invoiceTypeFilter: string) {
  await requireSession();
  const raw = await fetchSalesStockRawData(userId, filters);
  return buildDailySalesFromRaw(raw, invoiceTypeFilter);
}

// -------------------------------------------------------------
// 3. Statistics Data
// -------------------------------------------------------------
export async function getStatisticsData(userId: string, filters: any) {
  await requireSession();
  const raw = await fetchSalesStockRawData(userId, filters);
  return buildStatisticsFromRaw(raw);
}

// -------------------------------------------------------------
// 4. Top 10 Data
// -------------------------------------------------------------
async function getTop10DataUncached(userId: string, filters: any) {
  await requireSession();
  const augmentedData = await getFilteredSalesData(userId);

  let globallyFilteredData = augmentedData;
  if (filters) {
    const { invoiceType, year, month, dateFrom, dateTo, area, market, merchandiser, salesRep, productTag, product, customerName, customerTag, customerClass } = filters;

    if (invoiceType && invoiceType !== 'all') {
      globallyFilteredData = globallyFilteredData.filter(item => {
        const num = item.invoiceNumber?.trim().toUpperCase() || '';
        if (invoiceType === 'sales') return isSalesInvoiceNo(num);
        if (invoiceType === 'returns') return isReturnInvoiceNo(num);
        return true;
      });
    }
    if (productTag) globallyFilteredData = globallyFilteredData.filter(i => inSel(i.productTag, productTag));
    if (product) globallyFilteredData = globallyFilteredData.filter(i => inSel(i.product, product));
    if (customerTag) globallyFilteredData = globallyFilteredData.filter(i => i.customerTag === customerTag);
    if (customerName) globallyFilteredData = globallyFilteredData.filter(i => i.customerName === customerName || i.customerMainName === customerName);
    if (customerClass) globallyFilteredData = globallyFilteredData.filter(i => i.customerClass === customerClass);
    if (area) globallyFilteredData = globallyFilteredData.filter(i => i.area === area);
    if (market) globallyFilteredData = globallyFilteredData.filter(i => i.market === market);
    if (merchandiser) globallyFilteredData = globallyFilteredData.filter(i => i.merchandiser === merchandiser);
    if (salesRep) globallyFilteredData = globallyFilteredData.filter(i => i.salesRep === salesRep);
    if (year) {
      const yearNum = parseInt(year, 10);
      globallyFilteredData = globallyFilteredData.filter(item => {
        if (!item.invoiceDate) return false;
        const d = new Date(item.invoiceDate);
        return !isNaN(d.getTime()) && d.getFullYear() === yearNum;
      });
    }
    if (month) {
      const monthNum = parseInt(month, 10);
      globallyFilteredData = globallyFilteredData.filter(item => {
        if (!item.invoiceDate) return false;
        const d = new Date(item.invoiceDate);
        return !isNaN(d.getTime()) && d.getMonth() + 1 === monthNum;
      });
    }
    if (dateFrom || dateTo) {
      globallyFilteredData = globallyFilteredData.filter(item => {
        if (!item.invoiceDate) return false;
        const itemDate = new Date(item.invoiceDate);
        if (isNaN(itemDate.getTime())) return false;
        if (dateFrom && itemDate < new Date(dateFrom)) return false;
        if (dateTo) {
          const toDate = new Date(dateTo);
          toDate.setHours(23, 59, 59, 999);
          if (itemDate > toDate) return false;
        }
        return true;
      });
    }
  }

  const productMap = new Map<string, any>();
  const mainCustomerMap = new Map<string, any>();
  const subCustomerMap = new Map<string, any>();

  globallyFilteredData.forEach(item => {
    const pKey = item.productId || item.product;
    const exP = productMap.get(pKey) || { productId: item.productId || '', barcodes: new Set(), products: new Set(), totalAmount: 0, totalQty: 0, invoiceNumbers: new Set() };
    if (item.barcode) exP.barcodes.add(item.barcode);
    if (item.product) exP.products.add(item.product);
    exP.totalAmount += Number(item.amount) || 0;
    exP.totalQty += Number(item.qty) || 0;
    if (item.invoiceNumber) exP.invoiceNumbers.add(item.invoiceNumber);
    productMap.set(pKey, exP);

    const mainKey = item.customerMainName || item.customerName || 'Unknown';
    const mainDisplay = item.customerMainName || item.customerName || 'Unknown';
    const exMain = mainCustomerMap.get(mainKey) || { customer: mainDisplay, totalAmount: 0, totalQty: 0, invoiceNumbers: new Set() };
    exMain.totalAmount += Number(item.amount) || 0;
    exMain.totalQty += Number(item.qty) || 0;
    if (item.invoiceNumber) exMain.invoiceNumbers.add(item.invoiceNumber);
    mainCustomerMap.set(mainKey, exMain);

    const subKey = item.customerId || item.customerName || 'Unknown';
    const subDisplay = item.customerName || 'Unknown';
    const exSub = subCustomerMap.get(subKey) || { customer: subDisplay, totalAmount: 0, totalQty: 0, invoiceNumbers: new Set() };
    exSub.totalAmount += Number(item.amount) || 0;
    exSub.totalQty += Number(item.qty) || 0;
    if (item.invoiceNumber) exSub.invoiceNumbers.add(item.invoiceNumber);
    subCustomerMap.set(subKey, exSub);
  });

  const productsData = Array.from(productMap.values()).map(p => ({
    productId: p.productId,
    barcode: Array.from(p.barcodes).join(', ') || '-',
    products: Array.from(p.products) as string[],
    totalAmount: p.totalAmount,
    totalQty: p.totalQty,
    transactions: p.invoiceNumbers.size
  }));

  const mapCustomers = (map: Map<string, any>) =>
    Array.from(map.values()).map(c => ({
      customer: c.customer,
      totalAmount: c.totalAmount,
      totalQty: c.totalQty,
      transactions: c.invoiceNumbers.size
    }));

  const mainCustomersData = mapCustomers(mainCustomerMap);
  const subCustomersData = mapCustomers(subCustomerMap);

  return { productsData, mainCustomersData, subCustomersData };
}

// -------------------------------------------------------------
// 5. New Listings Data
// First purchase in a customer's lifetime, keyed by canonical Product ID.
// -------------------------------------------------------------
function _normListingId(value: any): string {
  if (value == null || value === '') return '';
  const text = String(value).trim().toUpperCase();
  if (!text || text === '-' || text === 'NULL' || text === 'UNDEFINED') return '';
  return /^\d+\.0+$/.test(text) ? text.replace(/\.0+$/, '') : text;
}

function _isSalesInvoiceNumber(invoiceNumber: any): boolean {
  const inv = String(invoiceNumber || '').trim().toUpperCase();
  return isSalesInvoiceNo(inv) && !isReturnInvoiceNo(inv);
}

function _parseInvoiceTime(invoiceDate: any): number {
  if (!invoiceDate) return NaN;
  if (invoiceDate instanceof Date) {
    const time = invoiceDate.getTime();
    return isNaN(time) ? NaN : time;
  }
  return Date.parse(String(invoiceDate).trim());
}

function _buildCanonicalProductIds(rows: any[]): Map<string, string> {
  const canonical = new Map<string, string>();
  for (const item of rows) {
    const rawId = _normListingId(item.productId);
    const barcode = _normListingId(item.barcode);
    if (!rawId || !barcode || rawId === barcode) continue;
    canonical.set(rawId, rawId);
    canonical.set(barcode, rawId);
  }
  return canonical;
}

function _resolveListingProductId(item: any, canonical: Map<string, string>): string {
  const rawId = _normListingId(item.productId);
  const barcode = _normListingId(item.barcode);
  return canonical.get(rawId) || canonical.get(barcode) || rawId || barcode;
}

function _matchesListingFilters(item: any, filters: any): boolean {
  if (!filters) return true;
  const { area, market, merchandiser, salesRep, productTag, product, customerMainName, customerSubName, customerTag, customerClass } = filters;
  if (productTag && !inSel(item.productTag, productTag)) return false;
  if (product && !inSel(item.product, product)) return false;
  if (customerTag && item.customerTag !== customerTag) return false;
  // the same customer filters as every other Sales tab (applySalesCommonFilters)
  if (customerMainName && item.customerMainName !== customerMainName) return false;
  if (customerSubName && item.customerName !== customerSubName) return false;
  if (customerClass && item.customerClass !== customerClass) return false;
  if (area && item.area !== area) return false;
  if (market && item.market !== market) return false;
  if (merchandiser && item.merchandiser !== merchandiser) return false;
  if (salesRep && item.salesRep !== salesRep) return false;
  return true;
}

async function getNewListingsDataUncached(userId: string, filters: any) {
  await requireSession();
  const augmentedData = await getFilteredSalesData(userId);
  const canonicalProductIds = _buildCanonicalProductIds(augmentedData);

  const firstPurchaseMap = new Map<string, { time: number, invoiceItem: any }>();

  for (const item of augmentedData) {
    if (!_isSalesInvoiceNumber(item.invoiceNumber)) continue;
    const customerId = _normListingId(item.customerId);
    const productId = _resolveListingProductId(item, canonicalProductIds);
    if (!customerId || !productId) continue;
    const itemTime = _parseInvoiceTime(item.invoiceDate);
    if (isNaN(itemTime)) continue;
    const key = `${customerId}|||${productId}`;
    const existing = firstPurchaseMap.get(key);
    if (!existing || itemTime < existing.time) {
      firstPurchaseMap.set(key, { time: itemTime, invoiceItem: item });
    }
  }

  const monthlyListings: Record<string, any> = {};

  for (const [key, data] of firstPurchaseMap.entries()) {
    const { time, invoiceItem } = data;
    if (!_matchesListingFilters(invoiceItem, filters)) continue;

    const date = new Date(time);
    if (filters) {
      const { year, month, dateFrom, dateTo } = filters;
      if (year && date.getFullYear() !== parseInt(year, 10)) continue;
      if (month && date.getMonth() + 1 !== parseInt(month, 10)) continue;
      if (dateFrom && time < Date.parse(dateFrom)) continue;
      if (dateTo) {
        const tDate = new Date(dateTo);
        tDate.setHours(23, 59, 59, 999);
        if (time > tDate.getTime()) continue;
      }
    }

    const yearStr = date.getFullYear();
    const monthStr = date.getMonth() + 1;
    const monthKey = `${yearStr}-${monthStr < 10 ? '0' : ''}${monthStr}`;

    if (!monthlyListings[monthKey]) monthlyListings[monthKey] = { products: {} };

    const [, productId] = key.split('|||');
    const barcode = invoiceItem.barcode || '-';
    const productName = invoiceItem.product;
    const customerId = _normListingId(invoiceItem.customerId);
    const customerName = invoiceItem.customerName || invoiceItem.customerMainName || 'Unknown';

    if (!monthlyListings[monthKey].products[productId]) {
      monthlyListings[monthKey].products[productId] = { barcode, productName, customersMap: new Map() };
    }
    monthlyListings[monthKey].products[productId].customersMap.set(customerId, customerName);
  }

  const result: any[] = [];
  const sortedMonths = Object.keys(monthlyListings).sort().reverse();

  for (const monthKey of sortedMonths) {
    const productsData = monthlyListings[monthKey].products;
    const productsArr: any[] = [];
    const uniqueCustomersInMonth = new Set<string>();

    for (const [productId, pData] of Object.entries(productsData)) {
      const customersArr = Array.from((pData as any).customersMap.entries()).map(([id, name]: any) => {
        uniqueCustomersInMonth.add(id as string);
        return { id, name };
      }).sort((a: any, b: any) => a.name.localeCompare(b.name));

      productsArr.push({
        productId,
        barcode: (pData as any).barcode,
        productName: (pData as any).productName,
        customers: customersArr,
        customersCount: customersArr.length
      });
    }

    productsArr.sort((a, b) => {
      if (b.customersCount !== a.customersCount) return b.customersCount - a.customersCount;
      return (a.productName || '').localeCompare(b.productName || '');
    });

    const [y, m] = monthKey.split('-');
    const monthName = new Date(parseInt(y), parseInt(m) - 1).toLocaleString('default', { month: 'long' });

    result.push({
      monthKey,
      monthName: `${monthName} ${y}`,
      uniqueProductsCount: productsArr.length,
      uniqueCustomersCount: uniqueCustomersInMonth.size,
      products: productsArr
    });
  }

  return result;
}



export async function getSalesWatermarkServer(): Promise<string | null> {
  await requireSession();
  return getSalesWatermark();
}

export async function getSalesDeltaServer(watermark: string): Promise<any[]> {
  await requireSession();
  return getSalesDelta(watermark);
}


import { resolveSalesUserContext, isMappingAssignedToUser, getGlobalMappings, hideCost } from '@/app/SalesAnalysis/Cache/SalesMappingCache';

// -------------------------------------------------------------
// SECURE CLIENT DATA FETCH (Delta or Full)
// -------------------------------------------------------------
export async function getClientSalesData(userId: string, watermark?: string): Promise<any[]> {
  await requireSession();
  const userContext = await resolveSalesUserContext(userId);
  if (!userContext) return [];

  let rawSales = [];
  if (!watermark) {
    // No watermark -> Fetch full cache JSON
    rawSales = await getSalesDataServer();
  } else {
    // Has watermark -> Fetch only delta rows
    rawSales = await getSalesDeltaServer(watermark);
  }

  const allMappings = await getGlobalMappings();
  const { cleanUserId, cleanUserName, hasSalesDataAccess, canSeeCosts, managedKeys } = userContext;

  const processed: any[] = [];
  rawSales.forEach((item: any) => {
    const cId = String(item.customerId || '').trim().toUpperCase();
    const mapping = allMappings.get(cId);

    const isAssigned = isMappingAssignedToUser(mapping, cleanUserId, cleanUserName, managedKeys);

    if (hasSalesDataAccess || isAssigned) {
      processed.push({
        ...item,
        customerMainName: mapping?.customerMainName || item.customerMainName,
        customerName: mapping?.customerSubName || item.customerName,
        area: mapping?.area || '',
        market: mapping?.market || '',
        merchandiser: mapping?.merchandiser || '',
        merchandiserId: mapping?.merchandiserId || '',
        salesRep: mapping?.salesRep || '',
        salesRepId: mapping?.userId || '',
        customerTag: mapping?.customerTag || item.customerTag || '',
        customerClass: mapping?.customerClass || item.customerClass || '',
      });
    }
  });

  // users without 'view-costs' never receive the cost
  return canSeeCosts ? processed : processed.map(hideCost);
}

// ── Cached entry points: same user data + same filters -> saved result (see memoSalesResult) ──
export async function getSalesMetadata(userId: string, forceRefresh: boolean = false) {
  await requireSession();
  if (forceRefresh) return getSalesMetadataUncached(userId, true);
  return memoSalesResult('metadata', userId, [], () => getSalesMetadataUncached(userId, false));
}

export async function getOverviewData(userId: string, filters: any) {
  await requireSession();
  return memoSalesResult('overview', userId, [filters], () => getOverviewDataUncached(userId, filters));
}

export async function getTop10Data(userId: string, filters: any) {
  await requireSession();
  return memoSalesResult('top10', userId, [filters], () => getTop10DataUncached(userId, filters));
}

export async function getNewListingsData(userId: string, filters: any) {
  await requireSession();
  return memoSalesResult('newListings', userId, [filters], () => getNewListingsDataUncached(userId, filters));
}
