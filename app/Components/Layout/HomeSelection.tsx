'use client';

import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import {
  ArrowLeft,
  ArrowRight,
  LogOut,
  Search,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import './HomeSelection.css';

interface HomeSelectionProps {
  currentUser?: any;
  onLogout: () => void;
}

type CardColor =
  | 'blue' | 'green' | 'red' | 'yellow' | 'purple' | 'pink'
  | 'indigo' | 'orange' | 'teal' | 'cyan' | 'emerald' | 'sky' | 'violet';

interface SystemItem {
  id: string;
  title: string;
  path: string;
  color: CardColor;
}

/**
 * Main cards that hold related modules. Click a group → its modules open inside the home screen.
 * To move a module: change which group's `modules` list holds its id. A module in no group stays a normal card.
 * A group is shown only when the user may open at least one of its modules.
 */
interface SystemGroup {
  id: string;
  title: string;
  color: CardColor;
  modules: string[]; // ids from ALL_SYSTEMS
}

// Step 1 of the grouping: only Money Control for now (the other modules stay normal cards).
// Next groups: move them from GROUPS_DRAFT below into GROUPS.
const GROUPS: SystemGroup[] = [
  { id: 'money-control', title: 'Money Control', color: 'teal', modules: ['expected-cash', 'petty-cash', 'transfer-requests', 'vouchers'] },
  { id: 'inventory-control', title: 'Inventory Control', color: 'blue', modules: ['inventory-item-code', 'inventory-counting', 'inventory-scrap', 'inventory-transfer', 'value-chain'] },
  { id: 'customers-suppliers', title: 'Customers & Suppliers', color: 'red', modules: ['customers-analysis', 'customer-profile', 'suppliers-analysis', 'collections-analysis', 'lpo-management', 'customers-discounts'] },
  { id: 'sales-control', title: 'Sales Control', color: 'emerald', modules: ['sales-analysis', 'financial-categories'] },
  { id: 'data-control', title: 'Data Control', color: 'sky', modules: ['database', 'data-update'] },
  { id: 'debit-credit', title: 'Debit & Credit', color: 'indigo', modules: ['debit-notes', 'credit-notes'] },
  { id: 'hr-staff', title: 'HR - Staff', color: 'yellow', modules: ['staff-advances', 'staff-entitlements'] },
  { id: 'mind-control', title: 'Mind Control', color: 'purple', modules: ['notes', 'todo-list'] },
];

const GROUPS_DRAFT: SystemGroup[] = [
  { id: 'customers', title: 'Customers', color: 'red', modules: ['salesperson-analysis'] },
  { id: 'analysis', title: 'Analysis & Reports', color: 'violet', modules: ['sales', 'reports', 'analytic-allocation', 'financial-reports', 'roi'] },
  { id: 'data', title: 'Data & Tools', color: 'sky', modules: ['mail-center'] },
];

void GROUPS_DRAFT; // kept for later

const OPEN_GROUP_KEY = 'homeOpenGroup';

interface SystemCardProps {
  title: string;
  /** small line under the title (a group shows how many modules it holds) */
  subtitle?: string;
  onClick: () => void;
  color: CardColor;
  delay?: number;
}

const COLOR_MAP: Record<CardColor, { stripe: string; boxBorder: string }> = {
  blue:    { stripe: 'bg-blue-500',    boxBorder: 'border-blue-300/70' },
  green:   { stripe: 'bg-emerald-500', boxBorder: 'border-emerald-300/70' },
  red:     { stripe: 'bg-red-500',     boxBorder: 'border-red-300/70' },
  yellow:  { stripe: 'bg-amber-500',   boxBorder: 'border-amber-300/70' },
  purple:  { stripe: 'bg-purple-500',  boxBorder: 'border-purple-300/70' },
  pink:    { stripe: 'bg-pink-500',    boxBorder: 'border-pink-300/70' },
  indigo:  { stripe: 'bg-indigo-500',  boxBorder: 'border-indigo-300/70' },
  orange:  { stripe: 'bg-orange-500',  boxBorder: 'border-orange-300/70' },
  teal:    { stripe: 'bg-teal-500',    boxBorder: 'border-teal-300/70' },
  cyan:    { stripe: 'bg-cyan-500',    boxBorder: 'border-cyan-300/70' },
  emerald: { stripe: 'bg-emerald-500', boxBorder: 'border-emerald-300/70' },
  sky:     { stripe: 'bg-sky-500',     boxBorder: 'border-sky-300/70' },
  violet:  { stripe: 'bg-violet-500',  boxBorder: 'border-violet-300/70' },
};

function getModuleLetter(title: string): string {
  const cleaned = title.replace(/['']/g, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return words[0].charAt(0).toUpperCase();
}

function SystemCard({ title, subtitle, onClick, color, delay = 0 }: SystemCardProps) {
  const styles = COLOR_MAP[color] ?? COLOR_MAP.blue;
  const letter = getModuleLetter(title);

  return (
    <button
      type="button"
      onClick={onClick}
      className="
        group relative w-full text-left overflow-hidden rounded-2xl
        home-card p-4 sm:p-5 min-h-[120px] sm:min-h-[132px]
        animate-in fade-in slide-in-from-bottom-3 fill-mode-backwards
      "
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className={`absolute left-0 top-4 bottom-4 w-1 rounded-r-full ${styles.stripe} opacity-80`} />

      <div className="flex flex-col h-full justify-between pl-3 relative z-10">
        <div className="flex items-start justify-between gap-2">
          <div
            className={`
              home-letter-box w-11 h-11 sm:w-12 sm:h-12 rounded-lg flex items-center justify-center
              bg-white/90 border-2 transition-transform duration-300 group-hover:scale-105
              ${styles.boxBorder}
            `}
          >
            <span className="home-letter-mark text-[24px] sm:text-[28px]">
              {letter}
            </span>
          </div>

          <div className="w-7 h-7 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-300">
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600" />
          </div>
        </div>

        <h3 className="text-[13px] sm:text-[15px] font-bold text-slate-800 leading-snug tracking-tight group-hover:text-slate-900 line-clamp-2 mt-3">
          {title}
        </h3>
        {subtitle && <p className="text-[11px] font-semibold text-slate-400 mt-1">{subtitle}</p>}
      </div>
    </button>
  );
}

export default function HomeSelection({ currentUser, onLogout }: HomeSelectionProps) {
  const [search, setSearch] = useState('');
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);

  // coming back from a module (Back Home) lands in the same group
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(OPEN_GROUP_KEY);
      if (saved && GROUPS.some((g) => g.id === saved)) setOpenGroupId(saved);
    } catch {
      // ignore
    }
  }, []);
  const openGroup = (id: string | null) => {
    setOpenGroupId(id);
    try {
      if (id) sessionStorage.setItem(OPEN_GROUP_KEY, id);
      else sessionStorage.removeItem(OPEN_GROUP_KEY);
    } catch {
      // ignore
    }
  };

  const nav = (path: string) => () => { window.location.href = path; };

  const isSystemAllowed = (systemId: string) => {
    if (isAdminRole(currentUser)) return true;
    // admin of this module (Admin → Module Admins); some home cards use another id
    const adminOf = currentUser?.moduleAdmins || {};
    const aliases: Record<string, string[]> = {
      vouchers: ['cash-receipt', 'cash-handover'],
      'cash-handling': ['cash-receipt', 'cash-handover'],
      'customers-analysis': ['debit'],
      'sales-analysis': ['sales'],
    };
    if ([systemId, ...(aliases[systemId] || [])].some((id) => adminOf[id])) return true;

    try {
      const roleStr = currentUser?.role || '';
      if (!roleStr) return true;

      const perms = JSON.parse(roleStr);
      if (perms.systems) {
        if (systemId === 'vouchers' || systemId === 'cash-handling') {
          return perms.systems.includes('cash-receipt') || 
                 perms.systems.includes('cash-handover') || 
                 perms.systems.includes('cash-handling') ||
                 perms.systems.includes('vouchers');
        }
        if (systemId === 'sales-analysis') {
          return perms.systems.includes('sales') || perms.systems.includes('sales-analysis');
        }
        if (systemId === 'customers-analysis') {
          // Admin Control grants this module as 'debit'
          return perms.systems.includes('debit') || perms.systems.includes('customers-analysis');
        }
        return perms.systems.includes(systemId);
      }
    } catch {
      // full access by default
    }
    return true;
  };

  const ALL_SYSTEMS: SystemItem[] = [
    { id: 'vouchers', title: 'Vouchers', path: '/Vouchers', color: 'teal' },
    { id: 'documents-tracking', title: 'Documents Tracking', path: '/DocumentsTracking', color: 'orange' },
    { id: 'customers-analysis', title: 'Customers Analysis', path: '/CustomersAnalysis', color: 'red' },
    { id: 'suppliers-analysis', title: 'Suppliers Analysis', path: '/SuppliersAnalysis', color: 'orange' },
    { id: 'collections-analysis', title: 'Collections Analysis', path: '/CollectionsAnalysis', color: 'emerald' },
    { id: 'expected-cash', title: 'Cash Flow', path: '/CashFlow', color: 'teal' },
    { id: 'salesperson-analysis', title: 'Salesperson Analysis', path: '/SalespersonAnalysis', color: 'violet' },
    { id: 'customer-profile', title: 'Customer Profile', path: '/CustomerProfile', color: 'red' },
    { id: 'roi', title: 'ROI', path: '/ROI', color: 'emerald' },
    { id: 'financial-reports', title: 'Financial Reports', path: '/FinancialReports', color: 'pink' },
    { id: 'value-chain', title: 'Value Chain', path: '/ValueChain', color: 'yellow' },

    { id: 'inventory-item-code', title: 'Inventory Item Code', path: '/InventoryItemCode', color: 'blue' },
    { id: 'inventory-counting', title: 'Inventory Counting', path: '/InventoryCounting', color: 'blue' },
    { id: 'inventory-scrap', title: 'Inventory Scrap', path: '/InventoryScrap', color: 'orange' },
    { id: 'inventory-transfer', title: 'Inventory Transfer', path: '/InventoryTransfer', color: 'orange' },
    { id: 'purchase-price-tracking', title: 'Purchase Price Tracking', path: '/PurchasePriceTracking', color: 'yellow' },
    { id: 'sales-analysis', title: 'Sales Analysis', path: '/SalesAnalysis', color: 'emerald' },
    { id: 'financial-categories', title: 'Financial Sales', path: '/FinancialSales', color: 'emerald' },
    { id: 'lpo-management', title: 'Invoices Tracking', path: '/InvoicesTracking', color: 'yellow' },
    { id: 'database', title: 'Database', path: '/DataBase', color: 'sky' },
    { id: 'data-update', title: 'Data Update', path: '/DataUpdate', color: 'sky' },
    { id: 'mail-center', title: 'Mail Center', path: '/MailCenter', color: 'indigo' },
    { id: 'customers-discounts', title: 'Customers Discounts', path: '/CustomersDiscounts', color: 'yellow' },
    { id: 'transfer-requests', title: 'Transfer Requests', path: '/TransferRequests', color: 'emerald' },
    { id: 'petty-cash', title: 'Petty Cash', path: '/PettyCash', color: 'teal' },
    { id: 'debit-notes', title: 'Debit Notes', path: '/DebitNotes', color: 'indigo' },
    { id: 'staff-advances', title: 'Staff Advances', path: '/StaffAdvances', color: 'yellow' },
    { id: 'staff-entitlements', title: 'Staff Entitlements', path: '/StaffEntitlements', color: 'yellow' },
    { id: 'notes', title: 'Notes', path: '/Notes', color: 'purple' },
    { id: 'credit-notes', title: 'Credit Notes', path: '/CreditNotes', color: 'emerald' },
    { id: 'analytic-allocation', title: 'Analytic Allocation', path: '/AnalyticAllocation', color: 'yellow' },
    { id: 'forms', title: 'Forms', path: '/Forms', color: 'violet' },
    { id: 'templates', title: 'Templates', path: '/Templates', color: 'cyan' },
    { id: 'reports', title: 'Reports', path: '/Reports', color: 'sky' },
    { id: 'todo-list', title: 'To Do List', path: '/ToDoList', color: 'emerald' },
  ];

  const allowedSystems = useMemo(
    () => ALL_SYSTEMS.filter(sys => isSystemAllowed(sys.id)).sort((a, b) => a.title.localeCompare(b.title)),
    [currentUser]
  );

  const filteredSystems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allowedSystems;
    return allowedSystems.filter(sys => sys.title.toLowerCase().includes(q));
  }, [allowedSystems, search]);

  // main view: a card per group (that has an allowed module) + the modules that are in no group
  const groupedIds = useMemo(() => new Set(GROUPS.flatMap((g) => g.modules)), []);
  const visibleGroups = useMemo(
    () =>
      GROUPS.map((g) => ({ ...g, items: allowedSystems.filter((s) => g.modules.includes(s.id)) }))
        .filter((g) => g.items.length > 0)
        .sort((a, b) => a.title.localeCompare(b.title)),
    [allowedSystems],
  );
  const looseSystems = useMemo(() => allowedSystems.filter((s) => !groupedIds.has(s.id)), [allowedSystems, groupedIds]);
  // the group cards and the loose modules together, in one alphabetical order
  const mainCards = useMemo(
    () =>
      [
        ...visibleGroups.map((g) => ({ kind: 'group' as const, title: g.title, group: g })),
        ...looseSystems.map((sys) => ({ kind: 'sys' as const, title: sys.title, sys })),
      ].sort((a, b) => a.title.localeCompare(b.title)),
    [visibleGroups, looseSystems],
  );
  const currentGroup = visibleGroups.find((g) => g.id === openGroupId) || null;
  const searching = !!search.trim();

  const showAdmin = isAdminRole(currentUser);
  const adminMatches = !search.trim() || 'admin'.includes(search.trim().toLowerCase());

  return (
    <div className="home-scene min-h-screen relative overflow-x-hidden" dir="ltr">
      <div className="home-aurora" />

      <div className="relative z-10 max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <header className="home-enter pt-6 sm:pt-8 pb-6">
          <div className="home-header rounded-2xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center flex-wrap gap-3 sm:gap-4">
              <div className="relative w-11 h-11 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center justify-center shrink-0">
                <span className="text-sm font-black bg-gradient-to-br from-[#f5e6a8] via-[#d4af37] to-[#a8861e] bg-clip-text text-transparent">
                  BHS
                </span>
                <div className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center">
                  <Sparkles className="w-2 h-2 text-white" />
                </div>
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight leading-none">
                  BHS Analysis
                </h1>
              </div>
              <div className="relative ml-1 sm:ml-4 w-44 sm:w-72">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search modules..."
                  className="home-search w-full h-10 pl-10 pr-3 rounded-xl text-sm font-medium text-slate-800 placeholder-slate-400"
                />
              </div>
              <p className="hidden md:block text-xs text-slate-400 font-medium whitespace-nowrap">
                {searching
                  ? `${filteredSystems.length + (showAdmin && adminMatches ? 1 : 0)} modules found`
                  : `${allowedSystems.length + (showAdmin ? 1 : 0)} modules available`}
              </p>
            </div>

            {currentUser && (
              <div className="flex items-center gap-2 sm:gap-3 self-end sm:self-auto">
                <div className="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 bg-slate-50 rounded-full border border-slate-100">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#d4af37] to-[#a8861e] text-white flex items-center justify-center font-bold text-sm shadow-sm">
                    {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : 'U'}
                  </div>
                  <span className="text-sm font-semibold text-slate-800 max-w-[140px] sm:max-w-none truncate">
                    {currentUser.name || 'User'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="group p-2.5 bg-slate-50 text-slate-400 rounded-xl hover:bg-red-50 hover:text-red-600 transition-all border border-slate-100 hover:border-red-100"
                  title="Log Out"
                >
                  <LogOut className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
                </button>
              </div>
            )}
          </div>
        </header>

        {/* inside a group: back button + its modules */}
        {!searching && currentGroup && (
          <div className="home-enter mb-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => openGroup(null)}
              className="h-10 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 text-sm font-bold flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <ArrowLeft className="w-4 h-4" /> All modules
            </button>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">{currentGroup.title}</h2>
            <span className="text-xs font-semibold text-slate-400">{currentGroup.items.length} modules</span>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
          {searching ? (
            <>
              {showAdmin && adminMatches && <SystemCard title="Admin" onClick={nav('/Admin')} color="indigo" delay={50} />}
              {filteredSystems.map((sys, index) => (
                <SystemCard key={sys.id} title={sys.title} onClick={nav(sys.path)} color={sys.color} delay={80 + index * 30} />
              ))}
            </>
          ) : currentGroup ? (
            currentGroup.items.map((sys, index) => (
              <SystemCard key={sys.id} title={sys.title} onClick={nav(sys.path)} color={sys.color} delay={index * 30} />
            ))
          ) : (
            <>
              {showAdmin && <SystemCard title="Admin" onClick={nav('/Admin')} color="indigo" delay={50} />}
              {mainCards.map((c, index) =>
                c.kind === 'group' ? (
                  <SystemCard
                    key={c.group.id}
                    title={c.group.title}
                    subtitle={`${c.group.items.length} module${c.group.items.length === 1 ? '' : 's'}`}
                    onClick={() => openGroup(c.group.id)}
                    color={c.group.color}
                    delay={80 + index * 30}
                  />
                ) : (
                  <SystemCard key={c.sys.id} title={c.sys.title} onClick={nav(c.sys.path)} color={c.sys.color} delay={80 + index * 30} />
                ),
              )}
            </>
          )}
        </div>

        {filteredSystems.length === 0 && !(showAdmin && adminMatches) && (
          <div className="text-center py-20">
            <p className="text-slate-500 font-medium">No modules match your search</p>
          </div>
        )}
      </div>
    </div>
  );
}
