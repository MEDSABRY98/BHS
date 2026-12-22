'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { fetchUserSession } from '@/app/DataBase/Service/database_service';
import { restoreSessionUser } from '@/app/Components/Auth/sessionClient';
import MainLoader from '@/app/Components/Loading/MainLoader';

const POLL_MS = 20_000;
export const SESSION_EVENT = 'bhs-permissions-updated';

export type SessionUser = {
  id?: string;
  name?: string;
  NAME?: string;
  role?: string;
  userAdmin?: string;
  moduleAdmins?: Record<string, { edit: boolean; delete: boolean }>;
  salesDataAccess?: boolean;
  [key: string]: unknown;
} | null;

const SessionContext = createContext<SessionUser>(null);

// URL guard: a page opens only if the user has ONE of the listed system ids.
const PATH_SYSTEMS: { prefix: string; ids: string[] }[] = [
  { prefix: '/Vouchers', ids: ['cash-receipt', 'cash-handover', 'cash-handling', 'vouchers'] },
  { prefix: '/DocumentsTracking', ids: ['documents-tracking'] },
  { prefix: '/CustomersAnalysis', ids: ['debit', 'customers-analysis'] },
  { prefix: '/SuppliersAnalysis', ids: ['suppliers-analysis'] },
  { prefix: '/CollectionsAnalysis', ids: ['collections-analysis'] },
  { prefix: '/CashFlow', ids: ['expected-cash'] },
  { prefix: '/SalespersonAnalysis', ids: ['salesperson-analysis'] },
  { prefix: '/CustomerProfile', ids: ['customer-profile'] },
  { prefix: '/ROI', ids: ['roi'] },
  { prefix: '/FinancialReports', ids: ['financial-reports'] },
  { prefix: '/ValueChain', ids: ['value-chain'] },
  { prefix: '/TransferRequests', ids: ['transfer-requests'] },
  { prefix: '/PettyCash', ids: ['petty-cash'] },
  { prefix: '/DebitNotes', ids: ['debit-notes'] },
  { prefix: '/CreditNotes', ids: ['credit-notes'] },
  { prefix: '/StaffAdvances', ids: ['staff-advances'] },
  { prefix: '/StaffEntitlements', ids: ['staff-entitlements'] },
  { prefix: '/AnalyticAllocation', ids: ['analytic-allocation'] },

  { prefix: '/InventoryItemCode', ids: ['inventory-item-code'] },
  { prefix: '/InventoryCounting', ids: ['inventory-counting'] },
  { prefix: '/InventoryScrap', ids: ['inventory-scrap'] },
  { prefix: '/InventoryTransfer', ids: ['inventory-transfer'] },
  { prefix: '/PurchasePriceTracking', ids: ['purchase-price-tracking'] },
  // the financial tabs live inside Sales Analysis
  { prefix: '/SalesAnalysis', ids: ['sales', 'sales-analysis', 'financial-categories'] },
  { prefix: '/InvoicesTracking', ids: ['lpo-management'] },
  { prefix: '/CustomersDiscounts', ids: ['customers-discounts'] },

  { prefix: '/DataBase', ids: ['database'] },
  { prefix: '/DataUpdate', ids: ['data-update'] },
  { prefix: '/MailCenter', ids: ['mail-center'] },
  { prefix: '/Forms', ids: ['forms'] },
  { prefix: '/Templates', ids: ['templates'] },
  { prefix: '/Reports', ids: ['reports'] },
  { prefix: '/Notes', ids: ['notes'] },
  { prefix: '/ToDoList', ids: ['todo-list'] },
].sort((a, b) => b.prefix.length - a.prefix.length);

function readStoredUser(): SessionUser {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('currentUser');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function resolveSystemIds(pathname: string): string[] | null {
  if (!pathname || pathname === '/') return null;
  if (pathname === '/Admin' || pathname.startsWith('/Admin/')) return null;
  const match = PATH_SYSTEMS.find((route) => pathname === route.prefix || pathname.startsWith(`${route.prefix}/`));
  return match?.ids ?? null;
}

function isUnrestricted(user: SessionUser): boolean {
  if (!user) return false;
  if (String(user.userAdmin || '').trim().toLowerCase() === 'admin') return true;
  if (String(user.role || '').trim() === 'Admin') return true;
  return false;
}

function isSystemAllowed(user: SessionUser, systemIds: string[]): boolean {
  if (!user || isUnrestricted(user)) return true;
  // admin of this module (Admin → Module Admins)
  if (user.moduleAdmins && systemIds.some((id) => user.moduleAdmins![id])) return true;
  try {
    const roleStr = String(user.role || '').trim();
    if (!roleStr) return true;
    const perms = JSON.parse(roleStr);
    if (Array.isArray(perms.systems)) return systemIds.some((id) => perms.systems.includes(id));
  } catch {
    return true;
  }
  return true;
}

function sessionFingerprint(user: SessionUser): string {
  if (!user) return '';
  return `${user.id ?? ''}|${user.name ?? user.NAME ?? ''}|${user.role ?? ''}|${user.userAdmin ?? ''}|${String(user.salesDataAccess ?? '')}|${JSON.stringify(user.moduleAdmins ?? {})}`;
}

export function AppSessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser>(null);
  // Children render only after the session cookie has been checked, so no
  // page fires server actions (or trusts a stale localStorage user) before that.
  const [ready, setReady] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const userRef = useRef<SessionUser>(null);
  const pathnameRef = useRef(pathname);
  userRef.current = user;
  pathnameRef.current = pathname;

  const applyUser = useCallback((next: SessionUser) => {
    const prev = userRef.current;
    if (sessionFingerprint(prev) === sessionFingerprint(next)) {
      const systemId = resolveSystemIds(pathnameRef.current);
      if (systemId && next && !isSystemAllowed(next, systemId)) {
        router.replace('/');
      }
      return;
    }

    setUser(next);
    if (next) {
      try {
        const stored = readStoredUser() || {};
        const merged = { ...stored, ...next };
        localStorage.setItem('currentUser', JSON.stringify(merged));
        window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: merged }));
      } catch {
        // ignore storage errors
      }
    }

    const systemId = resolveSystemIds(pathnameRef.current);
    if (systemId && next && !isSystemAllowed(next, systemId)) {
      router.replace('/');
    }
  }, [router]);

  const syncFromDb = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    const stored = readStoredUser();
    const name = String(stored?.name || stored?.NAME || '').trim();
    if (!name) {
      if (userRef.current) setUser(null);
      return;
    }

    const result = await fetchUserSession(name);
    if (!result.success || !result.user) {
      // Session expired or user removed: log out locally and go to the login page
      if (result.error === 'Not logged in') {
        try {
          localStorage.removeItem('currentUser');
          localStorage.removeItem('userPassword');
        } catch {
          // ignore storage errors
        }
        if (userRef.current) setUser(null);
        if (pathnameRef.current !== '/') router.replace('/');
      }
      return;
    }
    applyUser({ ...(stored || {}), ...result.user });
  }, [applyUser, router]);

  useEffect(() => {
    let cancelled = false;
    restoreSessionUser().finally(() => {
      if (cancelled) return;
      setUser(readStoredUser());
      setReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    void syncFromDb();

    const timer = window.setInterval(() => {
      void syncFromDb();
    }, POLL_MS);

    const onFocus = () => {
      void syncFromDb();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void syncFromDb();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'currentUser') setUser(readStoredUser());
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', onStorage);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
    };
  }, [syncFromDb, ready]);

  useEffect(() => {
    const systemId = resolveSystemIds(pathname);
    if (systemId && user && !isSystemAllowed(user, systemId)) {
      router.replace('/');
    }
  }, [pathname, user, router]);

  return <SessionContext.Provider value={user}>{ready ? children : <MainLoader />}</SessionContext.Provider>;
}

export function useLiveCurrentUser(): SessionUser {
  return useContext(SessionContext);
}

export function useSyncLiveUser(setCurrentUser: (value: any) => void) {
  const liveUser = useLiveCurrentUser();

  useEffect(() => {
    if (!liveUser) return;
    setCurrentUser((prev: any) => {
      if (!prev) return liveUser;
      if (
        prev.role === liveUser.role &&
        prev.userAdmin === liveUser.userAdmin &&
        prev.salesDataAccess === liveUser.salesDataAccess &&
        JSON.stringify(prev.moduleAdmins ?? {}) === JSON.stringify(liveUser.moduleAdmins ?? {})
      ) {
        return prev;
      }
      return { ...prev, ...liveUser };
    });
  }, [liveUser, setCurrentUser]);

  return liveUser;
}
