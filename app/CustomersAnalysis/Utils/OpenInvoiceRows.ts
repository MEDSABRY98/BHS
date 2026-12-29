import { InvoiceRow } from '@/types';
import { computeDaysOverdue } from '@/app/CustomersAnalysis/DebitInsightsTab/Utils/PortfolioAging';
import { openAmountOf, residualOf } from '@/app/CustomersAnalysis/Utils/OpenItems';

export interface OpenInvoiceRow {
  rowKey: string;
  customerName: string;
  date: string;
  dueDate?: string;
  number: string;
  debit: number;
  credit: number;
  openAmount: number;
  matching: string;
  daysOverdue: number;
}

function normalizeCustomer(name: string): string {
  return name.toLowerCase().trim();
}

export function buildOpenInvoiceRows(
  data: InvoiceRow[],
  customerNames: string[],
  options?: { includeAll?: boolean; agingMode?: 'days' | 'months'; },
): OpenInvoiceRow[] {
  const list: OpenInvoiceRow[] = [];
  if (customerNames.length === 0) return list;

  const includeAll = options?.includeAll ?? false;

  customerNames.forEach((custName) => {
    const invoices = data.filter(
      (inv) => normalizeCustomer(inv.customerName || '') === normalizeCustomer(custName),
    );

    const invoicesWithNet = invoices.map((invoice, index) => {
            const parsedDate = invoice.date ? new Date(invoice.date) : null;
      return {
        ...invoice,
        netDebt: invoice.debit - invoice.credit,
        residual: residualOf(invoice),
        originalIndex: index,
        parsedDate,
      };
    });

    const targetInvoices = includeAll
      ? invoicesWithNet
      : invoicesWithNet.filter((inv) => openAmountOf(inv) !== 0);

    targetInvoices.forEach((inv, index) => {
      const openAmount = inv.matching ? openAmountOf(inv) : inv.netDebt;

      if (!includeAll && Math.abs(openAmount) <= 0.01) return;

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const daysOverdue = Math.abs(openAmount) > 0.01
        ? Math.max(0, computeDaysOverdue(inv.dueDate, inv.date, today, inv.paymentTerm, options?.agingMode ?? 'months'))
        : 0;

      list.push({
        rowKey: `${custName}::${inv.number || ''}::${inv.date || ''}::${index}`,
        customerName: custName,
        date: inv.date || '',
        dueDate: inv.dueDate || '',
        number: inv.number || '',
        debit: inv.debit,
        credit: inv.debit - openAmount,
        openAmount: Math.round(openAmount * 100) / 100,
        matching: inv.matching || '',
        daysOverdue,
      });
    });
  });

  return list.sort((a, b) => {
    const dateA = a.date ? new Date(a.date).getTime() : 0;
    const dateB = b.date ? new Date(b.date).getTime() : 0;
    return dateA - dateB;
  });
}

export function getUniqueCustomerNames(data: InvoiceRow[]): string[] {
  const names = new Set<string>();
  data.forEach((item) => {
    if (item.customerName?.trim()) names.add(item.customerName.trim());
  });
  return Array.from(names).sort();
}
