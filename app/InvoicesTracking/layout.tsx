'use client';

import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import { useInvoicesTrackingRouteAudit } from '@/app/Admin/Audit/Model/InvoicesTrackingTabAudit';
import { InvoicesTrackingDataProvider, useInvoicesTrackingData } from './Context/InvoicesTrackingDataContext';
import { LayoutDashboard, ShoppingCart, Menu, X, ReceiptText, ChevronRight, FileText, ArrowLeft, FileX2, UserCog } from 'lucide-react';
import InvoicesTrackingFilterModal from './Components/InvoicesTrackingFilterModal';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import { SidebarFooter, SidebarCollapseButton, SidebarFilterButton, SidebarRefreshButton } from '@/app/Components/Layout/SidebarFooter';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoPermission from '@/app/Components/DataState/NoPermission';

/** Shows the shared fetch-error state when the Invoices Tracking data could not be loaded. */
function InvoicesTrackingDataGate({ children }: { children: React.ReactNode }) {
  const { error, loading, orders, refresh, refreshing } = useInvoicesTrackingData();
  if (error && !loading && orders.length === 0) {
    return <TabFetchError message={error} onRetry={() => void refresh()} isRetrying={refreshing} className="min-h-[60vh]" />;
  }
  return <>{children}</>;
}

function InvoicesTrackingRefreshButton() {
  const { refresh, refreshing } = useInvoicesTrackingData();
  return <SidebarRefreshButton onClick={() => refresh()} refreshing={refreshing} />;
}

function InvoicesTrackingFilterButton() {
  const { filters } = useInvoicesTrackingData();
  const [open, setOpen] = useState(false);
  const active =
    Boolean(filters.dateFrom || filters.dateTo) ||
    Boolean(filters.createdBy && filters.createdBy !== 'ALL') ||
    Boolean(filters.driver && filters.driver !== 'ALL') ||
    Boolean(filters.status && filters.status !== 'ALL');

  return (
    <>
      <SidebarFilterButton onClick={() => setOpen(true)} active={active} />
      <InvoicesTrackingFilterModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

interface NavItemProps {
  href: string;
  icon: any;
  label: string;
  isActive: boolean;
  onClick?: () => void;
  /** the tab was clicked: light it up at once, before its page is ready */
  onSelect?: (href: string) => void;
  isCollapsed?: boolean;
  /** collapsed sidebar: show the tab name in a tooltip (same as the other modules) */
  onHover?: (hovered: { label: string; top: number } | null) => void;
}

function NavItem({ href, icon: Icon, label, isActive, onClick, onSelect, isCollapsed, onHover }: NavItemProps) {
  return (
    <Link
      href={href}
      replace
      onClick={(e) => {
        if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) onSelect?.(href);
        onClick?.();
      }}
      onMouseEnter={(e) => {
        if (isCollapsed && onHover) {
          const rect = e.currentTarget.getBoundingClientRect();
          onHover({ label, top: rect.top + rect.height / 2 - 12 });
        }
      }}
      onMouseLeave={() => onHover?.(null)}
      className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'px-4'} py-3.5 rounded-xl transition-all duration-200 group relative ${
        isActive
          ? 'bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-white shadow-lg shadow-[#D4AF37]/30 border-l-4 border-[#D4AF37] font-bold'
          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'
      }`}
    >
      <Icon className={`w-5 h-5 transition-colors shrink-0 ${isCollapsed ? '' : 'mr-3'} ${isActive ? 'text-white' : 'group-hover:text-slate-800'}`} />
      {!isCollapsed && (
        <span className="text-sm tracking-wide whitespace-nowrap overflow-hidden text-left animate-in fade-in duration-200">{label}</span>
      )}
      {!isCollapsed && isActive && (
        <ChevronRight className="w-4 h-4 ml-auto text-white animate-in fade-in duration-200" />
      )}
    </Link>
  );
}

function readStoredUser() {
  if (typeof window === 'undefined') return null;
  const mainUserStr = localStorage.getItem('currentUser');
  if (!mainUserStr) return null;
  try {
    const userData = JSON.parse(mainUserStr);
    if (!userData.NAME && userData.name) {
      userData.NAME = userData.name;
    }
    return userData;
  } catch {
    localStorage.removeItem('currentUser');
    return null;
  }
}

const ALL_NAV_ITEMS = [
  { id: 'lpo-dashboard', href: '/InvoicesTracking', icon: LayoutDashboard, label: 'Dashboard' },
  { id: 'lpo-orders', href: '/InvoicesTracking/Orders', icon: ShoppingCart, label: 'Orders' },
  { id: 'lpo-create-orders', href: '/InvoicesTracking/CreateOrders', icon: ReceiptText, label: 'Create Orders' },
  { id: 'lpo-assign-drivers', href: '/InvoicesTracking/AssignDrivers', icon: UserCog, label: 'Assign Drivers' },
  { id: 'lpo-reports', href: '/InvoicesTracking/Reports', icon: FileText, label: 'Reports' },
  { id: 'lpo-invoice-cancel', href: '/InvoicesTracking/InvoiceCancel', icon: FileX2, label: 'Invoice Cancel' },
];

function getInvoicesTrackingNavIdFromPath(pathname: string): string | null {
  if (pathname === '/InvoicesTracking') return 'lpo-dashboard';
  if (pathname.startsWith('/InvoicesTracking/OrderDetails') || pathname.startsWith('/InvoicesTracking/Orders')) return 'lpo-orders';
  if (pathname.startsWith('/InvoicesTracking/CreateOrders')) return 'lpo-create-orders';
  if (pathname.startsWith('/InvoicesTracking/Reports')) return 'lpo-reports';
  if (pathname.startsWith('/InvoicesTracking/InvoiceCancel')) return 'lpo-invoice-cancel';
  if (pathname.startsWith('/InvoicesTracking/AssignDrivers')) return 'lpo-assign-drivers';
  return null;
}

function getFilteredNavItems(user: any) {
  if (!user) return [];

  if (isAdminRole(user, 'lpo-management')) return ALL_NAV_ITEMS;

  try {
    const mainUserStr = localStorage.getItem('currentUser');
    if (mainUserStr) {
      const mainUser = JSON.parse(mainUserStr);
      if (isAdminRole(mainUser, 'lpo-management')) return ALL_NAV_ITEMS;
      const roleStr = mainUser.role || '{}';
      const perms = JSON.parse(roleStr);

      if (perms.systems && !perms.systems.includes('lpo-management')) return [];

      if (Array.isArray(perms['lpo-management'])) {
        return ALL_NAV_ITEMS.filter((item) => perms['lpo-management'].includes(item.id));
      }
    }
  } catch (e) {
    console.error('Error parsing permissions:', e);
  }

  return ALL_NAV_ITEMS;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // the tab that was clicked but whose page is not on screen yet
  const [clickedHref, setClickedHref] = useState<string | null>(null);
  const isSwitching = clickedHref !== null && clickedHref !== pathname;
  const currentPath = isSwitching ? clickedHref : pathname;
  useEffect(() => setClickedHref(null), [pathname]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [hoveredTab, setHoveredTab] = useState<{ label: string; top: number } | null>(null);
  const [user, setUser] = useState<any>(null);
  const [isChecking, setIsChecking] = useState(true);
  useInvoicesTrackingRouteAudit(pathname);
  useSyncLiveUser(setUser);

  useEffect(() => {
    const stored = localStorage.getItem('sidebarCollapsed');
    if (stored === 'true') {
      setIsCollapsed(true);
    }

    const storedUser = readStoredUser();
    if (storedUser) {
      setUser(storedUser);
    }
    setIsChecking(false);
  }, []);

  useEffect(() => {
    if (isChecking || !user) return;

    const navItemsForUser = getFilteredNavItems(user);
    if (navItemsForUser.length === 0) return; // no access to any page: the layout shows the No Access screen

    const currentNavId = getInvoicesTrackingNavIdFromPath(pathname);
    if (!currentNavId) return;

    const allowedIds = new Set(navItemsForUser.map((item) => item.id));
    if (!allowedIds.has(currentNavId)) {
      router.replace(navItemsForUser[0].href);
    }
  }, [isChecking, user, pathname, router]);

  const toggleSidebar = () => {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);
    localStorage.setItem('sidebarCollapsed', String(nextState));
  };

  const handleLogin = (loggedInUser: any) => {
    if (!loggedInUser.NAME && loggedInUser.name) {
      loggedInUser.NAME = loggedInUser.name;
    }
    setUser(loggedInUser);
    localStorage.setItem('currentUser', JSON.stringify(loggedInUser));
  };

  const handleLogout = () => {
    // Only remove main user if they really want to log out of the whole system, 
    // but usually in this context "Sign Out" from LPO means going back to main selection.
    router.push('/');
  };

  if (isChecking) {
    return <MainLoader />;
  }

  if (!user) {
    return <Login onLogin={handleLogin} />;
  }

  const navItems = getFilteredNavItems(user);
  if (navItems.length === 0) return <NoPermission message="You don't have permission to use Invoices Tracking." fullScreen />;

  return (
    <InvoicesTrackingDataProvider>
    <div className="flex min-h-screen bg-[#F8F9FA] text-black">
      {/* Sidebar - Desktop */}
      <aside className={`hidden lg:flex flex-col ${isCollapsed ? 'w-20' : 'w-72'} bg-white text-slate-800 border-r border-slate-200 fixed h-screen left-0 top-0 z-50 transition-all duration-300`}>
        <div className={`px-4 ${isCollapsed ? 'px-2' : 'px-6'} pt-6 pb-2 shrink-0 transition-all duration-300`}>
          <button
            onClick={handleLogout}
            className={`flex items-center justify-center ${isCollapsed ? 'gap-0' : 'gap-3'} py-2.5 text-[#B8860B] hover:text-[#D4AF37] transition-all duration-200 group w-full cursor-pointer bg-slate-50 rounded-xl border border-slate-100 hover:bg-slate-100`}
            title={isCollapsed ? 'Back to Home' : undefined}
          >
            <ArrowLeft className="w-5 h-5 shrink-0 group-hover:-translate-x-1 transition-transform" />
            {!isCollapsed && (
              <span className="text-xs font-black uppercase tracking-[0.2em] whitespace-nowrap overflow-hidden transition-all duration-300">
                Back Home
              </span>
            )}
          </button>
        </div>
        <div className={`px-4 ${isCollapsed ? 'py-4' : 'pt-2 pb-6'} shrink-0 flex flex-col items-center justify-center transition-all duration-300 border-b border-slate-100`}>
          <div className="flex flex-col items-center text-center">
            <div className="w-12 h-12 bg-gradient-to-br from-[#D4AF37] to-[#B8860B] rounded-2xl flex items-center justify-center mb-3 shadow-lg shadow-[#D4AF37]/30 transition-all duration-300">
              <ReceiptText className="w-6 h-6 text-white" />
            </div>
            {!isCollapsed && (
              <div className="animate-in fade-in duration-300">
                <h2 className="text-lg font-bold tracking-tight text-slate-900">Invoices Tracking</h2>
              </div>
            )}
          </div>
        </div>

        <nav className="flex-1 mt-4 overflow-y-auto no-scrollbar px-3 space-y-1">
          {navItems.map((item) => (
            <NavItem
              key={item.href}
              {...item}
              isActive={currentPath === item.href || (item.href !== '/InvoicesTracking' && currentPath.startsWith(item.href))}
              onSelect={setClickedHref}
              isCollapsed={isCollapsed}
              onHover={setHoveredTab}
            />
          ))}
        </nav>

        <SidebarFooter isCollapsed={isCollapsed}>
          <SidebarCollapseButton isCollapsed={isCollapsed} onToggle={toggleSidebar} />
          <InvoicesTrackingFilterButton />
          <InvoicesTrackingRefreshButton />
        </SidebarFooter>

        {hoveredTab && isCollapsed && (
          <div className="fixed z-[100] flex items-center pointer-events-none animate-in fade-in slide-in-from-left-2 duration-200" style={{ top: hoveredTab.top - 2, left: 70 }}>
            <div className="w-2 h-2 bg-white border-l border-b border-[#B8860B] rotate-45 -mr-1 z-10 relative" />
            <div className="bg-white border border-[#B8860B] text-slate-900 px-3 py-1.5 rounded-lg shadow-xl text-[13px] font-bold tracking-wide relative z-0 whitespace-nowrap">{hoveredTab.label}</div>
          </div>
        )}
      </aside>

      {/* Main Content Area - Shifted by Sidebar Width on Desktop */}
      <div className={`flex-1 flex flex-col min-w-0 ${isCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}>
        {/* Header - Mobile */}
        <header className="lg:hidden flex items-center justify-between p-4 bg-white border-b border-gray-200 sticky top-0 z-30">
          <button onClick={() => setIsSidebarOpen(true)} className="p-2 text-black">
            <Menu className="w-6 h-6" />
          </button>
          <div className="flex items-center">
            <div className="w-8 h-8 bg-black rounded-lg flex items-center justify-center mr-2">
              <ReceiptText className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <h1 className="font-bold">Invoices Tracking</h1>
          </div>
          <div className="w-10 h-10 bg-black text-[#D4AF37] rounded-full flex items-center justify-center text-sm font-bold">
            {user.NAME.charAt(0)}
          </div>
        </header>

        {/* Mobile Sidebar Overlay */}
        {isSidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}

        {/* Mobile Sidebar */}
        <aside className={`fixed inset-y-0 left-0 z-50 w-72 bg-white text-slate-800 border-r border-slate-200 transition-transform duration-300 transform lg:hidden ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}>
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="absolute right-4 top-4 p-2 text-slate-400 hover:text-slate-800"
            title="Close Sidebar"
          >
            <X className="w-6 h-6" />
          </button>

          <div className="px-6 pt-6 pb-2 shrink-0">
            <button
              onClick={handleLogout}
              className="flex items-center justify-center gap-3 py-2.5 text-[#B8860B] hover:text-[#D4AF37] transition-all duration-200 group w-full cursor-pointer bg-slate-50 rounded-xl border border-slate-100 hover:bg-slate-100"
            >
              <ArrowLeft className="w-5 h-5 shrink-0 group-hover:-translate-x-1 transition-transform" />
              <span className="text-xs font-black uppercase tracking-[0.2em]">Back Home</span>
            </button>
          </div>

          <div className="px-4 pt-2 pb-6 shrink-0 flex flex-col items-center justify-center border-b border-slate-100">
            <div className="w-12 h-12 bg-gradient-to-br from-[#D4AF37] to-[#B8860B] rounded-2xl flex items-center justify-center mb-3 shadow-lg shadow-[#D4AF37]/30">
              <ReceiptText className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">Invoices Tracking</h2>
          </div>

          <nav className="flex-1 mt-4 overflow-y-auto no-scrollbar px-3 space-y-1">
            {navItems.map((item) => (
              <NavItem
                key={item.href}
                {...item}
                isActive={currentPath === item.href}
                onSelect={setClickedHref}
                onClick={() => setIsSidebarOpen(false)}
              />
            ))}
          </nav>

          <SidebarFooter isCollapsed={false}>
            <InvoicesTrackingFilterButton />
            <InvoicesTrackingRefreshButton />
          </SidebarFooter>
        </aside>

        <main className="flex-1 p-4 md:p-8 lg:p-8">
          <div className={`${(pathname === '/InvoicesTracking' || pathname === '/InvoicesTracking/Orders' || pathname === '/InvoicesTracking/CreateOrders' || pathname.startsWith('/DataBase')) ? 'max-w-[1700px]' : 'max-w-7xl'} mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500`}>
            {isSwitching && <TabLoader />}
            <div className={isSwitching ? 'hidden' : undefined}>
              <InvoicesTrackingDataGate>{children}</InvoicesTrackingDataGate>
            </div>
          </div>
        </main>
      </div>
    </div>
    </InvoicesTrackingDataProvider>
  );
}
