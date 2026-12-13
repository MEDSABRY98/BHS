const MODULE_ROUTES: { prefix: string; name: string }[] = [
  // AdminControl is intentionally excluded — no activity tracking for the admin panel.
  { prefix: '/Vouchers', name: 'Vouchers' },
  { prefix: '/PettyCash', name: 'Petty Cash' },
  { prefix: '/FinancialReports', name: 'Financial Reports' },
  { prefix: '/DebitNotes', name: 'Debit Notes' },
  { prefix: '/CreditNotes', name: 'Credit Notes' },
  { prefix: '/AnalyticAllocation', name: 'Analytic Allocation' },
  { prefix: '/Forms', name: 'Forms' },
  { prefix: '/Templates', name: 'Templates' },
  { prefix: '/DocumentsTracking', name: 'Documents Tracking' },
  { prefix: '/CustomersAnalysis', name: 'Customers Analysis' },
  { prefix: '/SuppliersAnalysis', name: 'Suppliers Analysis' },
  { prefix: '/CollectionsAnalysis', name: 'Collections Analysis' },
  { prefix: '/CashFlow', name: 'Cash Flow' },
  { prefix: '/SalespersonAnalysis', name: 'Salesperson Analysis' },
  { prefix: '/PurchasePlanning', name: 'Purchase Planning' },

  { prefix: '/InventoryItemCode', name: 'Inventory Item Code' },
  { prefix: '/InventoryCounting', name: 'Inventory Counting' },
  { prefix: '/InventoryScrap', name: 'Inventory Scrap' },
  { prefix: '/InventoryTransfer', name: 'Inventory Transfer' },
  { prefix: '/PurchasePriceTracking', name: 'Purchase Price Tracking' },
  { prefix: '/ValueChain', name: 'Value Chain' },
  { prefix: '/SalesAnalysis', name: 'Sales Analysis' },
  { prefix: '/FinancialCategories', name: 'Financial Categories' },
  { prefix: '/ROI', name: 'ROI' },
  { prefix: '/TransferRequests', name: 'Transfer Requests' },
  { prefix: '/InvoicesTracking', name: 'Invoices Tracking' },
  { prefix: '/DataBase', name: 'Database' },
  { prefix: '/DataUpdate', name: 'Data Update' },
  { prefix: '/MailCenter', name: 'Mail Center' },
  { prefix: '/CustomersDiscounts', name: 'Customers Discounts' },
  { prefix: '/Reports', name: 'Reports' },
  { prefix: '/ToDoList', name: 'To Do List' },
];

const SORTED_ROUTES = [...MODULE_ROUTES].sort((a, b) => b.prefix.length - a.prefix.length);

export function ResolveModuleName(pathname: string): string | null {
  if (!pathname || pathname === '/') return null;

  const match = SORTED_ROUTES.find((route) =>
    pathname === route.prefix || pathname.startsWith(`${route.prefix}/`),
  );

  return match?.name ?? null;
}
