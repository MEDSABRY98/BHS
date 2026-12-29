// Every form in the Forms module. Add a new form here (and a folder next to the others),
// then add the same id (and '<id>-archive' for its archive) to the 'forms' sub-tabs in Admin Control.
// Saved forms go to one table for all forms: web_FORMS_ARCHIVE (number: PREFIX-YEAR-0001).

export const FORMS_SYSTEM_ID = 'forms';

export interface FormDefinition {
  id: string;           // permission id (Admin Control → Forms)
  title: string;
  description: string;
  path: string;         // route
  prefix: string;       // letters of the saved number, e.g. VE → VE-2026-0001
  /** the form lives in another module (a tab there): its permissions are that module's sub-tabs, and it is not listed on the Forms home */
  moduleId?: string;
}

export const FORMS: FormDefinition[] = [
  {
    id: 'letterhead',
    title: 'Head Letter',
    description: 'Write a letter and print it on the company letterhead paper.',
    path: '/Forms/HeadLetter',
    prefix: 'CL',
  },
  {
    id: 'file-labels',
    title: 'File Labels',
    description: 'Print file spine labels at their real size, the name fitted to each label.',
    path: '/Forms/FileLabels',
    prefix: 'FL',
  },
  {
    id: 'intercompany',
    title: 'Intercompany Reconciliation',
    description: 'Al Ain ↔ Dubai: download the Excel template, upload it and download the analysis PDF.',
    path: '/Forms/Intercompany',
    prefix: 'IC',
  },
  {
    id: 'supplier-payment',
    title: 'Supplier Payment',
    description: 'Payment to a supplier by cheque or bank transfer: fill the form and download the PDF.',
    path: '/SuppliersAnalysis?tab=supplier-payment',
    moduleId: 'suppliers-analysis',
    prefix: 'SP',
  },
  {
    id: 'supplier-clearance',
    title: 'Supplier Clearance',
    description: 'Checkpoints before a supplier is cleared (returns, product quality, deliveries): signed by the Warehouse and Supply Chain managers.',
    path: '/SuppliersAnalysis?tab=supplier-clearance',
    moduleId: 'suppliers-analysis',
    prefix: 'SC',
  },
  {
    id: 'vehicle-expenses',
    title: 'Vehicle Expenses',
    description: 'Fuel and maintenance per vehicle: download the Excel template, upload it and download the analysis PDF.',
    path: '/Forms/VehicleExpenses',
    prefix: 'VE',
  },
  {
    id: 'incentives-rewards',
    title: 'Incentives & Rewards',
    description: 'Incentive or reward for several employees: fill the table, download the PDF and save it.',
    path: '/Forms/IncentivesRewards',
    prefix: 'IR',
  },
  {
    id: 'account-opening',
    title: 'New Customer / Supplier',
    description: 'Open a new customer or supplier account: name, credit limit and payment term.',
    path: '/Forms/AccountOpening',
    prefix: 'AO',
  },
  {
    id: 'monthly-accrual',
    title: 'Monthly Accrual',
    description: 'Accrued expenses of a month: category, expense and amount per line, download the PDF and save it.',
    path: '/Forms/MonthlyAccrual',
    prefix: 'MA',
  },
  {
    id: 'expense-claim',
    title: 'Expense Claim',
    description: 'Expenses paid by a sales rep or driver: invoice date, amount, beneficiary and account; the PDF is grouped by account.',
    path: '/Forms/ExpenseClaim',
    prefix: 'EC',
  },
  {
    id: 'supplier-reconcile',
    title: 'Supplier Reconciliation',
    description: "Upload the supplier's statement; ours comes from the Suppliers DB (open items): matched items, differences and what is missing on each side, as Excel or PDF.",
    path: '/SuppliersAnalysis?tab=supplier-reconcile',
    moduleId: 'suppliers-analysis',
    prefix: 'SR',
  },
  {
    id: 'grv-without-receiving',
    title: 'GRV Without Receiving',
    description: 'GRVs of a customer that were not received: customer, salesperson, and per line the date, branch no., reference and value.',
    path: '/Forms/GrvWithoutReceiving',
    prefix: 'GRV',
  },
  {
    id: 'inventory-adjustment',
    title: 'Inventory Adjustment',
    description: 'Stock corrections: per product the barcode, name, system quantity, actual quantity and the reason (required).',
    path: '/Forms/InventoryAdjustment',
    prefix: 'IA',
  },
  {
    id: 'payment-request',
    title: 'Payment Request',
    description: 'Payment requisition on the company paper form: employee, amount, request type, payment method and purpose; PDF with approvals and disbursement boxes.',
    path: '/Forms/PaymentRequest',
    prefix: 'PR',
  },
  {
    id: 'expense-declaration',
    title: 'Expense Declaration',
    description: 'Employee declaration for an expense with no invoice: expense details, supporting evidence and the signed declaration.',
    path: '/Forms/ExpenseDeclaration',
    prefix: 'ED',
  },
  {
    id: 'custody-settlement',
    title: 'Custody Settlement',
    description: 'Settle a custody: the period, the total amount spent and the employee acknowledgment, with approval boxes.',
    path: '/Forms/CustodySettlement',
    prefix: 'CS',
  },
];

export const formById = (id: string) => FORMS.find((f) => f.id === id);
/** Admin Control sub-tab that opens the archive of a form */
export const archiveTabId = (formId: string) => `${formId}-archive`;

/** the Admin Control system that governs a form: its own module, or 'forms' */
export const formSystemId = (formId: string) => formById(formId)?.moduleId || FORMS_SYSTEM_ID;
