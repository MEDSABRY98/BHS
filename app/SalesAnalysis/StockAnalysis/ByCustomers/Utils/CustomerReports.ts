// Report generation for the Stock Analysis → By Customers tab (PDF / Excel, one customer or a zip of many).
import { useState } from 'react';
import JSZip from 'jszip';
import { saveTrackedAs } from '@/app/Admin/Audit/TrackedDownload';
import { exportStyledExcel as exportSalesExcel } from '@/app/Components/Export/ExcelExport';
import { generateSalesPricelistPDF } from '@/app/SalesAnalysis/StockAnalysis/Pdf/PriceList';
import { generateSalesStockFormPDF } from '@/app/SalesAnalysis/StockAnalysis/Pdf/StockForm';
import { generateSalesAnalysisComparisonPDF } from '@/app/SalesAnalysis/StockAnalysis/Pdf/AnalysisComparison';

export function useCustomerReports(showCosts: boolean) {
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState({ current: 0, total: 0 });

  const handleDownload = async (customer: any, mode: 'order' | 'pricelist' | 'analysis', strategy: 'most' | 'max' = 'most', selectedCols?: any) => {
    if (!customer) return;
    try {
      setIsGenerating(true);
      const productsToPrint = customer.products.map((p: any) => {
        const maxPrice = (p.pricesDistribution && Array.isArray(p.pricesDistribution) && p.pricesDistribution.length > 0)
          ? Math.max(...p.pricesDistribution)
          : p.mostPrice;

        return {
          barcode: p.barcode,
          product: p.product,
          price: mode === 'pricelist' || mode === 'analysis'
            ? (strategy === 'max' ? maxPrice : p.mostPrice)
            : undefined,
          avgPrice: mode === 'analysis' ? maxPrice : undefined,
          costPrice: mode === 'analysis' ? p.cost : undefined
        };
      });
      if (mode === 'pricelist') {
        await generateSalesPricelistPDF(customer.customer, productsToPrint as any, false, strategy);
      } else if (mode === 'analysis') {
        await generateSalesAnalysisComparisonPDF(customer.customer, productsToPrint as any, false, selectedCols);
      } else {
        await generateSalesStockFormPDF(customer.customer, productsToPrint as any, false);
      }
    } catch (error) { console.error(error); } finally { setIsGenerating(false); }
  };

  const handleExportStandardExcel = async (customer: any) => {
    if (!customer) return;
    const customerName = customer.customer;

    try {
      setIsGenerating(true);

      const exportData = customer.products.map((p: any, index: number) => ({
        '#': index + 1,
        Barcode: p.barcode || '-',
        Product: p.product || '-',
        Quantity: '',
      }));

      await exportSalesExcel(exportData, `Standard_Order_Form_${customerName}_${new Date().toISOString().split('T')[0]}.xlsx`, {
        sheetName: 'Order Form',
      });
    } catch (error) {
      console.error(error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExportAnalysisExcel = async (customer: any, selectedCols: any) => {
    if (!customer) return;
    const customerName = customer.customer;

    try {
      setIsGenerating(true);

      const exportData = customer.products.map((p: any, index: number) => {
        const frequent = p.mostPrice;
        const maxPrice = (p.pricesDistribution && Array.isArray(p.pricesDistribution) && p.pricesDistribution.length > 0)
          ? Math.max(...p.pricesDistribution)
          : p.mostPrice;
        const cost = p.cost;
        const diff = frequent - cost;
        const margin = frequent > 0 ? (diff / frequent) * 100 : 0;

        const row: any = { '#': index + 1 };
        if (selectedCols.barcode) row['Barcode'] = p.barcode;
        if (selectedCols.product) row['Product'] = p.product;
        if (selectedCols.mostPrice) row['Most Price'] = frequent;
        if (selectedCols.maxPrice) row['Max Price'] = maxPrice;

        if (showCosts) {
          if (selectedCols.cost) row['Cost'] = cost;
          if (selectedCols.diff) row['Diff'] = diff;
          if (selectedCols.margin) row['%'] = `${margin.toFixed(1)}%`;
        }

        return row;
      });

      const numericColumns = [];
      if (selectedCols.mostPrice) numericColumns.push('Most Price');
      if (selectedCols.maxPrice) numericColumns.push('Max Price');
      if (showCosts) {
        if (selectedCols.cost) numericColumns.push('Cost');
        if (selectedCols.diff) numericColumns.push('Diff');
      }

      await exportSalesExcel(exportData, `Sales_Analysis_${customerName}_${new Date().toISOString().split('T')[0]}.xlsx`, {
        sheetName: 'Analysis',
        numericColumns,
      });
    } catch (error) {
      console.error(error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadAllPDFs = async (list: any[], mode: 'order' | 'pricelist' | 'analysis', strategy: 'most' | 'max' = 'most', selectedCols?: any) => {
    if (list.length === 0) return;
    try {
      setIsGenerating(true);
      setGenerationProgress({ current: 0, total: list.length });
      const zip = new JSZip();
      for (let i = 0; i < list.length; i++) {
        const customer = list[i];
        setGenerationProgress({ current: i + 1, total: list.length });
        const productsToPrint = customer.products.map((p: any) => {
          const maxPrice = (p.pricesDistribution && Array.isArray(p.pricesDistribution) && p.pricesDistribution.length > 0)
            ? Math.max(...p.pricesDistribution)
            : p.mostPrice;

          return {
            barcode: p.barcode,
            product: p.product,
            price: mode === 'pricelist' || mode === 'analysis'
              ? (strategy === 'max' ? maxPrice : p.mostPrice)
              : undefined,
            avgPrice: mode === 'analysis' ? maxPrice : undefined,
            costPrice: mode === 'analysis' ? p.cost : undefined
          };
        });
        let blob: Blob;
        if (mode === 'pricelist') {
          blob = await generateSalesPricelistPDF(customer.customer, productsToPrint as any, true, strategy) as unknown as Blob;
        } else if (mode === 'analysis') {
          blob = await generateSalesAnalysisComparisonPDF(customer.customer, productsToPrint as any, true, selectedCols) as unknown as Blob;
        } else {
          blob = await generateSalesStockFormPDF(customer.customer, productsToPrint as any, true) as unknown as Blob;
        }
        const safeName = customer.customer.replace(/[^a-zA-Z0-9\u0600-\u06FF \-_]/g, '').trim() || 'customer';
        zip.file(`${safeName}.pdf`, blob);
        if (i % 5 === 0) await new Promise(r => setTimeout(r, 50));
      }
      const zipName = mode === 'pricelist' ? `Price_Lists_${new Date().toISOString().split('T')[0]}.zip` : mode === 'analysis' ? `Analysis_Reports_${new Date().toISOString().split('T')[0]}.zip` : `Stock_Reports_${new Date().toISOString().split('T')[0]}.zip`;
      const content = await zip.generateAsync({ type: 'blob' });
      saveTrackedAs(content, zipName);
    } catch (error) { console.error(error); } finally { setIsGenerating(false); setGenerationProgress({ current: 0, total: 0 }); }
  };

  return { isGenerating, generationProgress, handleDownload, handleExportStandardExcel, handleExportAnalysisExcel, handleDownloadAllPDFs };
}
