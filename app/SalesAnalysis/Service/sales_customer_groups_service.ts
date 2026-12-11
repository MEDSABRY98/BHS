'use server';
import { requireSession } from '@/app/Admin/Utils/session';
import { getFilteredSalesData, memoSalesResult } from '@/app/SalesAnalysis/Cache/SalesMappingCache';
import { applySalesCommonFilters } from '@/app/SalesAnalysis/Utils/SalesDataFilters';
import { isSalesInvoiceNo } from '@/app/SalesAnalysis/Utils/InvoiceNumber';

export type CustomerGroupBy = 'class' | 'tag';
export interface CustomerGroupCustomer { name: string; amount: number; qty: number }
export interface CustomerGroupRow {
  name: string; customers: number; totalAmount: number; totalQty: number; transactions: number;
  customerList: CustomerGroupCustomer[];
}

const NONE = 'Unclassified';

async function compute(userId: string, filters: any, by: CustomerGroupBy): Promise<CustomerGroupRow[]> {
  await requireSession();
  const data = applySalesCommonFilters(await getFilteredSalesData(userId), filters);
  type G = { name: string; amount: number; qty: number; invoices: Set<string>; customers: Map<string, CustomerGroupCustomer> };
  const groups = new Map<string, G>();
  for (const it of data) {
    const raw = String((by === 'class' ? it.customerClass : it.customerTag) ?? '').trim();
    const name = raw || NONE;
    let g = groups.get(name);
    if (!g) { g = { name, amount: 0, qty: 0, invoices: new Set(), customers: new Map() }; groups.set(name, g); }
    const amount = Number(it.amount) || 0;
    const qty = Number(it.qty) || 0;
    g.amount += amount; g.qty += qty;
    if (it.invoiceNumber && isSalesInvoiceNo(it.invoiceNumber)) g.invoices.add(String(it.invoiceNumber));
    const cName = String(it.customerMainName || it.customerName || 'Unknown');
    const c = g.customers.get(cName) || { name: cName, amount: 0, qty: 0 };
    c.amount += amount; c.qty += qty;
    g.customers.set(cName, c);
  }
  return Array.from(groups.values())
    .map((g) => ({
      name: g.name,
      customers: g.customers.size,
      totalAmount: g.amount,
      totalQty: g.qty,
      transactions: g.invoices.size,
      customerList: Array.from(g.customers.values()).sort((a, b) => b.amount - a.amount),
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount);
}

export async function getCustomerGroupsData(userId: string, filters: any, by: CustomerGroupBy) {
  await requireSession();
  return memoSalesResult('customerGroups', userId, [filters, by], () => compute(userId, filters, by));
}
