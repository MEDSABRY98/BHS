import { UserCircle, Package, Shuffle, FileSpreadsheet, Building2, Users, Database, Hash, Receipt, Smartphone, PenLine, type LucideIcon } from 'lucide-react';

export type DatabaseCategoryId =
  | 'CUSTOMERS_DEBT'
  | 'PRODUCTS_INVENTORY'
  | 'SALES'
  | 'SUPPLIERS_PURCHASES'
  | 'SYSTEM_ADMIN';

export type DatabaseSourceKind = 'transactional' | 'reference';

export interface DatabaseSourceConfig {
  table: string;
  kind: DatabaseSourceKind;
  dateColumn?: string;
  filter?: { column: string; value: string };
  /** Use dedicated metadata fetcher instead of generic queries */
  useDebitMetadata?: boolean;
}

export interface DatabaseCategory {
  id: DatabaseCategoryId;
  title: string;
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
  color: string;
  tables: string[];
}

export interface DatabaseNavItem {
  id: string;
  href: string;
  icon: LucideIcon;
  label: string;
  category: DatabaseCategoryId;
  source: DatabaseSourceConfig;
}



export const DATABASE_CATEGORIES: DatabaseCategory[] = [
  {
    id: 'CUSTOMERS_DEBT',
    title: 'Customers',
    label: 'Customers',
    description: 'Manage customers profiles, statements, and email configurations.',
    href: '/DataBase/Customers',
    icon: UserCircle,
    color: 'from-blue-500 to-blue-600',
    tables: ['Customers DB', 'All Data DB', 'DXB Data DB', 'Data Source', 'Emails DB', 'Lulu Emails DB'],
  },
  {
    id: 'PRODUCTS_INVENTORY',
    title: 'Inventory',
    label: 'Inventory',
    description: 'Centralized catalog for all products and stock movements.',
    href: '/DataBase/Products',
    icon: Package,
    color: 'from-amber-500 to-amber-600',
    tables: ['Products DB', 'Inventory Item Code', 'Inventory Locations', 'Inventory Moves'],
  },
  {
    id: 'SALES',
    title: 'Sales',
    label: 'Sales',
    description: 'Track daily sales and operational transactions.',
    href: '/DataBase/Sales',
    icon: FileSpreadsheet,
    color: 'from-emerald-500 to-emerald-600',
    tables: ['Sales DB'],
  },
  {
    id: 'SUPPLIERS_PURCHASES',
    title: 'Suppliers',
    label: 'Suppliers',
    description: 'Manage suppliers and purchase line details.',
    href: '/DataBase/Suppliers',
    icon: Building2,
    color: 'from-purple-500 to-purple-600',
    tables: ['Suppliers DB', 'Purchase Price Tracking', 'Suppliers All Data DB', 'Suppliers DXB Data DB'],
  },
  {
    id: 'SYSTEM_ADMIN',
    title: 'System & Administration',
    label: 'System & Admin',
    description: 'Manage system users and personnel access.',
    href: '/DataBase/Personnel',
    icon: Users,
    color: 'from-gray-700 to-gray-900',
    tables: ['Users DB', 'App Versions DB', 'Signatories DB'],
  },
];

export const DATABASE_NAV_ITEMS: DatabaseNavItem[] = [
  {
    id: 'db-customers',
    href: '/DataBase/Customers',
    icon: UserCircle,
    label: 'Customers DB',
    category: 'CUSTOMERS_DEBT',
    source: { table: 'bhs_CUSTOMERS', kind: 'reference' },
  },
  {
    id: 'db-debit',
    href: '/DataBase/AllData',
    icon: Database,
    label: 'All Data DB',
    category: 'CUSTOMERS_DEBT',
    source: { table: 'DEBIT_ALL_DATA', kind: 'transactional', dateColumn: 'DATE', useDebitMetadata: true },
  },
  {
    id: 'db-debit-dxb',
    href: '/DataBase/DxbData',
    icon: Database,
    label: 'DXB Data DB',
    category: 'CUSTOMERS_DEBT',
    source: { table: 'DEBIT_DXB_DATA', kind: 'transactional', dateColumn: 'DATE', useDebitMetadata: true },
  },
  {
    id: 'db-data-source',
    href: '/DataBase/DataSource',
    icon: Shuffle,
    label: 'Data Source',
    category: 'CUSTOMERS_DEBT',
    source: { table: 'web_DATA_SOURCES', kind: 'reference' },
  },
  {
    id: 'db-emails',
    href: '/DataBase/Emails',
    icon: Database,
    label: 'Emails DB',
    category: 'CUSTOMERS_DEBT',
    source: { table: 'debit_EMILS', kind: 'reference' },
  },
  {
    id: 'db-lulu-emails',
    href: '/DataBase/LuluEmails',
    icon: Database,
    label: 'Lulu Emails DB',
    category: 'CUSTOMERS_DEBT',
    source: { table: 'debit_EMILS_LULU', kind: 'reference' },
  },

  {
    id: 'db-products',
    href: '/DataBase/Products',
    icon: Package,
    label: 'Products DB',
    category: 'PRODUCTS_INVENTORY',
    source: { table: 'bhs_PRODUCTS', kind: 'reference' },
  },
  {
    id: 'db-inv-itemcode',
    href: '/DataBase/InventoryItemCode',
    icon: Hash,
    label: 'Inventory Item Code',
    category: 'PRODUCTS_INVENTORY',
    source: { table: 'web_INVENTORY_ITEM_CODE', kind: 'reference' },
  },
  {
    id: 'db-sales',
    href: '/DataBase/Sales',
    icon: FileSpreadsheet,
    label: 'Sales DB',
    category: 'SALES',
    source: { table: 'web_Sales_DB', kind: 'transactional', dateColumn: 'INVOICE DATE' },
  },

  {
    id: 'db-suppliers',
    href: '/DataBase/Suppliers',
    icon: Building2,
    label: 'Suppliers DB',
    category: 'SUPPLIERS_PURCHASES',
    source: { table: 'bhs_SUPPLIERS', kind: 'reference' },
  },
  {
    id: 'db-purchase-price-tracking',
    href: '/DataBase/PurchasePriceTracking',
    icon: Receipt,
    label: 'Purchase Price Tracking DB',
    category: 'SUPPLIERS_PURCHASES',
    source: { table: 'web_Suppliers_Purchase', kind: 'transactional', dateColumn: 'DATE' },
  },
  {
    id: 'db-suppliers-analysis',
    href: '/DataBase/SuppliersAllData',
    icon: Database,
    label: 'Suppliers All Data DB',
    category: 'SUPPLIERS_PURCHASES',
    source: { table: 'SUPPLIERS_ALL_DATA', kind: 'transactional', dateColumn: 'DATE' },
  },
  {
    id: 'db-suppliers-dxb',
    href: '/DataBase/SuppliersDxbData',
    icon: Database,
    label: 'Suppliers DXB Data DB',
    category: 'SUPPLIERS_PURCHASES',
    source: { table: 'SUPPLIERS_DXB_DATA', kind: 'transactional', dateColumn: 'DATE' },
  },  {
    id: 'db-data-source-suppliers',
    href: '/DataBase/DataSource',
    icon: Shuffle,
    label: 'Data Source',
    category: 'SUPPLIERS_PURCHASES',
    source: { table: 'web_DATA_SOURCES', kind: 'reference' },
  },

  {
    id: 'db-signatories',
    href: '/DataBase/Signatories',
    icon: PenLine,
    label: 'Signatories DB',
    category: 'SYSTEM_ADMIN',
    source: { table: 'web_SIGNATORIES', kind: 'reference' },
  },
  {
    id: 'db-users',
    href: '/DataBase/Users',
    icon: Users,
    label: 'Users DB',
    category: 'SYSTEM_ADMIN',
    source: { table: 'bhs_USERS', kind: 'reference' },
  },
  {
    id: 'db-app-versions',
    href: '/DataBase/AppVersions',
    icon: Smartphone,
    label: 'App Versions DB',
    category: 'SYSTEM_ADMIN',
    source: { table: 'app_VERSIONS', kind: 'reference' },
  },
];

export const getDatabaseNavItemsByCategory = (categoryId: DatabaseCategoryId) =>
  DATABASE_NAV_ITEMS.filter((item) => item.category === categoryId);

export const findDatabaseNavItemByPath = (pathname: string) =>
  DATABASE_NAV_ITEMS.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
