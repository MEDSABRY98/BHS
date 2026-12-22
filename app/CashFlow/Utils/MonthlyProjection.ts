// Cash Flow — month-by-month totals used by the Summary tab.
// Same rules as the Expected Collections / Expected Payments tabs (due month = invoice month + payment term,
// credits used oldest-first), but only the monthly totals are kept.
import { parseDate } from '@/app/CustomersAnalysis/DebitInsightsTab/Utils/DateUtils';

export type MonthTotals = Record<string, number>; // 'YYYY-MM' → amount

export interface CollectionFilters {
  tags: string[];
  classes: string[];
  cities: string[];
  from: string;
  to: string;
}

/** One open amount of an invoice and the month it is expected to be collected in. */
export interface OpenCollection {
  customerId: string;
  customerName: string;
  invoiceMonth: string; // 'YYYY-MM'
  dueMonth: string; // 'YYYY-MM'
  amount: number;
}

export function collectionsByMonth(data: any[], f: CollectionFilters, onOpen?: (o: OpenCollection) => void): MonthTotals {
  const out: MonthTotals = {};
  if (!data || data.length === 0) return out;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const rows = data.filter((row) => {
    if (f.tags.length > 0) {
      if (!row.customerTag) return false;
      const rowTags = String(row.customerTag).split(',').map((t) => t.trim()).filter(Boolean);
      if (!rowTags.some((tag) => f.tags.includes(tag))) return false;
    }
    if (f.classes.length > 0) {
      if (!row.customerClass || !f.classes.includes(String(row.customerClass).trim())) return false;
    }
    if (f.cities.length > 0) {
      if (!row.city || !f.cities.includes(String(row.city).trim())) return false;
    }
    return true;
  });

  const byCustomer = new Map<string, any[]>();
  rows.forEach((row) => {
    if (!row.customerName) return;
    const list = byCustomer.get(row.customerName) || [];
    list.push(row);
    byCustomer.set(row.customerName, list);
  });

  byCustomer.forEach((invoices) => {
    const matchingTotals = new Map<string, number>();
    const maxDebits = new Map<string, number>();
    const mainIdx = new Map<string, number>();

    invoices.forEach((inv, idx) => {
      if (!inv.matching) return;
      const net = inv.debit - inv.credit;
      matchingTotals.set(inv.matching, (matchingTotals.get(inv.matching) || 0) + net);
      const currentMax = maxDebits.get(inv.matching) ?? -1;
      if (inv.debit > currentMax) {
        maxDebits.set(inv.matching, inv.debit);
        mainIdx.set(inv.matching, idx);
      } else if (!mainIdx.has(inv.matching)) {
        maxDebits.set(inv.matching, inv.debit);
        mainIdx.set(inv.matching, idx);
      }
    });

    const open: { amount: number; dueDate: Date; invoiceDate: string | null; customerId: string; customerName: string; include: boolean }[] = [];
    let unappliedCredit = 0;

    invoices.forEach((inv, idx) => {
      let amount = 0;
      let process = false;
      if (!inv.matching) {
        const net = inv.debit - inv.credit;
        if (Math.abs(net) > 0.01) {
          amount = net;
          process = true;
        }
      } else if (mainIdx.get(inv.matching) === idx) {
        const residual = matchingTotals.get(inv.matching) || 0;
        if (Math.abs(residual) > 0.01) {
          amount = residual;
          process = true;
        }
      }
      if (process && amount < 0) {
        unappliedCredit += -amount;
        return;
      }
      if (process && amount > 0) {
        const pt = Number(inv.paymentTerm) || 0;
        const invoiceDate = inv.date ? parseDate(inv.date) : null;
        const dueField = inv.dueDate ? parseDate(inv.dueDate) : null;
        let dueDate: Date;
        if (invoiceDate && pt > 0) {
          dueDate = new Date(invoiceDate.getFullYear(), invoiceDate.getMonth() + Math.round(pt / 30) + 1, 1);
        } else if (dueField) {
          dueDate = new Date(dueField);
        } else if (invoiceDate) {
          dueDate = new Date(invoiceDate);
        } else {
          dueDate = new Date();
        }
        dueDate.setHours(0, 0, 0, 0);
        if (dueDate.getTime() < today.getTime()) dueDate = new Date(today.getFullYear(), today.getMonth(), 1);

        let include = true;
        if (inv.date) {
          const d = parseDate(inv.date);
          if (d) {
            if (f.from && d < new Date(f.from)) include = false;
            if (f.to) {
              const t = new Date(f.to);
              t.setHours(23, 59, 59, 999);
              if (d > t) include = false;
            }
          }
        }
        open.push({ amount, dueDate, invoiceDate: inv.date || null, customerId: String(inv.customerId || '').trim(), customerName: String(inv.customerName || ''), include });
      }
    });

    if (unappliedCredit > 0.01) {
      open.sort((a, b) => {
        const da = a.invoiceDate ? parseDate(a.invoiceDate)?.getTime() ?? 0 : 0;
        const db = b.invoiceDate ? parseDate(b.invoiceDate)?.getTime() ?? 0 : 0;
        return da - db;
      });
      for (const inv of open) {
        if (unappliedCredit <= 0.01) break;
        const used = Math.min(inv.amount, unappliedCredit);
        inv.amount -= used;
        unappliedCredit -= used;
      }
    }

    open.forEach((inv) => {
      if (!inv.include || inv.amount <= 0.001) return;
      const key = `${inv.dueDate.getFullYear()}-${String(inv.dueDate.getMonth() + 1).padStart(2, '0')}`;
      out[key] = (out[key] || 0) + inv.amount;
      const d = onOpen && inv.invoiceDate ? parseDate(inv.invoiceDate) : null;
      if (d) onOpen!({ customerId: inv.customerId, customerName: inv.customerName, invoiceMonth: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, dueMonth: key, amount: inv.amount });
    });
  });

  return out;
}

export function paymentsByMonth(suppliers: any[], transactions: any[], from: string, to: string): MonthTotals {
  const out: MonthTotals = {};
  const bySupplier: Record<string, any[]> = {};
  (transactions || []).forEach((t) => {
    if (!t['SUPPLIER ID']) return;
    (bySupplier[t['SUPPLIER ID']] ||= []).push(t);
  });

  Object.keys(bySupplier).forEach((suppId) => {
    const supp: any = (suppliers || []).find((s) => s['SUPPLIER ID'] === suppId);
    const paymentTerm = Number(supp?.['PAYMENT TERM']) || 0;
    let unapplied = 0;
    const invoices: { amount: number; dueDate: Date; include: boolean }[] = [];

    bySupplier[suppId].forEach((t) => {
      const residual = Number(t['RESIDUAL AMOUNT']) || 0;
      if (residual === 0) return;
      if (residual > 0) {
        unapplied += residual;
        return;
      }
      let dueDate = new Date();
      const day = t.DATE ? String(t.DATE).split('T')[0] : '';
      const include = !day || ((!from || day >= from) && (!to || day <= to));
      if (t.DATE) {
        const [y, m, d] = String(t.DATE).split('T')[0].split('-');
        const inv = new Date(Number(y), Number(m) - 1, Number(d));
        if (!isNaN(inv.getTime())) {
          const add = paymentTerm > 0 ? Math.round(paymentTerm / 30) + 1 : 0;
          dueDate = new Date(inv.getFullYear(), inv.getMonth() + add, 1);
          dueDate.setHours(0, 0, 0, 0);
        }
      }
      invoices.push({ amount: -residual, dueDate, include });
    });

    invoices.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
    for (const inv of invoices) {
      if (unapplied > 0) {
        if (unapplied >= inv.amount) {
          unapplied -= inv.amount;
          inv.amount = 0;
        } else {
          inv.amount -= unapplied;
          unapplied = 0;
        }
      }
    }
    invoices.forEach((inv) => {
      if (!inv.include || inv.amount <= 0) return;
      const key = `${inv.dueDate.getFullYear()}-${String(inv.dueDate.getMonth() + 1).padStart(2, '0')}`;
      out[key] = (out[key] || 0) + inv.amount;
    });
  });

  return out;
}
