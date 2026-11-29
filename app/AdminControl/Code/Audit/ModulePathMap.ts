const MODULE_ROUTES: { prefix: string; name: string }[] = [
  // AdminControl is intentionally excluded — no activity tracking for the admin panel.
  { prefix: '/Vouchers', name: 'Vouchers' },
  { prefix: '/PettyCash', name: 'Petty Cash' },
  { prefix: '/DebitNotes', name: 'Debit Notes' },
  { prefix: '/CreditNotes', name: 'Credit Notes' },
  { prefix: '/AnalyticAllocation', name: 'Analytic Allocation' },
  { prefix: '/AnalyticReports', name: 'Analytic Reports' },
  { prefix: '/Forms', name: 'Forms' },
  { prefix: '/DocumentsTracking', name: 'Documents Tracking' },
  { prefix: '/CustomersAnalysis', name: 'Customers Analysis' },
  { prefix: '/SuppliersAnalysis', name: 'Suppliers Analysis' },
  { prefix: '/CollectionsAnalysis', name: 'Collections Analysis' },
  { prefix: '/ExpectedCash', name: 'Expected Cash' },
  { prefix: '/SalespersonAnalysis', name: 'Salesperson Analysis' },
  { prefix: '/CustomersDocuments', name: 'Customers Documents' },
  { prefix: '/FinancialModel', name: 'Financial Model' },
  { prefix: '/PurchasePlanning', name: 'Purchase Planning' },

  { prefix: '/InventoryItemCode', name: 'Inventory Item Code' },
  { prefix: '/InventoryCounting', name: 'Inventory Counting' },
  { prefix: '/InventoryScrap', name: 'Inventory Scrap' },
  { prefix: '/InventoryTransfer', name: 'Inventory Transfer' },
  { prefix: '/PurchasePriceTracking', name: 'Purchase Price Tracking' },
  { prefix: '/ValueChain', name: 'Value Chain' },
  { prefix: '/Sales', name: 'Sales Analysis' },
  { prefix: '/InvoicesTracking', name: 'Invoices Tracking' },
  { prefix: '/DataBase', name: 'Database' },
  { prefix: '/DataUpdate', name: 'Data Update' },
  { prefix: '/MailCenter', name: 'Mail Center' },
  { prefix: '/CustomersDiscounts', name: 'Customers Discounts' },
  { prefix: '/ScheduledReports', name: 'Scheduled Reports' },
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
