'use server';
import { requireSession } from '@/lib/session';
import { getFilteredSalesData, memoSalesResult } from '@/app/SalesAnalysis/Cache/SalesMappingCache';
import { applySalesCommonFilters } from '@/app/SalesAnalysis/Utils/SalesDataFilters';
import { isReturnInvoiceNo } from '@/app/SalesAnalysis/Utils/InvoiceNumber';
import { loadFinSalesExtras } from '../Utils/FinSalesExtras';
import { applyExpensesToCats, computeDeductions, monthsOf } from '../Utils/FinSalesDeductions';

type MonthAgg = { m: string; sales: number; cost: number; paid: number; free: number; returns: number; freeCost: number };
type Dim = { name: string; sales: number; cost: number; paidUnits: number; freeUnits: number; returns: number; freeCost: number };

const EN_NAMES: Record<string, string> = {
  'منتجات مصنع الرمال': 'Al Rimal Factory Products', 'مياه شرب': 'Drinking Water',
  'اكواب واواني': 'Cups & Disposables', 'اكياس مهملات': 'Garbage Bags', 'بطاريات توشيبا': 'Toshiba Batteries',
  'حاويات الومنيوم': 'Aluminium Containers', 'صابون غسيل الايدي': 'Hand Wash Soap', 'معطرات': 'Air Fresheners',
  'مفارش طاولات': 'Table Covers', 'مناديل ورقية': 'Paper Tissues', 'منظفات  الزجاج': 'Glass Cleaners',
  'منظفات الزجاج': 'Glass Cleaners', 'منظفات الاواني': 'Dishwashing Liquids', 'منظفات الملابس': 'Laundry Detergents',
  'منظفات و مطهرات الارضيات': 'Floor Cleaners & Disinfectants', 'نايلون شفاف لتغليف الطعام': 'Cling Film',
  'ورق الومنيوم': 'Aluminium Foil', 'ورق نشاف': 'Paper Towels', 'منتجات الحاشي': 'Al Hashi Products',
};

function groupOf(path: string): string {
  const p = path.toLowerCase();
  if (p.includes('hashi') || path.includes('الحاشي')) return 'Al Hashi';
  // water gets its own section (drinking water category)
  const lastPart = (path.split('/').map(s => s.trim()).filter(Boolean).pop() || '').toLowerCase();
  if (lastPart.includes('مياه') || lastPart.includes('water')) return 'Water';
  if (p.includes('non-food') || p.includes('non food')) return 'Non-Food FMCG';
  if (p.includes('food fmcg')) return 'Food FMCG';
  if (p.includes('hashi') || path.includes('الحاشي')) return 'Al Hashi';
  return 'Other';
}
function displayName(path: string): string {
  const parts = path.split('/').map(s => s.trim()).filter(Boolean);
  const last = parts[parts.length - 1] || path;
  return EN_NAMES[last] || last;
}

// One normalised line: returns are negative, free goods flagged
function line(it: any) {
  const isRet = isReturnInvoiceNo(String(it.invoiceNumber || '').trim().toUpperCase());
  const sign = isRet ? -1 : 1;
  const rawAmount = Math.abs(Number(it.amount) || 0);
  const rawQty = Math.abs(Number(it.qty) || 0);
  const amount = sign * rawAmount, qty = sign * rawQty;
  const cost = (Number(it.productCost) || 0) * qty;
  const isFree = !isRet && rawAmount === 0 && rawQty > 0;
  let month = '';
  if (it.invoiceDate) {
    const d = new Date(it.invoiceDate);
    if (!isNaN(d.getTime())) month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  return { isRet, amount, qty, cost, isFree, rawAmount, month, category: String(it.productTag || 'Uncategorized') };
}
const mkDim = (name: string): Dim => ({ name, sales: 0, cost: 0, paidUnits: 0, freeUnits: 0, returns: 0, freeCost: 0 });
function addDim(map: Map<string, Dim>, name: string, l: ReturnType<typeof line>) {
  let d = map.get(name); if (!d) { d = mkDim(name); map.set(name, d); }
  d.sales += l.amount; d.cost += l.cost;
  if (l.isRet) d.returns += l.rawAmount;
  if (l.isFree) { d.freeUnits += l.qty; d.freeCost += l.cost; } else d.paidUnits += l.qty;
}
const filtered = async (userId: string, filters: any) =>
  applySalesCommonFilters(await getFilteredSalesData(userId), filters);

// ── 1. Categories (base for Overview / Categories / Profitability / Trends / Leakage / Compare) ──
async function baseCompute(userId: string, filters: any) {
  await requireSession();
  const data = await filtered(userId, filters);
  type Acc = { paid: number; free: number; sales: number; returns: number; cost: number; freeCost: number; skus: Set<string>; cust: Set<string>; months: Map<string, MonthAgg> };
  const cats = new Map<string, Acc>();
  for (const it of data) {
    const l = line(it);
    let a = cats.get(l.category);
    if (!a) { a = { paid: 0, free: 0, sales: 0, returns: 0, cost: 0, freeCost: 0, skus: new Set(), cust: new Set(), months: new Map() }; cats.set(l.category, a); }
    a.sales += l.amount; a.cost += l.cost;
    if (l.isRet) a.returns += l.rawAmount;
    if (l.isFree) { a.free += l.qty; a.freeCost += l.cost; } else a.paid += l.qty;
    const sku = it.productId || it.barcode || it.product; if (sku) a.skus.add(String(sku));
    const c = it.customerMainName || it.customerId || it.customerName; if (c) a.cust.add(String(c));
    if (l.month) {
      let mm = a.months.get(l.month);
      if (!mm) { mm = { m: l.month, sales: 0, cost: 0, paid: 0, free: 0, returns: 0, freeCost: 0 }; a.months.set(l.month, mm); }
      mm.sales += l.amount; mm.cost += l.cost;
      if (l.isRet) mm.returns += l.rawAmount;
      if (l.isFree) { mm.free += l.qty; mm.freeCost += l.cost; } else mm.paid += l.qty;
    }
  }
  const result = Array.from(cats.entries()).map(([key, a]) => ({
    key, name: displayName(key), group: groupOf(key), skus: a.skus.size, customers: a.cust.size,
    paid: a.paid, free: a.free, sales: a.sales, returns: a.returns, cost: a.cost, freeCost: a.freeCost,
    monthly: Array.from(a.months.values()).sort((x, y) => x.m.localeCompare(y.m)),
  }));
  // the hand-entered expenses go on the category each line was charged to (month by month)
  // (filter "Gross Profit shown": after / before the expenses)
  if (filters?.netProfit !== false) {
    const ex = await loadFinSalesExtras();
    applyExpensesToCats(result, ex.expenseByMonth, monthsOf(data));
  }
  return result;
}
export async function getFinSalesBase(userId: string, filters: any) {
  await requireSession();
  return memoSalesResult('finSalesBase', userId, [filters, (await loadFinSalesExtras()).fp], () => baseCompute(userId, filters));
}

// ── 2. One category in depth ──
async function detailsCompute(userId: string, filters: any, category: string) {
  await requireSession();
  const data = (await filtered(userId, filters)).filter((it: any) => String(it.productTag || 'Uncategorized') === category);
  const customers = new Map<string, Dim>(), areas = new Map<string, Dim>(), reps = new Map<string, Dim>(), products = new Map<string, Dim>();
  const months = new Map<string, MonthAgg>();
  for (const it of data) {
    const l = line(it);
    addDim(customers, String(it.customerMainName || it.customerName || 'Unknown'), l);
    addDim(areas, String(it.area || 'Unknown'), l);
    addDim(reps, String(it.salesRep || 'Unknown'), l);
    addDim(products, String(it.product || it.barcode || it.productId || 'Unknown'), l);
    if (l.month) {
      let mm = months.get(l.month); if (!mm) { mm = { m: l.month, sales: 0, cost: 0, paid: 0, free: 0, returns: 0, freeCost: 0 }; months.set(l.month, mm); }
      mm.sales += l.amount; mm.cost += l.cost;
      if (l.isRet) mm.returns += l.rawAmount;
      if (l.isFree) { mm.free += l.qty; mm.freeCost += l.cost; } else mm.paid += l.qty;
    }
  }
  return {
    customers: Array.from(customers.values()), areas: Array.from(areas.values()), reps: Array.from(reps.values()),
    products: Array.from(products.values()), months: Array.from(months.values()).sort((a, b) => a.m.localeCompare(b.m)),
  };
}
export async function getFinSalesDetails(userId: string, filters: any, category: string) {
  await requireSession();
  return memoSalesResult('finSalesDetails', userId, [filters, category], () => detailsCompute(userId, filters, category));
}

// ── 2b. One salesperson / one customer in depth ──
async function entityDetailsCompute(userId: string, filters: any, kind: 'salesperson' | 'customer', name: string) {
  await requireSession();
  const repOf = (it: any) => String(it.salesRep || '').trim() || 'Unassigned';
  const custOf = (it: any) => String(it.customerMainName || it.customerName || 'Unknown');
  const data = (await filtered(userId, filters)).filter((it: any) => (kind === 'salesperson' ? repOf(it) : custOf(it)) === name);
  const categories = new Map<string, Dim>(), products = new Map<string, Dim>(), customers = new Map<string, Dim>(), areas = new Map<string, Dim>(), reps = new Map<string, Dim>();
  const months = new Map<string, MonthAgg>();
  for (const it of data) {
    const l = line(it);
    addDim(categories, displayName(l.category), l);
    addDim(products, String(it.product || it.barcode || it.productId || 'Unknown'), l);
    addDim(customers, custOf(it), l);
    addDim(areas, String(it.area || 'Unknown'), l);
    addDim(reps, repOf(it), l);
    if (l.month) {
      let mm = months.get(l.month); if (!mm) { mm = { m: l.month, sales: 0, cost: 0, paid: 0, free: 0, returns: 0, freeCost: 0 }; months.set(l.month, mm); }
      mm.sales += l.amount; mm.cost += l.cost;
      if (l.isRet) mm.returns += l.rawAmount;
      if (l.isFree) { mm.free += l.qty; mm.freeCost += l.cost; } else mm.paid += l.qty;
    }
  }
  return {
    categories: Array.from(categories.values()), products: Array.from(products.values()), customers: Array.from(customers.values()),
    areas: Array.from(areas.values()), reps: Array.from(reps.values()), months: Array.from(months.values()).sort((a, b) => a.m.localeCompare(b.m)),
  };
}
export async function getFinSalesEntityDetails(userId: string, filters: any, kind: 'salesperson' | 'customer', name: string) {
  await requireSession();
  return memoSalesResult('finSalesEntity', userId, [filters, kind, name], () => entityDetailsCompute(userId, filters, kind, name));
}

// ── 3. All products across categories ──
async function productsCompute(userId: string, filters: any) {
  await requireSession();
  const data = await filtered(userId, filters);
  const prods = new Map<string, Dim & { category: string; categoryName: string; group: string; customers: Set<string> }>();
  for (const it of data) {
    const l = line(it);
    const name = String(it.product || it.barcode || it.productId || 'Unknown');
    const k = l.category + '||' + name;
    let p = prods.get(k);
    if (!p) { p = { ...mkDim(name), category: l.category, categoryName: displayName(l.category), group: groupOf(l.category), customers: new Set() }; prods.set(k, p); }
    p.sales += l.amount; p.cost += l.cost;
    if (l.isRet) p.returns += l.rawAmount;
    if (l.isFree) { p.freeUnits += l.qty; p.freeCost += l.cost; } else p.paidUnits += l.qty;
    const c = it.customerMainName || it.customerName; if (c) p.customers.add(String(c));
  }
  const list = Array.from(prods.values()).map(p => ({ ...p, customers: p.customers.size, opex: 0 }));
  // expenses of the period: each category's expenses are split over its products by their sales
  const ex = filters?.netProfit !== false ? await loadFinSalesExtras() : null;
  if (ex) {
    const perCat = new Map<string, number>();
    for (const m of monthsOf(data)) for (const [cat, e] of ex.expenseByMonth.get(m) || []) perCat.set(cat, (perCat.get(cat) || 0) + e);
    for (const [cat, total] of perCat) {
      const targets = list.filter((p) => (cat ? p.categoryName === cat : p.group === 'Water'));
      const weight = targets.reduce((a, p) => a + Math.max(p.sales, 0), 0);
      if (total > 0 && weight > 0) targets.forEach((p) => { const part = (total * Math.max(p.sales, 0)) / weight; p.opex += part; p.cost += part; });
    }
  }
  return list;
}
export async function getFinSalesProducts(userId: string, filters: any) {
  await requireSession();
  return memoSalesResult('finSalesProducts', userId, [filters, (await loadFinSalesExtras()).fp], () => productsCompute(userId, filters));
}

// ── 4. Customers (with their category mix) ──
async function customersCompute(userId: string, filters: any) {
  await requireSession();
  const data = await filtered(userId, filters);
  const custs = new Map<string, Dim & { cats: Map<string, Dim>; area: string }>();
  for (const it of data) {
    const l = line(it);
    const name = String(it.customerMainName || it.customerName || 'Unknown');
    let c = custs.get(name);
    if (!c) { c = { ...mkDim(name), cats: new Map(), area: String(it.area || '') }; custs.set(name, c); }
    c.sales += l.amount; c.cost += l.cost;
    if (l.isRet) c.returns += l.rawAmount;
    if (l.isFree) { c.freeUnits += l.qty; c.freeCost += l.cost; } else c.paidUnits += l.qty;
    addDim(c.cats, displayName(l.category), l);
  }
  // customers' discounts and rents (from the month each one starts) reduce the customer's profit
  const ex = await loadFinSalesExtras();
  const { byMain } = computeDeductions(data, filters?.netProfit !== false ? ex.discounts : []);
  return Array.from(custs.values()).map(c => {
    const deduction = byMain.get(c.name) || 0;
    return { ...c, cost: c.cost + deduction, deduction, cats: Array.from(c.cats.values()) };
  });
}

// ── 4b. Salespersons (with their category mix) ──
async function salespersonsCompute(userId: string, filters: any) {
  await requireSession();
  const data = await filtered(userId, filters);
  const reps = new Map<string, Dim & { cats: Map<string, Dim>; customers: Set<string> }>();
  for (const it of data) {
    const l = line(it);
    const name = String(it.salesRep || '').trim() || 'Unassigned';
    let r = reps.get(name);
    if (!r) { r = { ...mkDim(name), cats: new Map(), customers: new Set() }; reps.set(name, r); }
    r.sales += l.amount; r.cost += l.cost;
    if (l.isRet) r.returns += l.rawAmount;
    if (l.isFree) { r.freeUnits += l.qty; r.freeCost += l.cost; } else r.paidUnits += l.qty;
    addDim(r.cats, displayName(l.category), l);
    const c = it.customerMainName || it.customerName; if (c) r.customers.add(String(c));
  }
  const ex = await loadFinSalesExtras();
  const { byRep } = computeDeductions(data, filters?.netProfit !== false ? ex.discounts : []);
  return Array.from(reps.values()).map(r => {
    const deduction = byRep.get(r.name) || 0;
    return { ...r, cost: r.cost + deduction, deduction, cats: Array.from(r.cats.values()), customers: r.customers.size };
  });
}
export async function getFinSalesSalespersons(userId: string, filters: any) {
  await requireSession();
  return memoSalesResult('finSalesSalespersons', userId, [filters, (await loadFinSalesExtras()).fp], () => salespersonsCompute(userId, filters));
}
export async function getFinSalesCustomers(userId: string, filters: any) {
  await requireSession();
  return memoSalesResult('finSalesCustomers', userId, [filters, (await loadFinSalesExtras()).fp], () => customersCompute(userId, filters));
}
