// Profit / Loss reports of one customer (or sub customer): its products with cost, sell price, diff and %.
import { exportStyledExcel as exportSalesExcel } from '@/app/Components/Export/ExcelExport';
import { generateCustomerMarginProducts } from '@/app/SalesAnalysis/StockAnalysis/Pdf/CustomerMargin';

const today = () => new Date().toISOString().split('T')[0];

export function marginOf(p: any) {
  const cost = p.cost || 0;
  const sell = p.mostPrice || 0;
  const diff = sell - cost;
  return { cost, sell, diff, pct: sell > 0 ? (diff / sell) * 100 : 0 };
}

export async function exportMarginExcel(customer: any) {
  if (!customer?.products?.length) return;
  const rows = customer.products.map((p: any, i: number) => {
    const m = marginOf(p);
    return {
      '#': i + 1,
      Barcode: p.barcode || '-',
      Product: p.product || '-',
      Cost: Number(m.cost.toFixed(2)),
      'Sell Price': Number(m.sell.toFixed(2)),
      Diff: Number(m.diff.toFixed(2)),
      'Diff %': `${m.pct.toFixed(1)}%`,
    };
  });
  await exportSalesExcel(rows, `Margin_Products_${String(customer.customer).replace(/[^a-z0-9]/gi, '_')}_${today()}`, {
    sheetName: 'Products',
    numericColumns: ['Cost', 'Sell Price', 'Diff'],
    highlightNegativeInColumns: ['Diff'],
  });
}

export async function exportMarginPdf(customer: any) {
  if (!customer?.products?.length) return;
  await generateCustomerMarginProducts(
    customer.customer,
    customer.products.map((p: any) => ({ barcode: p.barcode || '-', product: p.product || '-', cost: p.cost || 0, sellPrice: p.mostPrice || 0 })),
  );
}
