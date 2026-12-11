import { bhs_supabas, hasSalesDataAccessFromDb, parseBoolFlag } from '@/app/api/Supabase/supabase';
import { getSalesDataServer } from '@/app/SalesAnalysis/Cache/SalesCache';
import { getSession } from '@/app/Admin/Utils/session';
import { getManagedReps } from '@/app/Admin/Utils/AreaManagers';

let globalMappingCache: Map<string, any> | null = null;
let cachedUsersList: { id: string; name: string }[] | null = null;
let globalCustomerTagCache: Map<string, string> | null = null;
let globalCustomerClassCache: Map<string, string> | null = null;

// ─────────────────────────────────────────────────────────────
//  PER-USER CACHES (warm server instance)
//  - userContextCache: user's name / data-access flag, short TTL so
//    permission changes still apply within a minute.
//  - userDataCache: the user's mapped sales rows. Reused as long as the
//    underlying sales cache and mapping cache are the same objects, so it
//    rebuilds automatically after a refresh or mapping upload.
//    All full-access users share one entry.
// ─────────────────────────────────────────────────────────────
const USER_CONTEXT_TTL_MS = 60_000;
const USER_DATA_CACHE_MAX = 25;
const userContextCache = new Map<string, { ctx: SalesUserContext | null; at: number }>();
const userDataCache = new Map<string, { raw: any[]; mappings: Map<string, any>; data: any[] }>();

/** Same data -> same key: full-access users share one, others get their own (and no-cost users a separate one). */
function userDataKey(ctx: SalesUserContext): string {
  return (ctx.hasSalesDataAccess ? '__ALL__' : `${ctx.cleanUserId}|${ctx.cleanUserName}|${ctx.managedKeys.join(',')}`) + (ctx.canSeeCosts ? '' : '|NO_COST');
}

// ─────────────────────────────────────────────────────────────
//  RESULT MEMO (warm server instance)
//  A tab's result for (user data, filters) is kept until the sales data or the
//  mappings change (they are new objects then, so old results are ignored).
//  Same request twice at the same time -> computed once.
// ─────────────────────────────────────────────────────────────
const RESULT_MEMO_MAX = 200;
const resultMemo = new Map<string, { data: any[]; value: unknown }>();
const resultInFlight = new Map<string, Promise<unknown>>();

function stableKey(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(stableKey).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).sort().filter((k) => obj[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableKey(obj[k])}`).join(',')}}`;
}

export async function memoSalesResult<T>(name: string, userId: string, args: unknown[], compute: () => Promise<T>): Promise<T> {
  const ctx = await resolveSalesUserContext(userId);
  if (!ctx) return compute();
  const data = await getFilteredSalesData(userId);
  const key = `${name}#${userDataKey(ctx)}#${stableKey(args)}`;

  const hit = resultMemo.get(key);
  if (hit && hit.data === data) {
    resultMemo.delete(key);
    resultMemo.set(key, hit); // recently used
    return hit.value as T;
  }

  const running = resultInFlight.get(key);
  if (running) return running as Promise<T>;

  const started = Date.now();
  const promise = compute()
    .then((value) => {
      resultMemo.set(key, { data, value });
      if (resultMemo.size > RESULT_MEMO_MAX) {
        const oldest = resultMemo.keys().next().value;
        if (oldest !== undefined) resultMemo.delete(oldest);
      }
      const ms = Date.now() - started;
      if (ms > 400) console.log(`⏱️ Sales ${name}: ${ms} ms (${data.length} rows)`);
      return value;
    })
    .finally(() => resultInFlight.delete(key));
  resultInFlight.set(key, promise);
  return promise;
}

/** Forget saved tab results (e.g. after hiding / restoring an inactive customer). */
export function clearSalesResultMemo() {
  resultMemo.clear();
}

export async function getGlobalMappings(): Promise<Map<string, any>> {
  if (globalMappingCache) return globalMappingCache;

  const { data: users, error: userErr } = await bhs_supabas.from('bhs_USERS').select('ID, NAME');
  const userMap = new Map<string, string>();
  const userMapByName = new Map<string, string>();
  if (!userErr && users) {
    users.forEach(u => {
      userMap.set(u.ID, u.NAME);
      userMapByName.set(String(u.NAME || '').trim().toUpperCase(), u.ID);
    });
    cachedUsersList = users
      .map(u => ({ id: u.ID, name: u.NAME }))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  } else {
    cachedUsersList = [];
  }

  const { data: customers, error: custErr } = await bhs_supabas
    .from('bhs_CUSTOMERS')
    .select('"CUSTOMER ID", "CUSTOMER MAIN NAME", "CUSTOMER SUB NAME", "CUSTOMER CITY", "CUSTOMER TAG", "CUSTOMER CLASS", "SALES_REP", "MARKET", "MERCHANDISER"');

  const mappingMap = new Map<string, any>();
  const tagMap = new Map<string, string>();
  const classMap = new Map<string, string>();

  if (!custErr && customers) {
    customers.forEach(c => {
      const cId = String(c['CUSTOMER ID']).trim().toUpperCase();
      const tag = String(c['CUSTOMER TAG'] || '').trim();
      const customerClass = String(c['CUSTOMER CLASS'] || '').trim();
      if (tag) tagMap.set(cId, tag);
      if (customerClass) classMap.set(cId, customerClass);

      const rawRep = String(c['SALES_REP'] || '').trim();
      const repId = userMap.has(rawRep) ? rawRep : (userMapByName.get(rawRep.toUpperCase()) || rawRep);
      const rawMerch = String(c['MERCHANDISER'] || '').trim();
      const merchId = userMap.has(rawMerch) ? rawMerch : (userMapByName.get(rawMerch.toUpperCase()) || rawMerch);

      mappingMap.set(cId, {
        id: c['CUSTOMER ID'],
        customerId: c['CUSTOMER ID'],
        userId: repId,
        // a salesperson who is not a user is shown by the name written on the customer
        salesRep: userMap.get(repId) || rawRep,
        area: String(c['CUSTOMER CITY'] || '').trim(),
        market: String(c['MARKET'] || '').trim(),
        merchandiserId: merchId,
        merchandiser: userMap.get(merchId) || (userMapByName.has(rawMerch.toUpperCase()) ? rawMerch : ''),
        customerMainName: c['CUSTOMER MAIN NAME'] || '',
        customerSubName: c['CUSTOMER SUB NAME'] || '',
        customerTag: tag,
        customerClass: customerClass,
      });
    });
  }

  globalCustomerTagCache = tagMap;
  globalCustomerClassCache = classMap;
  globalMappingCache = mappingMap;
  console.log(`🗺️ Global mappings cached: ${mappingMap.size} entries`);
  return mappingMap;
}

type SalesUserContext = {
  cleanUserId: string;
  cleanUserName: string;
  hasSalesDataAccess: boolean;
  /** ids + names (upper-case) of the salespersons this user supervises as an area manager */
  managedKeys: string[];
  /** false -> product costs are never sent to this user (they are set to 0 on the server) */
  canSeeCosts: boolean;
};

/**
 * Same rule as the Sales screen: admins always see costs; anyone else (FULL DATA ACCESS included)
 * loses them when 'sales-actions' exists without 'view-costs'.
 */
function canSeeCostsFromDb(user: any): boolean {
  if (String(user?.ROLE || '').trim().toLowerCase() === 'admin') return true;
  const roleStr = String(user?.AUTHORITY || '').trim();
  if (!roleStr || roleStr === 'Admin') return true;
  try {
    const perms = JSON.parse(roleStr);
    if (perms?.['sales-actions'] !== undefined) {
      return Array.isArray(perms['sales-actions']) && perms['sales-actions'].includes('view-costs');
    }
  } catch {
    // not JSON -> default: visible
  }
  return true;
}

/** Removes the cost from a sales row (users without the 'view-costs' permission). */
function hideCost(item: any): any {
  return { ...item, productCost: 0 };
}

function isMappingAssignedToUser(
  mapping: { userId?: string; salesRep?: string } | undefined,
  cleanUserId: string,
  cleanUserName: string,
  managedKeys: string[] = []
): boolean {
  if (!mapping) return false;
  const repValue = String(mapping.userId || '').trim().toUpperCase();
  if (!repValue) return false;
  if (repValue === cleanUserId) return true;
  if (cleanUserName && repValue === cleanUserName) return true;
  if (cleanUserName && String(mapping.salesRep || '').trim().toUpperCase() === cleanUserName) return true;
  // area manager: the customers of the salespersons he supervises
  if (managedKeys.length) {
    if (managedKeys.includes(repValue)) return true;
    const repName = String(mapping.salesRep || '').trim().toUpperCase();
    if (repName && managedKeys.includes(repName)) return true;
  }
  return false;
}

async function resolveSalesUserContext(_userIdFromClient: string): Promise<SalesUserContext | null> {
  // The user is taken from the signed session cookie, never from the id the
  // browser sends — otherwise anyone could pass another user's id.
  const session = await getSession();
  const cleanUserId = String(session?.uid || '').trim().toUpperCase();
  if (!cleanUserId) return null;

  const cached = userContextCache.get(cleanUserId);
  if (cached && Date.now() - cached.at < USER_CONTEXT_TTL_MS) return cached.ctx;

  const ctx = await fetchSalesUserContext(cleanUserId);
  userContextCache.set(cleanUserId, { ctx, at: Date.now() });
  return ctx;
}

async function fetchSalesUserContext(cleanUserId: string): Promise<SalesUserContext | null> {
  const { data: user } = await bhs_supabas
    .from('bhs_USERS')
    .select('*') // works before and after renaming SALES_DATA_ACCESS -> FULL_DATA_ACCESS
    .eq('ID', cleanUserId)
    .maybeSingle();

  if (!user) return null;

  // admin of the Sales module (Admin → Module Admins): all the data + costs, like the admin
  const { data: salesAdmin } = await bhs_supabas
    .from('app_MODULE_ADMINS')
    .select('ID')
    .eq('USER_ID', String(user.ID ?? cleanUserId))
    .eq('MODULE_ID', 'sales')
    .limit(1);
  const isSalesAdmin = Array.isArray(salesAdmin) && salesAdmin.length > 0;

  return {
    cleanUserId,
    cleanUserName: String(user.NAME || '').trim().toUpperCase(),
    hasSalesDataAccess: isSalesAdmin || hasSalesDataAccessFromDb(user),
    managedKeys: (await getManagedReps(String(user.ID ?? cleanUserId))).keys,
    canSeeCosts: isSalesAdmin || canSeeCostsFromDb(user),
  };
}

export async function getMappingServer(userId: string): Promise<Map<string, any>> {
  const allMappings = await getGlobalMappings();
  const userContext = await resolveSalesUserContext(userId);

  if (!userContext) return new Map();
  if (userContext.hasSalesDataAccess) return allMappings;

  const filtered = new Map<string, any>();
  allMappings.forEach((val, key) => {
    if (isMappingAssignedToUser(val, userContext.cleanUserId, userContext.cleanUserName, userContext.managedKeys)) {
      filtered.set(key, val);
    }
  });

  return filtered;
}

export function invalidateMappingCache(userId?: string) {
  globalMappingCache = null;
  cachedUsersList = null;
  globalCustomerTagCache = null;
  globalCustomerClassCache = null;
  userContextCache.clear();
  userDataCache.clear();
  resultMemo.clear();
  console.log('🗑️ Global mapping cache invalidated');
}

export async function getCachedUsersList(): Promise<{ id: string; name: string }[]> {
  await getGlobalMappings();
  return cachedUsersList || [];
}

export function applyMapping(item: any, mappingMap: Map<string, any>): any {
  if (mappingMap.size === 0) return item;
  const cId = String(item.customerId || '').trim().toUpperCase();
  const mapping = mappingMap.get(cId);
  if (!mapping) return item;
  return {
    ...item,
    customerMainName: mapping.customerMainName || item.customerMainName,
    customerName: mapping.customerSubName || item.customerName,
    area: mapping.area || item.area,
    market: mapping.market || item.market,
    merchandiser: mapping.merchandiser || item.merchandiser,
    merchandiserId: mapping.merchandiserId || '',
    salesRep: mapping.salesRep || item.salesRep,
    salesRepId: mapping.userId || '',
    customerTag: mapping.customerTag || globalCustomerTagCache?.get(cId) || item.customerTag || '',
    customerClass: mapping.customerClass || globalCustomerClassCache?.get(cId) || item.customerClass || '',
  };
}

export async function getFilteredSalesData(userId: string): Promise<any[]> {
  const userContext = await resolveSalesUserContext(userId);
  if (!userContext) return [];

  const rawSales = await getSalesDataServer();
  const allMappings = await getGlobalMappings();
  const { cleanUserId, cleanUserName, hasSalesDataAccess, canSeeCosts, managedKeys } = userContext;

  // Same sales cache + same mappings -> same result: reuse it.
  const cacheKey = userDataKey(userContext);
  const hit = userDataCache.get(cacheKey);
  if (hit && hit.raw === rawSales && hit.mappings === allMappings) {
    userDataCache.delete(cacheKey);
    userDataCache.set(cacheKey, hit); // mark as recently used
    return hit.data;
  }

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
        customerTag: mapping?.customerTag || globalCustomerTagCache?.get(cId) || item.customerTag || '',
        customerClass: mapping?.customerClass || globalCustomerClassCache?.get(cId) || item.customerClass || '',
        ...(canSeeCosts ? {} : { productCost: 0 }),
      });
    }
  });

  userDataCache.delete(cacheKey);
  userDataCache.set(cacheKey, { raw: rawSales, mappings: allMappings, data: processed });
  if (userDataCache.size > USER_DATA_CACHE_MAX) {
    const oldest = userDataCache.keys().next().value;
    if (oldest !== undefined) userDataCache.delete(oldest);
  }

  return processed;
}

async function checkHasSalesDataAccess(userId: string): Promise<boolean> {
  const userContext = await resolveSalesUserContext(userId);
  return userContext?.hasSalesDataAccess ?? false;
}

export { checkHasSalesDataAccess, isMappingAssignedToUser, resolveSalesUserContext, hideCost };

export function isLegacyMappingRowId(value: string): boolean {
  return /^R-\d+$/i.test(String(value || '').trim());
}

export async function normalizeMappingCustomerId(customerId: string): Promise<string> {
  const id = String(customerId || '').trim();
  if (!id) throw new Error('Customer ID is required');

  const { data, error } = await bhs_supabas
    .from('bhs_CUSTOMERS')
    .select('"CUSTOMER ID"')
    .eq('CUSTOMER ID', id)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error(`Customer ID "${id}" was not found.`);

  return String(data['CUSTOMER ID']).trim();
}

export function resolveSalesRepUserId(
  salesRepIdOrName: string,
  userMapById: Map<string, string>,
  userMapByName: Map<string, string>
): string {
  const raw = String(salesRepIdOrName || '').trim();
  if (!raw) return '';
  if (userMapById.has(raw)) return raw;
  return userMapByName.get(raw.toUpperCase()) || raw;
}

export const resolveMerchandiserUserId = resolveSalesRepUserId;

export async function loadUserMaps() {
  const { data: users, error } = await bhs_supabas.from('bhs_USERS').select('ID, NAME');
  if (error) throw error;

  const userMapById = new Map<string, string>();
  const userMapByName = new Map<string, string>();
  (users || []).forEach((u) => {
    userMapById.set(u.ID, u.NAME);
    userMapByName.set(String(u.NAME || '').trim().toUpperCase(), u.ID);
  });
  return { userMapById, userMapByName };
}

export async function loadCustomerMaps() {
  const { data: customers, error } = await bhs_supabas
    .from('bhs_CUSTOMERS')
    .select('"CUSTOMER ID", "CUSTOMER MAIN NAME", "CUSTOMER SUB NAME", "CUSTOMER CITY"');
  if (error) throw error;

  const custMapById = new Map<string, string>();
  const custMapByName = new Map<string, string>();
  const custCityById = new Map<string, string>();
  
  (customers || []).forEach(c => {
    const id = String(c['CUSTOMER ID'] || '').trim();
    if (!id) return;
    custMapById.set(id.toUpperCase(), id);
    custCityById.set(id.toUpperCase(), String(c['CUSTOMER CITY'] || '').trim());
    
    const mainName = String(c['CUSTOMER MAIN NAME'] || '').trim().toUpperCase();
    if (mainName) custMapByName.set(mainName, id);
    
    const subName = String(c['CUSTOMER SUB NAME'] || '').trim().toUpperCase();
    if (subName) custMapByName.set(subName, id);
  });
  
  return { custMapById, custMapByName, custCityById };
}

export function resolveCustomerId(
  rawIdOrName: string,
  custMapById: Map<string, string>,
  custMapByName: Map<string, string>
): string {
  const raw = String(rawIdOrName || '').trim();
  if (!raw) return '';
  const upperRaw = raw.toUpperCase();
  if (custMapById.has(upperRaw)) return custMapById.get(upperRaw)!;
  if (custMapByName.has(upperRaw)) return custMapByName.get(upperRaw)!;
  return '';
}
