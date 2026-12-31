'use client';
import { useState, type ReactNode } from 'react';
import {
  Activity, Archive, ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpDown, ArrowUpRight, Award, Banknote, BarChart3, Briefcase,
  Building2, Calculator, Calendar, CalendarClock, CalendarDays, ChevronRight,
  CreditCard, DollarSign, FileMinus, FilePlus2, FileSpreadsheet, FileText, Gauge, HandCoins,
  History, Layers, LayoutGrid, LayoutList, LayoutTemplate, LineChart, List, ListChecks,
  ListOrdered, Mail, MapPinned, Package, PenLine, PenSquare, Percent, PieChart, Plus, PlusCircle,
  ReceiptText, Scale, Send, Settings, Shield, ShieldCheck, ShoppingCart, Sparkles,
  Smartphone, Split, Table2, Tag, Tags, TrendingUp, Truck, Upload, UserMinus, UserRound, Users,
  Wallet, X, type LucideIcon,
} from 'lucide-react';
import { SidebarFooter, SidebarCollapseButton, SidebarFilterButton, SidebarRefreshButton } from './SidebarFooter';

/** One entry of a module sidebar. */
export type ModuleSidebarTab<Id extends string = string> = {
  id: Id;
  label: string;
  icon: LucideIcon;
};

type ModuleSidebarEntry = {
  /** module name under the gold icon */
  title: string;
  /** the small line under the title */
  subtitle?: string;
  icon: LucideIcon;
  tabs: ModuleSidebarTab[];
};

/**
 * Every module's sidebar in one place: its name, its icon and its tabs.
 * A module's page only says which one it is — the look lives in this file.
 */
export const SIDEBAR_MODULES = {
  'analytic-allocation': {
    title: 'Analytic Allocation',
    subtitle: 'People · Accounts · Archive',
    icon: PieChart,
    tabs: [
      { id: 'allocate', label: 'Allocate', icon: Calculator },
      { id: 'expenses', label: 'Expenses', icon: Wallet },
      { id: 'accounts', label: 'Analytic Accounts', icon: Tags },
      { id: 'projects', label: 'Projects', icon: Briefcase },
      { id: 'people', label: 'People', icon: Users },
      { id: 'archive', label: 'Archive', icon: Archive },
    ],
  },
  'credit-notes': {
    title: 'Credit Notes',
    subtitle: 'Al Ain → Dubai FMCG',
    icon: FileMinus,
    tabs: [
      { id: 'new', label: 'New Credit Note', icon: FilePlus2 },
      { id: 'notes', label: 'Credit Notes', icon: ListOrdered },
      { id: 'intercompany', label: 'Intercompany Reconcile', icon: ArrowLeftRight },
    ],
  },
  'debit-notes': {
    title: 'Debit Notes',
    subtitle: 'Al Marai Trading → Sole Prop.',
    icon: FileMinus,
    tabs: [
      { id: 'new', label: 'New Debit Note', icon: FilePlus2 },
      { id: 'notes', label: 'Debit Notes', icon: ListOrdered },
      { id: 'intercompany', label: 'Intercompany Reconcile', icon: ArrowLeftRight },
    ],
  },
  'employee-charge': {
    title: 'Employee Charge',
    subtitle: 'Forms',
    icon: UserMinus,
    tabs: [
      { id: 'new', label: 'New Charge', icon: FilePlus2 },
      { id: 'records', label: 'Charges', icon: ListOrdered },
    ],
  },
  forms: {
    // the shared forms shell passes its own title and icon
    title: 'Form',
    subtitle: 'Forms',
    icon: LayoutGrid,
    tabs: [
      { id: 'new', label: 'New', icon: FilePlus2 },
      { id: 'archive', label: 'Archive', icon: Archive },
      { id: 'analysis', label: 'Analysis', icon: BarChart3 },
    ],
  },
  'mail-center': {
    title: 'Mail Center',
    icon: Mail,
    tabs: [
      { id: 'compose', label: 'Compose', icon: PenSquare },
      { id: 'statements', label: 'Customer Statement', icon: FileSpreadsheet },
      { id: 'rebates', label: 'Tax Rebate', icon: Percent },
      { id: 'supplier-requests', label: 'Supplier Statement', icon: Truck },
      { id: 'templates', label: 'Templates', icon: LayoutTemplate },
      { id: 'sent', label: 'Sent', icon: Send },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
  'petty-cash': {
    title: 'Petty Cash',
    subtitle: 'Employees Petty Cash',
    icon: Wallet,
    tabs: [
      { id: 'new', label: 'New Petty Cash', icon: FilePlus2 },
      { id: 'records', label: 'My Petty Cash', icon: LayoutGrid },
      { id: 'analytics', label: 'Analytics', icon: PieChart },
      { id: 'analysis', label: 'Analysis', icon: BarChart3 },
      { id: 'accounts', label: 'Accounts', icon: Layers },
      { id: 'beneficiaries', label: 'Beneficiaries', icon: Users },
    ],
  },
  'transfer-requests': {
    title: 'Transfer Requests',
    subtitle: 'Internal · Al Ain ↔ Dubai',
    icon: Banknote,
    tabs: [
      { id: 'new', label: 'New Request', icon: FilePlus2 },
      { id: 'requests', label: 'Requests', icon: ListOrdered },
      { id: 'beneficiaries', label: 'Beneficiaries & Banks', icon: Users },
    ],
  },
  admin: {
    title: 'Admin',
    icon: LayoutGrid,
    tabs: [
      { id: 'users', label: 'Users', icon: Users },
      { id: 'user-activity', label: 'User Activity', icon: Activity },
      { id: 'admin-control', label: 'Admin Control', icon: Shield },
      { id: 'module-admins', label: 'Module Admins', icon: ShieldCheck },
      { id: 'area-managers', label: 'Area Managers', icon: MapPinned },
      { id: 'signatories', label: 'Signatories', icon: PenLine },
      { id: 'app-versions', label: 'App Versions', icon: Smartphone },
    ],
  },
  reports: {
    title: 'Reports',
    icon: FileSpreadsheet,
    tabs: [
      { id: 'reports', label: 'Reports', icon: LayoutGrid },
      { id: 'scheduled', label: 'Scheduled Reports', icon: CalendarClock },
      { id: 'log', label: 'Send Log', icon: History },
    ],
  },
  'todo-list': {
    title: 'To Do List',
    icon: ListChecks,
    tabs: [
      { id: 'add', label: 'Add Tasks', icon: PlusCircle },
      { id: 'tasks', label: 'Tasks', icon: ListChecks },
      { id: 'stats', label: 'Statistics', icon: BarChart3 },
    ],
  },
  vouchers: {
    title: 'Vouchers',
    icon: DollarSign,
    tabs: [
      { id: 'in', label: 'Cash In · استلام', icon: ArrowDownLeft },
      { id: 'out', label: 'Cash Out · تسليم', icon: ArrowUpRight },
      { id: 'saved', label: 'Vouchers Register', icon: List },
    ],
  },
  'staff-advances': {
    title: 'Staff Advances',
    subtitle: 'Charges, payments & balances',
    icon: HandCoins,
    tabs: [
      { id: 'entry', label: 'Entry', icon: Upload },
      { id: 'payments', label: 'Payments', icon: ReceiptText },
      { id: 'summary', label: 'Summary', icon: LayoutList },
    ],
  },
  'staff-entitlements': {
    title: 'Staff Entitlements',
    icon: Calculator,
    tabs: [
      { id: 'summary', label: 'Summary', icon: LayoutList },
      { id: 'accrual', label: 'Accrual', icon: Table2 },
      { id: 'employees', label: 'Employees', icon: Users },
    ],
  },
  roi: {
    title: 'ROI',
    icon: TrendingUp,
    tabs: [
      { id: 'overview', label: 'Overview', icon: Plus },
      { id: 'records', label: 'Records', icon: History },
      { id: 'salespersons', label: 'Salespersons', icon: Users },
      { id: 'customers', label: 'Customers', icon: UserRound },
      { id: 'months', label: 'Months', icon: CalendarDays },
    ],
  },
  'value-chain': {
    title: 'Value Chain',
    icon: Percent,
    tabs: [
      { id: 'products', label: 'Products', icon: Table2 },
      { id: 'multi', label: 'Multi Supplier', icon: Split },
      { id: 'suppliers', label: 'Suppliers', icon: Truck },
      { id: 'customers', label: 'Customers', icon: Users },
    ],
  },
  'salesperson-analysis': {
    title: 'Salesperson Analysis',
    icon: UserRound,
    tabs: [
      { id: 'sales', label: 'Sales', icon: ShoppingCart },
      { id: 'debit', label: 'Debit', icon: Wallet },
      { id: 'collections', label: 'Collections', icon: CreditCard },
      { id: 'quality', label: 'Collection Quality', icon: Gauge },
    ],
  },
  'customer-profile': {
    title: 'Customer Profile',
    icon: UserRound,
    tabs: [
      { id: 'sales', label: 'Sales', icon: ShoppingCart },
      { id: 'debit', label: 'Debit', icon: Wallet },
      { id: 'collections', label: 'Collections', icon: CreditCard },
      { id: 'quality', label: 'Collection Quality', icon: Gauge },
    ],
  },
  'purchase-price': {
    title: 'Purchase Price',
    icon: TrendingUp,
    tabs: [
      { id: 'product-history', label: 'Product History', icon: LineChart },
      { id: 'price-changes', label: 'Price Changes', icon: ArrowUpDown },
      { id: 'supplier-history', label: 'Supplier History', icon: Building2 },
      { id: 'supplier-comparison', label: 'Supplier Comparison', icon: Users },
      { id: 'reports', label: 'Excel Reports', icon: FileSpreadsheet },
    ],
  },
  'customers-discounts': {
    title: 'Discounts',
    icon: ShieldCheck,
    tabs: [
      { id: 'grid', label: 'Customers List', icon: Users },
      { id: 'breakdown', label: 'Breakdown', icon: Table2 },
      { id: 'months', label: 'Monthly Overview', icon: Calendar },
      { id: 'stats', label: 'Statistics', icon: BarChart3 },
      { id: 'values', label: 'Values', icon: Calculator },
    ],
  },
  'sales-analysis': {
    title: 'Sales Analysis',
    icon: BarChart3,
    tabs: [
      // fincat-* = financial tabs (SalesAnalysis/Financial/finTabs.ts), each under the sales tab it relates to
      { id: 'sales-overview', label: 'Overview', icon: BarChart3 },
      { id: 'fincat-overview', label: 'Fin_Overview', icon: PieChart },
      { id: 'sales-top10', label: 'Top 10', icon: Award },
      { id: 'sales-customers', label: 'Customers', icon: Users },
      { id: 'fincat-customers', label: 'Fin_Customers', icon: Users },
      { id: 'fincat-salespersons', label: 'Fin_Salespersons', icon: UserRound },
      { id: 'sales-customer-groups', label: 'Class & Tags', icon: Layers },
      { id: 'sales-customers-comparison', label: 'Comparison', icon: Scale },
      { id: 'fincat-trends', label: 'Fin_Trends', icon: CalendarDays },
      { id: 'sales-daily-sales', label: 'Daily Sales', icon: Calendar },
      { id: 'sales-categories', label: 'Product Category', icon: Tag },
      { id: 'fincat-categories', label: 'Fin_Categories', icon: Layers },
      { id: 'fincat-profitability', label: 'Fin_Profitability', icon: TrendingUp },
      { id: 'sales-products', label: 'Products', icon: Package },
      { id: 'fincat-products', label: 'Fin_Products', icon: Package },
      { id: 'fincat-leakage', label: 'Fin_Free Goods & Returns', icon: Percent },
      { id: 'sales-new-listings', label: 'New Listings', icon: Sparkles },
      { id: 'sales-download-form', label: 'Stock Report', icon: FileText },
    ],
  },
} satisfies Record<string, ModuleSidebarEntry>;

export type SidebarModuleKey = keyof typeof SIDEBAR_MODULES;

interface ModuleSidebarProps<Id extends string> {
  /** which module this is — its name, icon and tabs come from SIDEBAR_MODULES */
  module: SidebarModuleKey;
  /** only for the shared forms shell: the form's own name and icon */
  title?: string;
  icon?: LucideIcon;
  /** the tab ids this user may see; all of them when left out */
  visibleTabs?: readonly Id[];
  activeTab: Id;
  onTabChange: (tab: Id) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onCloseMobile?: () => void;
  /** "Updated: …" above the footer */
  lastUpdated?: string | null;
  /** the refresh button — left out when there is nothing to refresh */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** show the refresh button even with no onRefresh (it then reloads the page data) */
  showRefresh?: boolean;
  /** the refresh button is shown but cannot be pressed (nothing picked yet) */
  refreshDisabled?: boolean;
  /** the module's own filter control (a button of its own), shown where the filters button sits */
  filterNode?: ReactNode;
  /** the filters button — left out when the open tab has no filters */
  onOpenFilters?: () => void;
  filtersActive?: boolean;
  filtersTitle?: string;
  /** a tab's name that depends on the user (e.g. All / My), by tab id */
  tabLabels?: Partial<Record<Id, string>>;
  /** the module's own extra footer buttons */
  footer?: ReactNode;
  /** anything the sidebar itself renders, such as its filters modal */
  children?: ReactNode;
}

/**
 * The one sidebar of the project: back home, the module brand, the tabs, the footer
 * and the tooltip of the collapsed state. Every module looks the same here.
 */
export default function ModuleSidebar<Id extends string>({
  module,
  title,
  icon,
  visibleTabs,
  activeTab,
  onTabChange,
  isCollapsed,
  onToggleCollapse,
  onCloseMobile,
  lastUpdated,
  onRefresh,
  refreshing,
  showRefresh,
  refreshDisabled,
  filterNode,
  onOpenFilters,
  filtersActive = false,
  filtersTitle,
  tabLabels,
  footer,
  children,
}: ModuleSidebarProps<Id>) {
  const [hoveredTab, setHoveredTab] = useState<{ label: string; top: number } | null>(null);

  const entry: ModuleSidebarEntry = SIDEBAR_MODULES[module];
  const BrandIcon = icon ?? entry.icon;
  const brandTitle = title ?? entry.title;
  const tabs = visibleTabs
    ? entry.tabs.filter((tab) => (visibleTabs as readonly string[]).includes(tab.id))
    : entry.tabs;
  const labelOf = (tab: { id: string; label: string }) => (tabLabels as Record<string, string> | undefined)?.[tab.id] ?? tab.label;

  return (
    <div className="flex flex-col h-full bg-white text-slate-800 border-r border-slate-200">
      {onCloseMobile && (
        <button
          onClick={onCloseMobile}
          className="absolute right-4 top-4 p-2 text-slate-400 hover:text-slate-800 lg:hidden"
          title="Close Sidebar"
        >
          <X className="w-6 h-6" />
        </button>
      )}

      <div className={`px-4 ${isCollapsed ? 'px-2' : 'px-6'} pt-6 pb-2 shrink-0 transition-all duration-300`}>
        <button
          onClick={() => {
            window.location.href = '/';
          }}
          className={`flex items-center justify-center ${isCollapsed ? 'gap-0' : 'gap-3'} py-2.5 text-[#B8860B] hover:text-[#D4AF37] transition-all duration-200 group w-full cursor-pointer bg-slate-50 rounded-xl border border-slate-100 hover:bg-slate-100`}
        >
          <ArrowLeft className="w-5 h-5 shrink-0 group-hover:-translate-x-1 transition-transform" />
          {!isCollapsed && (
            <span className="text-xs font-black uppercase tracking-[0.2em] whitespace-nowrap overflow-hidden transition-all duration-300">
              Back Home
            </span>
          )}
        </button>
      </div>

      <div
        className={`px-4 ${isCollapsed ? 'py-4' : 'pt-2 pb-6'} shrink-0 flex flex-col items-center justify-center transition-all duration-300 border-b border-slate-100`}
      >
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 bg-gradient-to-br from-[#D4AF37] to-[#B8860B] rounded-2xl flex items-center justify-center mb-3 shadow-lg shadow-[#D4AF37]/30 transition-all duration-300">
            <BrandIcon className="w-6 h-6 text-white" />
          </div>
          {!isCollapsed && (
            <div className="animate-in fade-in duration-300">
              <h2 className="text-lg font-bold tracking-tight text-slate-900">{brandTitle}</h2>
              {entry.subtitle && (
                <p className="text-[11px] font-semibold text-slate-400 tracking-wider mt-0.5">{entry.subtitle}</p>
              )}
            </div>
          )}
        </div>
      </div>

      <nav className="flex-1 mt-4 overflow-y-auto no-scrollbar px-3 space-y-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              onMouseEnter={(e) => {
                if (isCollapsed) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoveredTab({ label: labelOf(tab), top: rect.top + (rect.height / 2) - 12 });
                }
              }}
              onMouseLeave={() => setHoveredTab(null)}
              onClick={() => {
                onTabChange(tab.id as Id);
                if (onCloseMobile) onCloseMobile();
              }}
              className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'px-4'} py-3.5 rounded-xl transition-all duration-200 group relative ${
                isActive
                  ? 'bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-white shadow-lg shadow-[#D4AF37]/30 border-l-4 border-[#D4AF37] font-bold'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon
                className={`w-5 h-5 transition-colors shrink-0 ${isCollapsed ? '' : 'mr-3'} ${
                  isActive ? 'text-white' : 'group-hover:text-slate-800'
                }`}
              />
              {!isCollapsed && (
                <span className="text-sm tracking-wide whitespace-nowrap overflow-hidden text-left">{labelOf(tab)}</span>
              )}
              {!isCollapsed && isActive && (
                <ChevronRight className="w-4 h-4 ml-auto text-white animate-in fade-in duration-200" />
              )}
            </button>
          );
        })}
      </nav>

      {!isCollapsed && lastUpdated && (
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 text-[11px] text-slate-400 font-medium text-center shrink-0">
          Updated: {lastUpdated}
        </div>
      )}

      <SidebarFooter isCollapsed={isCollapsed}>
        <SidebarCollapseButton isCollapsed={isCollapsed} onToggle={onToggleCollapse} />
        {filterNode}
        {onOpenFilters && (
          <SidebarFilterButton
            onClick={() => {
              onOpenFilters();
              onCloseMobile?.();
            }}
            active={!!filtersActive}
            title={filtersTitle}
          />
        )}
        {(onRefresh || showRefresh) && <SidebarRefreshButton onClick={onRefresh} refreshing={refreshing} disabled={refreshDisabled} />}
        {footer}
      </SidebarFooter>

      {children}

      {hoveredTab && isCollapsed && (
        <div
          className="fixed z-[100] flex items-center pointer-events-none animate-in fade-in slide-in-from-left-2 duration-200"
          style={{ top: hoveredTab.top - 2, left: 70 }}
        >
          <div className="w-2 h-2 bg-white border-l border-b border-[#B8860B] rotate-45 -mr-1 z-10 relative"></div>
          <div className="bg-white border border-[#B8860B] text-slate-900 px-3 py-1.5 rounded-lg shadow-xl text-[13px] font-bold tracking-wide relative z-0 whitespace-nowrap">
            {hoveredTab.label}
          </div>
        </div>
      )}
    </div>
  );
}
