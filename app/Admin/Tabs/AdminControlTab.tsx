'use client';

import SearchInput from '@/app/Components/Layout/SearchInput';
import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
    Shield, Check, X, Search, Settings, Save, AlertCircle, ChevronRight, Layers,
    CreditCard, Wallet, BarChart3, TrendingUp, Truck, FileCheck,
    ClipboardList, ShoppingCart, Database, Users, Sparkles, Trash2, ListChecks, FileSpreadsheet, ArrowLeft, CheckCheck, Ban, Hash, Mail, Wrench
} from 'lucide-react';
import AdminHeader, { HEADER_BUTTON, HEADER_INPUT } from '../Components/AdminHeader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import { fetchUsersList, updateUserRole } from '@/app/DataBase/Service/DatabaseService';

interface UserPermissions {
    name: string;
    role: string;
    userAdmin?: string;
}

export type PermissionUser = {
    name?: string;
    NAME?: string;
    role?: string;
    userAdmin?: string;
    moduleAdmins?: Record<string, unknown>;
} | null | undefined;

export function getCurrentUserFromStorage(): PermissionUser {
    if (typeof window === 'undefined') return null;
    try {
        const raw = localStorage.getItem('currentUser');
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

export function isUnrestrictedAdminUser(user: PermissionUser): boolean {
    if (!user) return false;
    if (String(user.userAdmin || '').trim().toLowerCase() === 'admin') return true;
    if (String(user.role || '').trim() === 'Admin') return true;
    return false;
}

export function parseUserPermissions(user: PermissionUser): Record<string, any> {
    try {
        const roleStr = String(user?.role || '').trim();
        if (!roleStr || roleStr === 'Admin') return {};
        return JSON.parse(roleStr);
    } catch {
        return {};
    }
}

export function getAllowedModuleTabIds(
    user: PermissionUser,
    systemId: string,
    allTabIds: readonly string[]
): string[] {
    if (!user) return [...allTabIds];
    if (isUnrestrictedAdminUser(user)) return [...allTabIds];
    if (user.moduleAdmins?.[systemId]) return [...allTabIds]; // admin of this module (Module Admins)

    const perms = parseUserPermissions(user);
    const allowed = perms[systemId];
    if (Array.isArray(allowed)) {
        return allTabIds.filter((id) => allowed.includes(id));
    }
    return [...allTabIds];
}

const INVENTORY_COUNTING_VIEW_TAB_IDS = [
    'total_count',
    'user_comparison',
    'record',
    'archive',
    'lots_stock',
    'reports',
] as const;

const INVENTORY_COUNTING_TAB_IDS = [
    ...INVENTORY_COUNTING_VIEW_TAB_IDS,
] as const;

const LEGACY_INVENTORY_COUNTING_IDS = [
    'counting',
    'inventory_count',
    'normal_record',
    'damage_record',
    'normal_total',
    'damage_total',
    'count',
] as const;

function migrateInventoryCountingTabs(tabs: string[]): string[] {
    let result = [...tabs];

    if (result.some((id) => id === 'normal_record' || id === 'damage_record')) {
        result = result.filter((id) => id !== 'normal_record' && id !== 'damage_record');
        if (!result.includes('record')) result.push('record');
    }

    if (result.some((id) => id === 'normal_total' || id === 'damage_total' || id === 'count')) {
        result = result.filter((id) => id !== 'normal_total' && id !== 'damage_total' && id !== 'count');
        if (!result.includes('total_count')) result.push('total_count');
    }

    // renamed / removed tabs: 'archives' -> 'archive'; Count Reconciliation and Close Session no longer exist
    if (result.includes('archives')) {
        result = result.filter((id) => id !== 'archives');
        if (!result.includes('archive')) result.push('archive');
    }
    result = result.filter((id) => id !== 'reconciliation' && id !== 'close_session');

    if (result.includes('counting')) {
        result = result.filter((id) => id !== 'counting');
        result = [...new Set([...result, ...INVENTORY_COUNTING_VIEW_TAB_IDS])];
    }

    result = result.filter((id) => !LEGACY_INVENTORY_COUNTING_IDS.includes(id as typeof LEGACY_INVENTORY_COUNTING_IDS[number]));
    result = result.filter((id) => INVENTORY_COUNTING_TAB_IDS.includes(id as typeof INVENTORY_COUNTING_TAB_IDS[number]));

    return [...new Set(result)];
}

function migrateInventoryPermissionsFromLegacyInventory(inventoryTabs: string[], countingTabs: string[]) {
    let migratedCounting = [...countingTabs];
    const legacyInInventory = inventoryTabs.filter((id) =>
        LEGACY_INVENTORY_COUNTING_IDS.includes(id as typeof LEGACY_INVENTORY_COUNTING_IDS[number])
        || INVENTORY_COUNTING_TAB_IDS.includes(id as typeof INVENTORY_COUNTING_TAB_IDS[number])
    );

    if (legacyInInventory.length === 0) {
        return { countingTabs: migratedCounting, inventoryTabs };
    }

    migratedCounting = [
        ...migratedCounting,
        ...legacyInInventory.filter((id) => INVENTORY_COUNTING_TAB_IDS.includes(id as typeof INVENTORY_COUNTING_TAB_IDS[number])),
    ];

    if (legacyInInventory.includes('counting')) {
        migratedCounting = [...new Set([...migratedCounting, ...INVENTORY_COUNTING_VIEW_TAB_IDS])];
    }

    return {
        countingTabs: migrateInventoryCountingTabs(migratedCounting),
        inventoryTabs: inventoryTabs.filter(
            (id) =>
                !LEGACY_INVENTORY_COUNTING_IDS.includes(id as typeof LEGACY_INVENTORY_COUNTING_IDS[number])
                && !INVENTORY_COUNTING_TAB_IDS.includes(id as typeof INVENTORY_COUNTING_TAB_IDS[number])
        ),
    };
}

const LEGACY_DB_TAB_IDS: Record<string, string> = {
    'db-inv-count-products': 'db-products',
    'db-inv-products': 'db-products',
    'db-suppliers-purchase': 'db-purchase-price-tracking',
    'db-suppliers-purchase-details': 'db-purchase-price-tracking',
    'db-purchase-details': 'db-purchase-price-tracking',
};

const CUSTOMERS_DISCOUNTS_TAB_IDS = ['grid', 'breakdown', 'months', 'stats', 'values', 'add'] as const;
const INVENTORY_SCRAP_TAB_IDS = ['record', 'history'] as const;

function migrateCustomersDiscountsTabs(tabs: string[]): string[] {
    const next = new Set<string>();
    for (const id of tabs) {
        if (id === 'details' || id === 'pending' || id === 'semi' || id === 'settled') {
            next.add('grid');
            continue;
        }
        if (CUSTOMERS_DISCOUNTS_TAB_IDS.includes(id as typeof CUSTOMERS_DISCOUNTS_TAB_IDS[number])) {
            next.add(id);
        }
    }
    return [...next];
}

function migrateInventoryScrapTabs(tabs: string[]): string[] {
    return [...new Set(
        tabs
            .map((id) => (id === 'report' || id === 'sessions' ? 'history' : id))
            .filter((id) => INVENTORY_SCRAP_TAB_IDS.includes(id as typeof INVENTORY_SCRAP_TAB_IDS[number]))
    )];
}

export const SYSTEMS = [
    { id: 'cash-receipt', label: 'Receipt Vouchers (IN)' },
    { id: 'cash-handover', label: 'Payment Vouchers (OUT)' },
    { id: 'documents-tracking', label: 'Documents Tracking' },
    { id: 'debit', label: 'Customers Analysis' },
    { id: 'inventory-item-code', label: 'Inventory Item Code' },
    { id: 'inventory-counting', label: 'Inventory Counting' },
    { id: 'inventory-scrap', label: 'Inventory Scrap' },
    { id: 'inventory-transfer', label: 'Inventory Transfer' },
    { id: 'purchase-price-tracking', label: 'Purchase Price Tracking' },
    { id: 'sales', label: 'Sales Analysis' },
    { id: 'financial-categories', label: 'Sales Analysis - Financial Tabs' },
    { id: 'lpo-management', label: 'Invoices Tracking' },
    { id: 'customers-discounts', label: 'Customers Discounts' },
    { id: 'collections-analysis', label: 'Collections Analysis' },
    { id: 'expected-cash', label: 'Cash Flow' },
    { id: 'salesperson-analysis', label: 'Salesperson Analysis' },
    { id: 'customer-profile', label: 'Customer Profile' },
    { id: 'roi', label: 'ROI' },
    { id: 'financial-reports', label: 'Financial Reports' },
    { id: 'value-chain', label: 'Value Chain' },
    { id: 'suppliers-analysis', label: 'Suppliers Analysis' },
    { id: 'transfer-requests', label: 'Transfer Requests' },
    { id: 'petty-cash', label: 'Petty Cash' },
    { id: 'debit-notes', label: 'Debit Notes' },
    { id: 'staff-advances', label: 'Staff Advances' },
    { id: 'staff-entitlements', label: 'Staff Entitlements' },
    { id: 'notes', label: 'Notes' },
    { id: 'credit-notes', label: 'Credit Notes' },
    { id: 'analytic-allocation', label: 'Analytic Allocation' },
    { id: 'forms', label: 'Forms' },
    { id: 'templates', label: 'Templates' },
    { id: 'reports', label: 'Reports' },
    { id: 'todo-list', label: 'To Do List' },
    { id: 'database', label: 'Database' },
    { id: 'data-update', label: 'Data Update' },
    { id: 'mail-center', label: 'Mail Center' },
];

const SYSTEM_SUBTABS: Record<string, { id: string, label: string }[]> = {
    'debit': [
        { id: 'customers', label: 'Customers' },
        { id: 'customers-summaries', label: 'Customers Summaries' },
        { id: 'debit-insights', label: 'Debit Insights' },
        { id: 'credit-limit', label: 'Customer Terms' },
        { id: 'customers-group', label: 'Customers Group' },
        { id: 'payment-reconciliation', label: 'Payment Reconciliation' },
        { id: 'payment-months', label: 'Payment Months' },
        { id: 'all-transactions', label: 'All Transactions' },
        { id: 'customers-open-matches', label: 'Open Transactions' },
        { id: 'cities', label: 'Cities' },
        { id: 'ages', label: 'Ages' },
        { id: 'make-statement', label: 'Make Statement' }
    ],
    'sales': [
        { id: 'sales-overview', label: 'Overview' },
        { id: 'sales-top10', label: 'Top 10' },
        { id: 'sales-customers', label: 'Customers' },
        { id: 'sales-customer-groups', label: 'Class & Tags' },
        { id: 'sales-customers-comparison', label: 'Comparison' },
        { id: 'sales-daily-sales', label: 'Daily Sales' },
        { id: 'sales-categories', label: 'Product Category' },
        { id: 'sales-products', label: 'Products' },
        { id: 'sales-new-listings', label: 'New Listings' },
        { id: 'sales-download-form', label: 'Stock Report' },
    ],
    'financial-categories': [
        { id: 'overview', label: 'Overview' },
        { id: 'categories', label: 'Categories' },
        { id: 'profitability', label: 'Profitability' },
        { id: 'products', label: 'Products' },
        { id: 'salespersons', label: 'Salespersons' },
        { id: 'customers', label: 'Customers' },
        { id: 'trends', label: 'Trends' },
        { id: 'leakage', label: 'Free Goods & Returns' },
    ],
    'salesperson-analysis': [
        { id: 'sales', label: 'Sales' },
        { id: 'debit', label: 'Debit' },
        { id: 'collections', label: 'Collections' },
        { id: 'quality', label: 'Collection Quality' },
    ],
    'customer-profile': [
        { id: 'sales', label: 'Sales' },
        { id: 'debit', label: 'Debit' },
        { id: 'collections', label: 'Collections' },
        { id: 'quality', label: 'Collection Quality' },
    ],
    'roi': [
        { id: 'overview', label: 'Overview' },
        { id: 'records', label: 'Records' },
        { id: 'salespersons', label: 'Salespersons' },
        { id: 'customers', label: 'Customers' },
        { id: 'months', label: 'Months' },
    ],
    'collections-analysis': [
        { id: 'dashboard', label: 'Collections Overview' },
        { id: 'cities', label: 'Cities Collections' },
        { id: 'collections', label: 'Customer Collections' },
        { id: 'salespersons', label: 'Salesperson Collections' },
        { id: 'unpaid-customers', label: 'Unpaid Customers' },
        { id: 'periods', label: 'Periods Analysis' },
    ],


    'inventory-counting': [
        { id: 'total_count', label: 'Total Count' },
        { id: 'user_comparison', label: 'User Comparison' },
        { id: 'record', label: 'Record' },
        { id: 'archive', label: 'Archive' },
        { id: 'lots_stock', label: 'Lots Stock' },
        { id: 'reports', label: 'Reports' },
    ],
    'value-chain': [
        { id: 'products', label: 'Products' },
        { id: 'multi', label: 'Multi Supplier' },
        { id: 'suppliers', label: 'Suppliers' },
        { id: 'customers', label: 'Customers' },
    ],
    'financial-reports': [
        { id: 'upload', label: 'Upload' },
        { id: 'mapping', label: 'Mapping' },
        { id: 'manage', label: 'Manage' },
        { id: 'pnl', label: 'P&L' },
        { id: 'comparison', label: 'Comparison' },
        { id: 'breakeven', label: 'Break-Even Point' },
    ],
    'inventory-transfer': [
        { id: 'new', label: 'New Transfer' },
        { id: 'archive', label: 'Transfer Archive' },
    ],
    'inventory-scrap': [
        { id: 'record', label: 'Log Scrap' },
        { id: 'history', label: 'Scrap History' },
    ],
    'transfer-requests': [
        { id: 'new', label: 'New Request' },
        { id: 'requests', label: 'Requests' },
        { id: 'beneficiaries', label: 'Beneficiaries & Banks' },
    ],
    'petty-cash': [
        { id: 'new', label: 'New Petty Cash' },
        { id: 'records', label: 'My Petty Cash' },
    ],
    'staff-advances': [
        { id: 'summary', label: 'Summary' },
        { id: 'payments', label: 'Payments' },
        { id: 'entry', label: 'Entry' },
    ],
    'staff-entitlements': [
        { id: 'summary', label: 'Summary' },
        { id: 'accrual', label: 'Accrual' },
        { id: 'employees', label: 'Employees' },
    ],
    'notes': [
        { id: 'notes', label: 'Notes' },
    ],
    'debit-notes': [
        { id: 'new', label: 'New Debit Note' },
        { id: 'notes', label: 'Debit Notes' },
        { id: 'intercompany', label: 'Intercompany Reconcile' },
    ],
    'credit-notes': [
        { id: 'new', label: 'New Credit Note' },
        { id: 'notes', label: 'Credit Notes' },
        { id: 'intercompany', label: 'Intercompany Reconcile' },
    ],
    // Data Update: each sub-tab is one dataset (app/DataUpdate/Utils/DataUpdateTypes.ts)
    'mail-center': [
        { id: 'compose', label: 'Compose' },
        { id: 'statements', label: 'Customer Statement' },
        { id: 'rebates', label: 'Tax Rebate' },
        { id: 'supplier-requests', label: 'Supplier Statement' },
        { id: 'templates', label: 'Templates' },
        { id: 'sent', label: 'Sent' },
    ],
    'data-update': [
        { id: 'inventory', label: 'Inventory' },
    ],
    'analytic-allocation': [
        { id: 'allocate', label: 'Allocate' },
        { id: 'accounts', label: 'Analytic Accounts' },
        { id: 'projects', label: 'Projects' },
        { id: 'people', label: 'People' },
        { id: 'archive', label: 'Archive' },
        { id: 'expenses', label: 'Expenses' },
    ],
    // Forms: each form id opens the form, '<id>-archive' its saved forms (app/Forms/Shared/FormsRegistry.ts)
    'forms': [
        { id: 'letterhead', label: 'Head Letter' },
        { id: 'letterhead-archive', label: 'Head Letter · Archive' },
        { id: 'file-labels', label: 'File Labels' },
        { id: 'file-labels-archive', label: 'File Labels · Archive' },
        { id: 'intercompany', label: 'Intercompany Reconciliation' },
        { id: 'intercompany-archive', label: 'Intercompany Reconciliation · Archive' },
        { id: 'vehicle-expenses', label: 'Vehicle Expenses' },
        { id: 'vehicle-expenses-archive', label: 'Vehicle Expenses · Archive' },
        { id: 'incentives-rewards', label: 'Incentives & Rewards' },
        { id: 'incentives-rewards-archive', label: 'Incentives & Rewards · Archive' },
        { id: 'account-opening', label: 'New Customer / Supplier' },
        { id: 'account-opening-archive', label: 'New Customer / Supplier · Archive' },
        { id: 'monthly-accrual', label: 'Monthly Accrual' },
        { id: 'monthly-accrual-archive', label: 'Monthly Accrual · Archive' },
        { id: 'expense-claim', label: 'Expense Claim' },
        { id: 'expense-claim-archive', label: 'Expense Claim · Archive' },
        { id: 'grv-without-receiving', label: 'GRV Without Receiving' },
        { id: 'grv-without-receiving-archive', label: 'GRV Without Receiving · Archive' },
        { id: 'inventory-adjustment', label: 'Inventory Adjustment' },
        { id: 'inventory-adjustment-archive', label: 'Inventory Adjustment · Archive' },
        { id: 'payment-request', label: 'Payment Request' },
        { id: 'payment-request-archive', label: 'Payment Request · Archive' },
        { id: 'expense-declaration', label: 'Expense Declaration' },
        { id: 'expense-declaration-archive', label: 'Expense Declaration · Archive' },
        { id: 'custody-settlement', label: 'Custody Settlement' },
        { id: 'custody-settlement-archive', label: 'Custody Settlement · Archive' },
    ],
    // Templates: each id opens its page (app/Templates/ToolsRegistry.ts)
    'templates': [
        { id: 'purchase-summary', label: 'Purchase Summary' },
        { id: 'sales-summary', label: 'Sales Summary' },
        { id: 'cost-price', label: 'Cost & Price' },
        { id: 'invoice-driver-name', label: 'Invoice Driver Name' },
        { id: 'debit-converter', label: 'Debit Converter' },
        { id: 'cheques', label: 'Cheques' },
        { id: 'supplier-converter', label: 'Supplier Converter' },
        { id: 'ajman-reconciliation', label: 'Ajman Reconciliation' },
        { id: 'mair-group-discounts', label: 'Mair Group Discounts' },
        { id: 'product-balance', label: 'Product Balance' },
        { id: 'negative-movements', label: 'Negative Movements' },
        { id: 'payroll-journal', label: 'Payroll Journal' },
    ],
    // To Do List: add tasks, and the day cards (history is part of them)
    'todo-list': [
        { id: 'add', label: 'Add Tasks' },
        { id: 'tasks', label: 'Tasks' },
        { id: 'stats', label: 'Statistics' },
    ],
    // Reports: each id is a ready report (app/Reports/Utils/ReportsList.ts).
    // Scheduled Reports + Send Log are for admins / Module Admins of Reports (Edit / Delete rights from Module Admins).
    'reports': [
        { id: 'products-cost', label: 'Products Cost' },
        { id: 'salespersons-debit', label: 'Salespersons Debit & Collections' },
        { id: 'suppliers-payables', label: 'Suppliers Payables' },
        { id: 'mair-al-ain-debit', label: 'Al Marai Al Ain · Debit up to 31/08/2026' },
        { id: 'mair-dxb-debit', label: 'Al Marai Dubai · Debit from 01/09/2026' },
        { id: 'adcoop-debit', label: 'Adcoop · Open Debit' },
    ],
    'suppliers-analysis': [
        { id: 'suppliers', label: 'Suppliers List' },
        { id: 'analytics', label: 'Supplier Analytics' },
        { id: 'months', label: 'Months' },
        { id: 'aging', label: 'Aging of Suppliers' },
        // forms that live here (app/SuppliersAnalysis/Supplier*); '<id>-archive' = their saved forms
        { id: 'supplier-clearance', label: 'Supplier Clearance' },
        { id: 'supplier-clearance-archive', label: 'Supplier Clearance · Archive' },
        { id: 'supplier-payment', label: 'Supplier Payment' },
        { id: 'supplier-payment-archive', label: 'Supplier Payment · Archive' },
        { id: 'supplier-reconcile', label: 'Supplier Reconciliation' },
        { id: 'supplier-reconcile-archive', label: 'Supplier Reconciliation · Archive' },
        { id: 'make-statement', label: 'Make Statement' },
    ],
    // same ids as app/CashFlow/Utils/CashFlowTabs.ts (permission id stays 'expected-cash')
    'expected-cash': [
        { id: 'summary', label: 'Forecast In & Out' },
        { id: 'actual', label: 'Actual In & Out' },
        { id: 'expenses', label: 'Other Expenses' },
        { id: 'collections', label: 'Expected Collections' },
        { id: 'payments', label: 'Expected Payments' },
    ],
    'cash-receipt': [
        { id: 'new', label: 'Create Receipt' },
        { id: 'saved', label: 'Saved Receipts' },
        { id: 'stats', label: 'Statistics' },
    ],
    'cash-handover': [
        { id: 'new', label: 'Create Payment' },
        { id: 'saved', label: 'Saved Payments' }
    ],
    'documents-tracking': [
        { id: 'register', label: 'تسجيل شيك جديد' },
        { id: 'list', label: 'استعراض الشيكات' },
        { id: 'receivers', label: 'مستلمي المكتب' },
    ],
    'lpo-management': [
        { id: 'lpo-dashboard', label: 'Dashboard' },
        { id: 'lpo-orders', label: 'Orders' },
        { id: 'lpo-create-orders', label: 'Create Orders' },
        { id: 'lpo-assign-drivers', label: 'Assign Drivers' },
        { id: 'lpo-reports', label: 'Reports' },
        { id: 'lpo-invoice-cancel', label: 'Invoice Cancel' }
    ],
    'database': [
        { id: 'db-customers', label: 'Customers DB' },
        { id: 'db-debit', label: 'All Data DB' },
        { id: 'db-debit-dxb', label: 'DXB Data DB' },
        { id: 'db-data-source', label: 'Data Source' },
        { id: 'db-emails', label: 'Emails DB' },
        { id: 'db-lulu-emails', label: 'Lulu Emails DB' },
        { id: 'db-products', label: 'Products DB' },
        { id: 'db-inv-itemcode', label: 'Inventory Item Code' },
        { id: 'db-sales', label: 'Sales DB' },
        { id: 'db-suppliers', label: 'Suppliers DB' },
        { id: 'db-suppliers-analysis', label: 'Suppliers All Data DB' },
        { id: 'db-suppliers-dxb', label: 'Suppliers DXB Data DB' },
        { id: 'db-data-source-suppliers', label: 'Data Source (Suppliers)' },
        { id: 'db-purchase-price-tracking', label: 'Purchase Price Tracking DB' },
    ],
    'purchase-price-tracking': [
        { id: 'product-history', label: 'Product History' },
        { id: 'price-changes', label: 'Price Changes' },
        { id: 'supplier-comparison', label: 'Supplier Comparison' },
        { id: 'supplier-history', label: 'Supplier History' },
        { id: 'reports', label: 'Excel Reports' },
    ],
    'customers-discounts': [
        { id: 'grid', label: 'Customers List' },
        { id: 'breakdown', label: 'Breakdown' },
        { id: 'months', label: 'Monthly Overview' },
        { id: 'stats', label: 'Statistics' },
        { id: 'values', label: 'Values' },
        { id: 'add', label: 'Add New Config' },
    ],
};

// One "Sales Analysis" card for the sales tabs and the financial (Fin_) tabs, named as in the sidebar.
// They are still saved where they were: 'sales' and 'financial-categories'.
const FIN_MODULE = 'financial-categories';
const FIN_TAB_PREFIX = 'fincat-';
const MODULE_CARDS = SYSTEMS.filter((s) => s.id !== FIN_MODULE);
const SALES_CARD_TABS = [
    ...SYSTEM_SUBTABS['sales'],
    ...SYSTEM_SUBTABS[FIN_MODULE].map((t) => ({ id: FIN_TAB_PREFIX + t.id, label: `Fin_${t.label}` })),
];

const isModuleOn = (perms: Record<string, any>, id: string): boolean => {
    if (perms.systems === undefined) return true;
    return id === 'sales'
        ? perms.systems.includes('sales') || perms.systems.includes(FIN_MODULE)
        : perms.systems.includes(id);
};

/** Ticked tabs of the Sales card (a blocked card shows what is saved, like the other cards) */
const enabledSalesCardTabs = (perms: Record<string, any>): string[] => {
    const cardOn = isModuleOn(perms, 'sales');
    return ['sales', FIN_MODULE].flatMap((system) => {
        if (cardOn && perms.systems !== undefined && !perms.systems.includes(system)) return [];
        const all = SYSTEM_SUBTABS[system].map((t) => t.id);
        const saved: string[] = perms[system] !== undefined ? perms[system].filter((id: string) => all.includes(id)) : all;
        return system === FIN_MODULE ? saved.map((id) => FIN_TAB_PREFIX + id) : saved;
    });
};

// optIn: off until the admin gives it (other actions are all on while the user has no saved actions)
const SYSTEM_ACTIONS: Record<string, { id: string; label: string; icon: string; optIn?: boolean }[]> = {
    'sales': [
        { id: 'view-costs', label: 'View Cost Columns', icon: '💰' }
    ],
    // Edit / Delete rights of a module come from Admin Control → Module Admins, so only the special actions are listed here
    'lpo-management': [
        // Create Orders → Pull from Sales button (app/InvoicesTracking/Utils/PullPermission.ts)
        { id: 'pull-sales', label: 'Pull Invoices from Sales', icon: '☁️', optIn: true },
        // sees every user's orders (read only) — app/InvoicesTracking/Utils/PullPermission.ts
        { id: 'view-all-orders', label: 'View All Orders', icon: '📋', optIn: true },
    ],
    'purchase-price-tracking': [
        { id: 'edit-price', label: 'Edit Purchase Line Price', icon: '✏️' },
    ],
};

const getSystemIcon = (id: string) => {
    switch (id) {
        case 'cash-receipt': return <CreditCard className="w-5 h-5 text-[#B8932F]" />;
        case 'petty-cash': return <Wallet className="w-5 h-5 text-[#B8932F]" />;
        case 'financial-reports': return <BarChart3 className="w-5 h-5 text-[#B8932F]" />;
        case 'debit': return <BarChart3 className="w-5 h-5 text-[#B8932F]" />;
        case 'sales': return <TrendingUp className="w-5 h-5 text-[#B8932F]" />;
        case 'sales-reports-tables': return <FileSpreadsheet className="w-5 h-5 text-[#B8932F]" />;
        case 'inventory-item-code': return <Hash className="w-5 h-5 text-[#B8932F]" />;
        case 'inventory-counting': return <ListChecks className="w-5 h-5 text-[#B8932F]" />;
        case 'inventory-scrap': return <Trash2 className="w-5 h-5 text-[#B8932F]" />;
        case 'inventory-transfer': return <Trash2 className="w-5 h-5 text-[#B8932F]" />;
        case 'customers-documents': return <FileCheck className="w-5 h-5 text-[#B8932F]" />;
        case 'documents-tracking': return <ClipboardList className="w-5 h-5 text-[#B8932F]" />;
        case 'lpo-management': return <ShoppingCart className="w-5 h-5 text-[#B8932F]" />;
        case 'cash-handover': return <CreditCard className="w-5 h-5 text-[#B8932F]" />;
        case 'purchase-price-tracking': return <Layers className="w-5 h-5 text-[#B8932F]" />;
        case 'customers-discounts': return <Shield className="w-5 h-5 text-[#B8932F]" />;
        case 'suppliers-analysis': return <Truck className="w-5 h-5 text-[#B8932F]" />;
        case 'expected-cash': return <Wallet className="w-5 h-5 text-[#B8932F]" />;
        case 'transfer-requests': return <CreditCard className="w-5 h-5 text-[#B8932F]" />;
        case 'staff-advances': return <Wallet className="w-5 h-5 text-[#B8932F]" />;
        case 'staff-entitlements': return <Wallet className="w-5 h-5 text-[#B8932F]" />;
        case 'notes': return <ListChecks className="w-5 h-5 text-[#B8932F]" />;
        case 'debit-notes': return <FileCheck className="w-5 h-5 text-[#B8932F]" />;
        case 'credit-notes': return <FileCheck className="w-5 h-5 text-[#B8932F]" />;
        case 'analytic-allocation': return <BarChart3 className="w-5 h-5 text-[#B8932F]" />;
        case 'forms': return <ClipboardList className="w-5 h-5 text-[#B8932F]" />;
        case 'templates': return <Wrench className="w-5 h-5 text-[#B8932F]" />;
        case 'database': return <Database className="w-5 h-5 text-[#B8932F]" />;
        case 'data-update': return <Database className="w-5 h-5 text-[#B8932F]" />;
        case 'mail-center': return <Mail className="w-5 h-5 text-[#B8932F]" />;
        default: return <Settings className="w-5 h-5 text-[#B8932F]" />;
    }
};

const getUserInitials = (name: string) => {
    // split on any run of spaces (a double space gave an empty word → "undefined" on the card)
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'U';
    if (parts.length >= 2) {
        return (Array.from(parts[0])[0] + Array.from(parts[1])[0]).toUpperCase();
    }
    return Array.from(parts[0]).slice(0, 2).join('').toUpperCase();
};

const CARD_GRID = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4';

export default function AdminControlTab() {
    const [users, setUsers] = useState<UserPermissions[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [selectedUser, setSelectedUser] = useState<UserPermissions | null>(null);
    const [view, setView] = useState<'users' | 'modules'>('users');
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState({ type: '', text: '' });
    const [modalSystem, setModalSystem] = useState<string | null>(null);
    const [modalInnerTab, setModalInnerTab] = useState<'tabs' | 'actions'>('tabs');
    const [systemSearch, setSystemSearch] = useState('');
    const [loadError, setLoadError] = useState<string | null>(null);

    useEffect(() => {
        fetchUsers();
    }, []);

    const fetchUsers = async () => {
        try {
            setLoading(true);
            setLoadError(null);
            const data = await fetchUsersList();
            if (data.success && data.users) {
                const sortedUsers = data.users.sort((a: any, b: any) => a.name.localeCompare(b.name));
                setUsers(sortedUsers);
            } else {
                setLoadError((data as any)?.error || 'Unable to load users.');
            }
        } catch (error) {
            console.error('Error fetching users:', error);
            setLoadError(error instanceof Error ? error.message : 'Unable to load users.');
        } finally {
            setLoading(false);
        }
    };

    const normalizePermissions = (perms: Record<string, any>) => {
        const next = { ...perms };

        if (Array.isArray(next['inventory-counting'])) {
            next['inventory-counting'] = migrateInventoryCountingTabs(next['inventory-counting'] as string[]);
        }

        if (Array.isArray(next.inventory)) {
            const inventoryTabs = next.inventory as string[];
            const currentCounting = Array.isArray(next['inventory-counting'])
                ? (next['inventory-counting'] as string[])
                : [];

            const migrated = migrateInventoryPermissionsFromLegacyInventory(inventoryTabs, currentCounting);
            next['inventory-counting'] = migrated.countingTabs;
            next.inventory = migrated.inventoryTabs;

            const hadLegacyCounting =
                inventoryTabs.length !== migrated.inventoryTabs.length
                || currentCounting.length !== migrated.countingTabs.length;

            if (hadLegacyCounting && migrated.countingTabs.length > 0) {
                const systems = Array.isArray(next.systems) ? next.systems : SYSTEMS.map((s) => s.id);
                if (!systems.includes('inventory-counting')) {
                    next.systems = [...systems, 'inventory-counting'];
                }
            }
        }

        if (Array.isArray(next.database)) {
            next.database = [
                ...new Set(
                    next.database.map((id: string) => LEGACY_DB_TAB_IDS[id] || id),
                ),
            ];
        }

        if (Array.isArray(next['customers-discounts'])) {
            next['customers-discounts'] = migrateCustomersDiscountsTabs(next['customers-discounts'] as string[]);
        }

        if (Array.isArray(next['inventory-scrap'])) {
            next['inventory-scrap'] = migrateInventoryScrapTabs(next['inventory-scrap'] as string[]);
        }

        return next;
    };

    const parsePermissions = (roleStr: string) => {
        try {
            return normalizePermissions(JSON.parse(roleStr || '{}'));
        } catch {
            // Handle legacy 'Admin' role
            if (roleStr === 'Admin') {
                const allSystems = SYSTEMS.map(s => s.id);
                const allSubTabs: Record<string, string[]> = {};
                Object.keys(SYSTEM_SUBTABS).forEach(sysId => {
                    allSubTabs[sysId] = SYSTEM_SUBTABS[sysId].map(t => t.id);
                });
                const allActions: Record<string, string[]> = {};
                Object.keys(SYSTEM_ACTIONS).forEach(sysId => {
                    allActions[`${sysId}-actions`] = SYSTEM_ACTIONS[sysId].map(a => a.id);
                });
                return { systems: allSystems, ...allSubTabs, ...allActions };
            }
            return {};
        }
    };

    const handleToggleSystem = (systemId: string) => {
        if (!selectedUser) return;
        const perms = parsePermissions(selectedUser.role);
        const currentSystems = perms.systems !== undefined ? perms.systems : SYSTEMS.map(s => s.id);
        const isEnabled = isModuleOn(perms, systemId);
        const ids = systemId === 'sales' ? ['sales', FIN_MODULE] : [systemId];
        const others = currentSystems.filter((id: string) => !ids.includes(id) && !(systemId === 'sales' && id === 'sales-analysis'));
        const newSystems = isEnabled ? others : [...others, ...ids];

        setSelectedUser({
            ...selectedUser,
            role: JSON.stringify({ ...perms, systems: newSystems })
        });
    };

    const handleToggleSubTab = (systemId: string, tabId: string) => {
        if (!selectedUser) return;
        const perms = parsePermissions(selectedUser.role);
        const key = systemId;
        const currentTabs = perms[key] !== undefined ? perms[key] : (SYSTEM_SUBTABS[systemId] || []).map(t => t.id);
        const newTabs = currentTabs.includes(tabId)
            ? currentTabs.filter((id: string) => id !== tabId)
            : [...currentTabs, tabId];
        setSelectedUser({ ...selectedUser, role: JSON.stringify({ ...perms, [key]: newTabs }) });
    };

    const handleToggleSalesTab = (cardTabId: string) => {
        if (!selectedUser) return;
        const perms = parsePermissions(selectedUser.role);
        const isFin = cardTabId.startsWith(FIN_TAB_PREFIX);
        const system = isFin ? FIN_MODULE : 'sales';
        const tabId = isFin ? cardTabId.slice(FIN_TAB_PREFIX.length) : cardTabId;
        // its half of the card was blocked: open it with this tab only
        if (perms.systems !== undefined && !perms.systems.includes(system)) {
            setSelectedUser({ ...selectedUser, role: JSON.stringify({ ...perms, systems: [...perms.systems, system], [system]: [tabId] }) });
            return;
        }
        handleToggleSubTab(system, tabId);
    };

    const handleToggleAction = (systemId: string, actionId: string) => {
        if (!selectedUser) return;
        const perms = parsePermissions(selectedUser.role);
        const key = `${systemId}-actions`;
        const currentActions = perms[key] !== undefined ? perms[key] : (SYSTEM_ACTIONS[systemId] || []).filter(a => !a.optIn).map(a => a.id);
        const newActions = currentActions.includes(actionId)
            ? currentActions.filter((id: string) => id !== actionId)
            : [...currentActions, actionId];
        setSelectedUser({ ...selectedUser, role: JSON.stringify({ ...perms, [key]: newActions }) });
    };

    /** Value Chain: the user sees the costs lower by this % (empty / 0 = real costs) — read on the server by ValueChainService */
    const VALUE_CHAIN_COST_KEY = 'value-chain-cost-discount';
    const handleSetCostDiscount = (raw: string) => {
        if (!selectedUser) return;
        const perms = parsePermissions(selectedUser.role);
        const n = Number(String(raw).replace(/[^\d.]/g, ''));
        const next: Record<string, any> = { ...perms };
        if (raw.trim() === '' || !Number.isFinite(n) || n <= 0) delete next[VALUE_CHAIN_COST_KEY];
        else next[VALUE_CHAIN_COST_KEY] = Math.min(99, Math.round(n * 100) / 100);
        setSelectedUser({ ...selectedUser, role: JSON.stringify(next) });
    };

    const handleEnableAllSystems = () => {
        if (!selectedUser) return;
        const perms = parsePermissions(selectedUser.role);
        setSelectedUser({
            ...selectedUser,
            role: JSON.stringify({ ...perms, systems: SYSTEMS.map(s => s.id) })
        });
    };

    const handleDisableAllSystems = () => {
        if (!selectedUser) return;
        const perms = parsePermissions(selectedUser.role);
        setSelectedUser({
            ...selectedUser,
            role: JSON.stringify({ ...perms, systems: [] })
        });
    };

    const handleSave = async () => {
        if (!selectedUser) return;
        setSaving(true);
        setMessage({ type: '', text: '' });
        try {
            const normalizedRole = JSON.stringify(normalizePermissions(parsePermissions(selectedUser.role)));
            const result = await updateUserRole(selectedUser.name, normalizedRole);
            if (result.success) {
                setMessage({ type: 'success', text: 'Permissions updated successfully!' });
                const savedUser = { ...selectedUser, role: normalizedRole };
                setSelectedUser(savedUser);
                setUsers(users.map(u => u.name === savedUser.name ? savedUser : u));
                setTimeout(() => setMessage({ type: '', text: '' }), 4000);
            } else {
                throw new Error('Failed to update');
            }
        } catch (error) {
            setMessage({ type: 'error', text: 'Update failed. Please try again.' });
        } finally {
            setSaving(false);
        }
    };

    const filteredUsers = users.filter(u => u.name.toLowerCase().includes(search.toLowerCase()));

    const filteredSystems = useMemo(() => {
        const sorted = [...MODULE_CARDS].sort((a, b) => a.label.localeCompare(b.label));
        if (!systemSearch) return sorted;
        const q = systemSearch.toLowerCase();
        return sorted.filter(s => s.label.toLowerCase().includes(q));
    }, [systemSearch]);

    const getEnabledSystemsCount = (roleStr: string) => {
        const perms = parsePermissions(roleStr);
        return MODULE_CARDS.filter((s) => isModuleOn(perms, s.id)).length;
    };

    const openUserModules = (user: UserPermissions) => {
        const normalizedRole = JSON.stringify(normalizePermissions(parsePermissions(user.role)));
        setSelectedUser({ ...user, role: normalizedRole });
        setMessage({ type: '', text: '' });
        setSystemSearch('');
        setView('modules');
    };

    const backToUsers = () => {
        setView('users');
        setModalSystem(null);
        setModalInnerTab('tabs');
    };

    if (loading) return <TabLoader className="-mt-6 -mb-12 !min-h-screen" />;
    if (loadError && users.length === 0) return <TabFetchError message={loadError} onRetry={() => void fetchUsers()} className="min-h-[60vh]" />;

    const renderSubTabModal = () => {
        if (!modalSystem || !selectedUser) return null;
        const system = SYSTEMS.find(s => s.id === modalSystem);
        const subTabsRaw = modalSystem === 'sales' ? SALES_CARD_TABS : SYSTEM_SUBTABS[modalSystem] || [];
        const subTabs = modalSystem === 'inventory-counting'
            ? subTabsRaw
            : [...subTabsRaw].sort((a, b) => a.label.localeCompare(b.label));
        const perms = parsePermissions(selectedUser.role);
        const key = modalSystem;
        const subTabIds = subTabs.map(t => t.id);
        const enabledTabs: string[] = modalSystem === 'sales'
            ? enabledSalesCardTabs(perms)
            : perms[key] !== undefined
                ? perms[key].filter((id: string) => subTabIds.includes(id))
                : subTabIds;
        const systemActions = [...(SYSTEM_ACTIONS[modalSystem] || [])].sort((x, y) => x.label.localeCompare(y.label));
        const actionIds = systemActions.map(a => a.id);
        const actionsKey = `${modalSystem}-actions`;
        const enabledActions = perms[actionsKey] !== undefined
            ? perms[actionsKey].filter((id: string) => actionIds.includes(id))
            : systemActions.filter(a => !a.optIn).map(a => a.id);
        const hasActions = systemActions.length > 0;

        return (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-md animate-in fade-in duration-300">
                <div className="bg-white/95 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200/50 animate-in zoom-in-95 duration-300 flex flex-col max-h-[85vh]">
                    {/* Header */}
                    <div className="px-6 py-5 bg-gradient-to-r from-slate-50 to-slate-100/50 border-b border-slate-200/80 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-[#0a0f1d] text-[#C4A052] rounded-xl shadow-lg shadow-slate-900/10">
                                {getSystemIcon(modalSystem)}
                            </div>
                            <div>
                                <h3 className="text-lg font-bold text-slate-900">{system?.label}</h3>
                                <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider">Configuration Panel</p>
                            </div>
                        </div>
                        <button
                            onClick={() => { setModalSystem(null); setModalInnerTab('tabs'); }}
                            className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-200/60 rounded-full transition-all"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Inner Tab Switcher — only show if system has actions */}
                    {hasActions && (
                        <div className="flex gap-1 p-2 bg-slate-50 border-b border-slate-100">
                            <button
                                onClick={() => setModalInnerTab('tabs')}
                                className={`flex-1 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${modalInnerTab === 'tabs'
                                    ? 'bg-[#0a0f1d] text-[#C4A052] shadow-md'
                                    : 'text-slate-500 hover:bg-slate-200/60'
                                    }`}
                            >
                                Sub-Tabs ({enabledTabs.length}/{subTabs.length})
                            </button>
                            <button
                                onClick={() => setModalInnerTab('actions')}
                                className={`flex-1 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${modalInnerTab === 'actions'
                                    ? 'bg-[#0a0f1d] text-[#C4A052] shadow-md'
                                    : 'text-slate-500 hover:bg-slate-200/60'
                                    }`}
                            >
                                Actions ({enabledActions.length}/{systemActions.length})
                            </button>
                        </div>
                    )}

                    {/* Content */}
                    <div className="p-6 overflow-y-auto flex-1 space-y-3 no-scrollbar">
                        {/* Tabs panel */}
                        {(!hasActions || modalInnerTab === 'tabs') && (
                            <div className="space-y-2">
                                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Enable/Disable Specific Tabs</p>
                                {subTabs.map(tab => {
                                    const isEnabled = enabledTabs.includes(tab.id);
                                    return (
                                        <button
                                            key={tab.id}
                                            onClick={() => modalSystem === 'sales' ? handleToggleSalesTab(tab.id) : handleToggleSubTab(modalSystem, tab.id)}
                                            className={`w-full flex items-center justify-between p-4 rounded-2xl border-2 transition-all duration-200 text-left ${isEnabled
                                                ? 'border-[#C4A052] bg-slate-50 text-slate-900 shadow-sm'
                                                : 'border-slate-100 bg-white text-slate-400 hover:border-slate-200 hover:text-slate-700'
                                                }`}
                                        >
                                            <span className="font-bold text-sm">{tab.label}</span>
                                            <div className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${isEnabled ? 'bg-[#0a0f1d] text-[#C4A052]' : 'bg-slate-100 border border-slate-200'}`}>
                                                {isEnabled && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {/* Actions panel */}
                        {hasActions && modalInnerTab === 'actions' && (
                            <div className="space-y-2">
                                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Configure Action-Level Access</p>
                                {systemActions.map(action => {
                                    const isEnabled = enabledActions.includes(action.id);
                                    return (
                                        <button
                                            key={action.id}
                                            onClick={() => handleToggleAction(modalSystem, action.id)}
                                            className={`w-full flex items-center justify-between p-4 rounded-2xl border-2 transition-all duration-200 text-left ${isEnabled
                                                ? 'border-[#C4A052] bg-[#C4A052]/10 text-[#0a0f1d]'
                                                : 'border-slate-100 bg-white text-slate-400 hover:border-slate-200 hover:text-slate-700'
                                                }`}
                                        >
                                            <span className="font-bold text-sm flex items-center gap-2.5">
                                                <span className="text-lg bg-white p-1 rounded shadow-sm border border-slate-100">{action.icon}</span>
                                                {action.label}
                                            </span>
                                            <div className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${isEnabled ? 'bg-[#0a0f1d] text-[#C4A052]' : 'bg-slate-100 border border-slate-200'}`}>
                                                {isEnabled && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <div className="p-6 bg-slate-50 border-t border-slate-100 flex justify-end">
                        <button
                            onClick={() => { setModalSystem(null); setModalInnerTab('tabs'); }}
                            className="px-8 py-3 bg-[#0a0f1d] text-[#C4A052] rounded-xl font-bold hover:bg-[#151c33] transition-all shadow-lg active:scale-95 text-sm uppercase tracking-wider"
                        >
                            Confirm Settings
                        </button>
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className="max-w-[1600px] mx-auto p-4 md:p-6 animate-in fade-in duration-500">
            {/* portal to <body>: the tab's enter animation makes its own stacking context, which kept the
                overlay and its blur behind the sidebar */}
            {typeof document !== 'undefined' && createPortal(renderSubTabModal(), document.body)}

            {/* Top bar */}
            <div className="mb-6">
                <AdminHeader
                    icon={view === 'users' ? Shield : Users}
                    title={view === 'users' ? 'Admin Control' : selectedUser?.name}
                    subtitle={view === 'users' ? `${users.length} user${users.length === 1 ? '' : 's'}` : 'Module access and permissions'}
                    leading={view === 'modules' && selectedUser && (
                        <button
                            onClick={backToUsers}
                            className="p-3 bg-white/10 text-white/70 hover:text-white hover:bg-white/20 rounded-2xl transition-all shrink-0"
                            title="Back to users"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                    )}
                >
                    <div className="relative flex-1 sm:min-w-[280px]">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
                        <SearchInput
                            key={view}
                            type="text"
                            placeholder={view === 'users' ? 'Search users...' : 'Search modules...'}
                            className={HEADER_INPUT}
                            value={view === 'users' ? search : systemSearch}
                            onSearch={view === 'users' ? setSearch : setSystemSearch}
                        />
                    </div>
                    {view === 'modules' && selectedUser && (
                        <button onClick={handleSave} disabled={saving} title="Save changes" className={HEADER_BUTTON}>
                            {saving ? (
                                <div className="w-4 h-4 border-2 border-[#0a0f1d]/20 border-t-[#0a0f1d] rounded-full animate-spin" />
                            ) : (
                                <Save className="w-4 h-4" />
                            )}
                            Save
                        </button>
                    )}
                </AdminHeader>

                {message.text && view === 'modules' && (
                    <div className={`mt-4 p-4 rounded-2xl flex items-center gap-3 animate-in slide-in-from-top duration-300 ${message.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-100'
                            : 'bg-rose-50 text-rose-800 border border-rose-100'
                        }`}>
                        {message.type === 'success' ? (
                            <div className="bg-emerald-500 text-white p-1 rounded-lg"><Check className="w-4 h-4 stroke-[3]" /></div>
                        ) : (
                            <div className="bg-rose-500 text-white p-1 rounded-lg"><AlertCircle className="w-4 h-4 stroke-[3]" /></div>
                        )}
                        <span className="font-bold text-sm">{message.text}</span>
                    </div>
                )}
            </div>

            {/* By User — users grid */}
            {view === 'users' && (
                filteredUsers.length === 0 ? (
                    <div className="bg-white rounded-3xl border border-slate-200/60 p-12">
                        <NoData title="No users found" />
                    </div>
                ) : (
                    <div className={CARD_GRID}>
                        {filteredUsers.map((user) => (
                            <button
                                key={user.name}
                                onClick={() => openUserModules(user)}
                                className="group bg-white rounded-3xl border-2 border-slate-100 hover:border-[#C4A052] hover:shadow-lg p-5 text-left transition-all duration-200 flex flex-col min-h-[180px]"
                            >
                                <div className="w-14 h-14 rounded-2xl bg-[#0a0f1d] text-[#C4A052] flex items-center justify-center font-black text-lg shadow-md mb-4">
                                    {getUserInitials(user.name)}
                                </div>
                                <h3 className="font-black text-slate-900 text-sm leading-snug line-clamp-2 group-hover:text-slate-950">
                                    {user.name}
                                </h3>
                                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-1">
                                    {isAdminRole(user) ? 'Admin' : 'System User'}
                                </p>
                                <div className="mt-auto pt-4 flex items-center justify-between">
                                    <span className="text-[10px] font-black text-slate-500 bg-slate-100 px-2 py-1 rounded-md uppercase tracking-wider">
                                        {getEnabledSystemsCount(user.role)} / {MODULE_CARDS.length} Modules
                                    </span>
                                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-900 group-hover:translate-x-0.5 transition-all" />
                                </div>
                            </button>
                        ))}
                    </div>
                )
            )}

            {/* By User — modules grid */}
            {view === 'modules' && selectedUser && (
                filteredSystems.length === 0 ? (
                    <div className="bg-white rounded-3xl border border-slate-200/60 p-12">
                        <NoData title="No modules found" />
                    </div>
                ) : (
                    <>
                        <div className="flex items-center justify-between gap-3 mb-4 px-1">
                            <div className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase tracking-widest min-w-0">
                                <Sparkles className="w-3.5 h-3.5 text-[#C4A052] shrink-0" />
                                <span className="truncate">{filteredSystems.length} modules · toggle access · click card to configure tabs</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={handleEnableAllSystems}
                                    title="Enable all modules"
                                    className="p-2.5 bg-[#0a0f1d] text-[#C4A052] hover:bg-[#151c33] border border-[#0a0f1d] rounded-xl transition-all"
                                >
                                    <CheckCheck className="w-4 h-4" />
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDisableAllSystems}
                                    title="Disable all modules"
                                    className="p-2.5 bg-white text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 rounded-xl transition-all"
                                >
                                    <Ban className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                        <div className={CARD_GRID}>
                            {filteredSystems.map((system) => {
                                const permissions = parsePermissions(selectedUser.role);
                                const isEnabled = isModuleOn(permissions, system.id);
                                const hasSubTabs = !!SYSTEM_SUBTABS[system.id];
                                const subTabs = system.id === 'sales' ? SALES_CARD_TABS : SYSTEM_SUBTABS[system.id] || [];
                                const subTabIds = subTabs.map(t => t.id);
                                const enabledTabsCount = system.id === 'sales'
                                    ? enabledSalesCardTabs(permissions).length
                                    : subTabs.length > 0
                                    ? (permissions[system.id] !== undefined
                                        ? permissions[system.id].filter((id: string) => subTabIds.includes(id)).length
                                        : subTabs.length)
                                    : 0;

                                return (
                                    <div
                                        key={system.id}
                                        onClick={() => {
                                            if (isEnabled && hasSubTabs) setModalSystem(system.id);
                                        }}
                                        className={`rounded-3xl border-2 p-4 transition-all duration-200 flex flex-col min-h-[170px] ${isEnabled
                                                ? 'border-slate-200 bg-white hover:border-[#C4A052] hover:shadow-md'
                                                : 'border-slate-100 bg-slate-50/70 opacity-75'
                                            } ${isEnabled && hasSubTabs ? 'cursor-pointer' : ''}`}
                                    >
                                        <div className="flex items-start justify-between gap-2 mb-3">
                                            <div className="w-11 h-11 rounded-xl bg-slate-50 flex items-center justify-center border border-slate-100 shrink-0">
                                                {getSystemIcon(system.id)}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleToggleSystem(system.id);
                                                }}
                                                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all shrink-0 ${isEnabled
                                                        ? 'bg-[#0a0f1d] text-[#C4A052] shadow-md'
                                                        : 'bg-white border-2 border-slate-200 text-transparent hover:border-slate-400'
                                                    }`}
                                                title={isEnabled ? 'Disable module' : 'Enable module'}
                                            >
                                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                                            </button>
                                        </div>

                                        <h4 className={`font-black text-sm leading-snug line-clamp-2 ${isEnabled ? 'text-slate-900' : 'text-slate-400'}`}>
                                            {system.label}
                                        </h4>
                                        <p className={`text-[10px] font-bold uppercase tracking-wider mt-1 ${isEnabled ? 'text-[#8a6d2f]' : 'text-slate-400'}`}>
                                            {isEnabled ? 'Available' : 'Blocked'}
                                        </p>

                                        <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                                            {system.id === 'value-chain' && isEnabled ? (
                                                <label
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="w-full flex items-center justify-between gap-2"
                                                    title="The costs this user sees are lower by this %. Empty = real costs. Admins always see the real costs."
                                                >
                                                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Cost −%</span>
                                                    <span className="relative">
                                                        <input
                                                            key={`${selectedUser.name}-${permissions[VALUE_CHAIN_COST_KEY] ?? ''}`}
                                                            defaultValue={permissions[VALUE_CHAIN_COST_KEY] ?? ''}
                                                            inputMode="decimal"
                                                            placeholder="0"
                                                            onBlur={(e) => handleSetCostDiscount(e.target.value)}
                                                            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                                                            className={`w-20 h-8 pl-2 pr-6 rounded-lg border text-sm font-black text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C4A052]/30 ${
                                                                permissions[VALUE_CHAIN_COST_KEY] ? 'border-[#C4A052] bg-[#C4A052]/10 text-[#8a6d2f]' : 'border-slate-200 text-slate-700'
                                                            }`}
                                                        />
                                                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">%</span>
                                                    </span>
                                                </label>
                                            ) : hasSubTabs ? (
                                                <>
                                                    <span className="text-[10px] font-black text-slate-400 bg-slate-100 px-2 py-0.5 rounded-md uppercase tracking-wider">
                                                        {enabledTabsCount}/{subTabs.length} tabs
                                                    </span>
                                                    {isEnabled && (
                                                        <span className="text-[10px] font-black text-slate-900 uppercase tracking-wider flex items-center gap-0.5">
                                                            Configure <ChevronRight className="w-3 h-3" />
                                                        </span>
                                                    )}
                                                </>
                                            ) : (
                                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                                                    No sub-tabs
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </>
                )
            )}

        </div>
    );
}
