// Renames the code files to capitalised names, updates every import that points at them, then checks all imports.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = __dirname;
const RENAMES = [
  ['app/Admin/Audit/useModuleTabAudit.ts', 'UseModuleTabAudit.ts'],
  ['app/Admin/Utils/session.ts', 'Session.ts'],
  ['app/api/Supabase/debitSource.ts', 'DebitSource.ts'],
  ['app/api/Supabase/secureDb.ts', 'SecureDb.ts'],
  ['app/api/Supabase/secureDbGateway.ts', 'SecureDbGateway.ts'],
  ['app/api/Supabase/supabase.ts', 'Supabase.ts'],
  ['app/api/Supabase/supabaseAdmin.ts', 'SupabaseAdmin.ts'],
  ['app/api/Supabase/supabaseShared.ts', 'SupabaseShared.ts'],
  ['app/CollectionsAnalysis/SalespersonsTab/useRepCollections.ts', 'UseRepCollections.ts'],
  ['app/Components/Auth/sessionClient.ts', 'SessionClient.ts'],
  ['app/Components/Auth/useModuleRights.ts', 'UseModuleRights.ts'],
  ['app/Components/Pdf/amountInWords.ts', 'AmountInWords.ts'],
  ['app/Components/Pdf/bidi.ts', 'Bidi.ts'],
  ['app/Components/Pdf/shared.ts', 'Shared.ts'],
  ['app/CustomersAnalysis/Hooks/useDebouncedValue.ts', 'UseDebouncedValue.ts'],
  ['app/CustomersAnalysis/Hooks/useGlobalDebitFilter.ts', 'UseGlobalDebitFilter.ts'],
  ['app/CustomersAnalysis/Service/debit_scope.ts', 'DebitScope.ts'],
  ['app/CustomersAnalysis/Service/debit_service.ts', 'DebitService.ts'],
  ['app/CustomersAnalysis/Service/notes_service.ts', 'NotesService.ts'],
  ['app/CustomersAnalysis/Service/payment_months_service.ts', 'PaymentMonthsService.ts'],
  ['app/CustomersAnalysis/Service/payment_months_store.ts', 'PaymentMonthsStore.ts'],
  ['app/CustomersAnalysis/Utils/sidebarTabs.ts', 'SidebarTabs.ts'],
  ['app/CustomersDiscounts/Service/discounts_service.ts', 'DiscountsService.ts'],
  ['app/CustomersDiscounts/Utils/settlementUtils.ts', 'SettlementUtils.ts'],
  ['app/DataBase/Service/database_service.ts', 'DatabaseService.ts'],
  ['app/DataBase/Utils/useDatabaseRights.ts', 'UseDatabaseRights.ts'],
  ['app/DocumentsTracking/Components/types.ts', 'Types.ts'],
  ['app/DocumentsTracking/Service/documents_tracking_service.ts', 'DocumentsTrackingService.ts'],
  ['app/Emails/Service/email_service.ts', 'EmailService.ts'],
  ['app/InvoicesTracking/Hooks/usePermissions.ts', 'UsePermissions.ts'],
  ['app/InvoicesTracking/Service/invoice_cancel_service.ts', 'InvoiceCancelService.ts'],
  ['app/InvoicesTracking/Service/invoices_tracking_users_service.ts', 'InvoicesTrackingUsersService.ts'],
  ['app/InvoicesTracking/Service/sales_pull_service.ts', 'SalesPullService.ts'],
  ['app/SalesAnalysis/Financial/finTabs.ts', 'FinTabs.ts'],
  ['app/SalesAnalysis/Hooks/useSalesTabFetch.ts', 'UseSalesTabFetch.ts'],
  ['app/SalesAnalysis/Service/sales_core_service.ts', 'SalesCoreService.ts'],
  ['app/SalesAnalysis/Service/sales_customer_groups_service.ts', 'SalesCustomerGroupsService.ts'],
  ['app/SalesAnalysis/Service/sales_customers_service.ts', 'SalesCustomersService.ts'],
  ['app/SalesAnalysis/Service/sales_products_service.ts', 'SalesProductsService.ts'],
  ['app/SalesAnalysis/Utils/salesTabPermissions.ts', 'SalesTabPermissions.ts'],
  ['app/SuppliersAnalysis/Service/suppliers_service.ts', 'SuppliersService.ts'],
  ['app/Templates/Shared/excelDates.ts', 'ExcelDates.ts'],
  ['app/Templates/Shared/format.ts', 'Format.ts'],
  ['app/Templates/Shared/pdfText.ts', 'PdfText.ts'],
  ['app/Templates/Shared/plainExcel.ts', 'PlainExcel.ts'],
  ['app/Templates/Shared/readSheet.ts', 'ReadSheet.ts'],
  ['app/Vouchers/Service/cash_voucher_service.ts', 'CashVoucherService.ts'],
  ['app/Vouchers/Utils/voucherTypes.ts', 'VoucherTypes.ts'],
  ['app/CustomersAnalysis/CustomersSummariesTab/Service/summaries_sales_service.ts', 'SummariesSalesService.ts'],
  ['app/CustomersAnalysis/CustomersSummariesTab/Service/summaries_service.ts', 'SummariesService.ts'],
  ['app/CustomersAnalysis/DebitInsightsTab/Service/insights_sales_service.ts', 'InsightsSalesService.ts'],
  ['app/Templates/Debit/Cheques/chequesLogic.ts', 'ChequesLogic.ts'],
  ['app/Templates/Debit/DebitConverter/debitConverterLogic.ts', 'DebitConverterLogic.ts'],
  ['app/Templates/Inventory/NegativeMovements/negativeMovementsLogic.ts', 'NegativeMovementsLogic.ts'],
  ['app/Templates/Inventory/ProductBalance/productBalanceLogic.ts', 'ProductBalanceLogic.ts'],
  ['app/Templates/Payroll/PayrollJournal/payrollData.ts', 'PayrollData.ts'],
  ['app/Templates/Payroll/PayrollJournal/payrollJournalLogic.ts', 'PayrollJournalLogic.ts'],
  ['app/Templates/Purchase/PurchaseSummary/purchaseSummaryLogic.ts', 'PurchaseSummaryLogic.ts'],
  ['app/Templates/Reconcile/AjmanReconciliation/ajmanReconciliationLogic.ts', 'AjmanReconciliationLogic.ts'],
  ['app/Templates/Reconcile/MairGroupDiscounts/mairGroupDiscountsLogic.ts', 'MairGroupDiscountsLogic.ts'],
  ['app/Templates/Sales/CostPrice/costPriceLogic.ts', 'CostPriceLogic.ts'],
  ['app/Templates/Sales/InvoiceDriverName/invoiceDriverNameLogic.ts', 'InvoiceDriverNameLogic.ts'],
  ['app/Templates/Sales/SalesSummary/salesSummaryLogic.ts', 'SalesSummaryLogic.ts'],
  ['app/Templates/Suppliers/SupplierConverter/supplierConverterLogic.ts', 'SupplierConverterLogic.ts'],
];

const CODE = /\.(tsx?|jsx?|mjs)$/;
const EXTS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.d.ts', '/index.ts', '/index.tsx', '/index.js'];
const SPEC = /(\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+|\bmock\s*\(\s*)(['"])((?:\.{1,2}\/|@\/)[^'"\n]*)\2/g;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (CODE.test(e.name)) out.push(p);
  }
  return out;
}
const sources = () => [
  ...['app', 'lib', 'types'].flatMap((d) => walk(path.join(ROOT, d))),
  ...['next.config.ts', 'middleware.ts', 'proxy.ts'].map((f) => path.join(ROOT, f)).filter((f) => fs.existsSync(f)),
];
const baseOf = (file, spec) => (spec.startsWith('@/') ? path.join(ROOT, spec.slice(2)) : path.resolve(path.dirname(file), spec));

// every file that is renamed, found by its old OR new path, ignoring case
const target = new Map();
for (const [rel, name] of RENAMES) {
  const from = path.join(ROOT, rel);
  target.set(from.toLowerCase(), name);
  target.set(path.join(path.dirname(from), name).toLowerCase(), name);
}

// 1) imports
let changedFiles = 0;
for (const file of sources()) {
  const text = fs.readFileSync(file, 'utf8');
  const next = text.replace(SPEC, (all, lead, quote, spec) => {
    const base = baseOf(file, spec);
    for (const ext of EXTS) {
      const name = target.get((base + ext).toLowerCase());
      if (!name) continue;
      const parts = spec.split('/');
      const last = parts.pop();
      const stem = name.replace(/\.[^.]+$/, '');
      return lead + quote + [...parts, /\.(tsx?|jsx?)$/.test(last) ? name : stem].join('/') + quote;
    }
    return all;
  });
  if (next !== text) {
    fs.writeFileSync(file, next, 'utf8');
    changedFiles++;
  }
}

// 2) names (git mv keeps Git, and so the Vercel build, aware of a change in capitals only)
let renamed = 0;
const problems = [];
const listed = (file) => fs.existsSync(path.dirname(file)) && fs.readdirSync(path.dirname(file)).includes(path.basename(file));
for (const [rel, name] of RENAMES) {
  const from = path.join(ROOT, rel);
  const to = path.join(path.dirname(from), name);
  if (!listed(from)) {
    if (!listed(to)) problems.push('Not found: ' + rel);
    continue;
  }
  if (from.toLowerCase() !== to.toLowerCase() && fs.existsSync(to)) {
    problems.push('Both exist, left as they are: ' + rel + ' and ' + name);
    continue;
  }
  try {
    execFileSync('git', ['mv', '-f', from, to], { cwd: ROOT, stdio: 'ignore' });
  } catch {
    const temp = from + '.renaming';
    fs.renameSync(from, temp);
    fs.renameSync(temp, to);
  }
  renamed++;
}

// 3) every local import must match a file name exactly, capitals included (Vercel is case sensitive)
const exact = (p) => {
  const rel = path.relative(ROOT, p).split(path.sep);
  let dir = ROOT;
  for (const part of rel) {
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory() || !fs.readdirSync(dir).includes(part)) return false;
    dir = path.join(dir, part);
  }
  return fs.statSync(dir).isFile();
};
for (const file of sources()) {
  for (const match of fs.readFileSync(file, 'utf8').matchAll(SPEC)) {
    const base = baseOf(file, match[3]);
    if (!EXTS.some((ext) => exact(base + ext))) problems.push(path.relative(ROOT, file) + ' imports ' + match[3]);
  }
}

console.log('Renamed files: ' + renamed + '   Files with updated imports: ' + changedFiles);
if (problems.length) {
  console.log('\nCHECK THESE (' + problems.length + '):');
  for (const p of problems) console.log('  ' + p);
} else console.log('All imports are OK.');
