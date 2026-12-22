import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['exceljs', 'jszip', 'xlsx', 'file-saver', 'nodemailer', 'jspdf', 'jspdf-autotable'],
  experimental: {
    serverActions: {
      bodySizeLimit: '50mb',
    },
  },
  // Financial Sales now lives inside Sales Analysis
  async redirects() {
    return [{ source: '/FinancialSales', destination: '/SalesAnalysis', permanent: false }];
  },
  async rewrites() {
    return [
      // API rewrites
      { source: '/api/cash-receipt', destination: '/api/CashReceipt' },
      { source: '/api/closed-customers', destination: '/api/ClosedCustomers' },
      { source: '/api/customer-email', destination: '/api/CustomerEmail' },
      { source: '/api/customer-emails-list', destination: '/api/CustomerEmailsList' },
      { source: '/api/customers-documents', destination: '/api/CustomersDocuments' },
      { source: '/api/lulu-emails', destination: '/api/LuluEmails' },
      { source: '/api/documents-tracking', destination: '/api/DocumentsTracking' },
      { source: '/api/inactive-customer', destination: '/api/InactiveCustomer' },
      { source: '/api/inactive-customer-exceptions', destination: '/api/InactiveCustomer' },
      { source: '/api/notes', destination: '/api/Notes' },
      { source: '/api/petty-cash', destination: '/api/PettyCash' },
      { source: '/api/sales', destination: '/api/Sales' },
      { source: '/api/semi-closed-customers', destination: '/api/SemiClosedCustomers' },
      { source: '/api/vouchers', destination: '/api/Vouchers' },
      
      // Page rewrites
      { source: '/cash-receipt', destination: '/CashReceipt' },
      { source: '/customers-documents', destination: '/CustomersDocuments' },
      { source: '/customers-summaries', destination: '/CustomersSummaries' },
      { source: '/debit', destination: '/Debit' },
      { source: '/documents-tracking', destination: '/DocumentsTracking' },
      { source: '/inventory', destination: '/Inventory' },
      { source: '/warehouses', destination: '/Warehouses' },
      { source: '/petty-cash', destination: '/PettyCash' },
      { source: '/sales', destination: '/Sales' },
    ];
  }
};

export default nextConfig;
