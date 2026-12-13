// Every item in the Templates module. An item is a folder inside its category folder (e.g. ./Sales/CostPrice) with a page.tsx
// that wraps its screen in <ToolShell toolId="...">. To add a tool: add its folder, add it to TOOLS below, and add the
// same id to the 'templates' sub-tabs in Admin Control (Admin/Tabs/AdminControlTab.tsx).
// Nothing here is saved: a tool reads the file the user picks in the browser and gives the result back.

export const TOOLS_SYSTEM_ID = 'templates';

export interface ToolGroup {
  id: string;
  title: string;
}

export interface ToolDefinition {
  id: string;     // permission id (Admin Control → Templates)
  title: string;
  group: string;  // ToolGroup id
  path: string;   // route
}

export const TOOL_GROUPS: ToolGroup[] = [
  { id: 'purchase', title: 'Purchase' },
  { id: 'sales', title: 'Sales' },
  { id: 'debit', title: 'Debit' },
  { id: 'suppliers', title: 'Suppliers' },
  { id: 'reconcile', title: 'Reconcile' },
  { id: 'inventory', title: 'Inventory' },
  { id: 'payroll', title: 'Payroll' },
];

export const TOOLS: ToolDefinition[] = [
  { id: 'purchase-summary', title: 'Purchase Summary', group: 'purchase', path: '/Templates/Purchase/PurchaseSummary' },
  { id: 'sales-summary', title: 'Sales Summary', group: 'sales', path: '/Templates/Sales/SalesSummary' },
  { id: 'cost-price', title: 'Cost & Price', group: 'sales', path: '/Templates/Sales/CostPrice' },
  { id: 'invoice-driver-name', title: 'Invoice Driver Name', group: 'sales', path: '/Templates/Sales/InvoiceDriverName' },
  { id: 'debit-converter', title: 'Debit Converter', group: 'debit', path: '/Templates/Debit/DebitConverter' },
  { id: 'cheques', title: 'Cheques', group: 'debit', path: '/Templates/Debit/Cheques' },
  { id: 'supplier-converter', title: 'Supplier Converter', group: 'suppliers', path: '/Templates/Suppliers/SupplierConverter' },
  { id: 'ajman-reconciliation', title: 'Ajman Reconciliation', group: 'reconcile', path: '/Templates/Reconcile/AjmanReconciliation' },
  { id: 'mair-group-discounts', title: 'Mair Group Discounts', group: 'reconcile', path: '/Templates/Reconcile/MairGroupDiscounts' },
  { id: 'product-balance', title: 'Product Balance', group: 'inventory', path: '/Templates/Inventory/ProductBalance' },
  { id: 'negative-movements', title: 'Negative Movements', group: 'inventory', path: '/Templates/Inventory/NegativeMovements' },
  { id: 'payroll-journal', title: 'Payroll Journal', group: 'payroll', path: '/Templates/Payroll/PayrollJournal' },
];

export const toolById = (id: string) => TOOLS.find((t) => t.id === id);
export const groupById = (id: string) => TOOL_GROUPS.find((g) => g.id === id);
