'use client';

import { useState, useEffect } from 'react';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import ModuleSidebar from '@/app/Components/Layout/ModuleSidebar';
import NoPermission from '@/app/Components/DataState/NoPermission';

type VouchersTabId = 'in' | 'out' | 'saved';
import { Menu } from 'lucide-react';
import { restoreSessionUser } from '@/app/Components/Auth/sessionClient';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import { useModuleRights } from '@/app/Components/Auth/useModuleRights';

import { useCashReceiptTabAudit } from '@/app/Admin/Audit/Model/CashReceiptTabAudit';

// Unified cash vouchers (Cash In / Cash Out)
import VoucherEntry from './Components/VoucherEntry';
import VouchersRegister from './Components/VouchersRegister';
import { getVoucherPermissions } from './Service/cash_voucher_service';
import type { CashVoucher } from './Utils/voucherTypes';
import TabLoader, { TabLoaderActiveContext } from '@/app/Components/Loading/TabLoader';

type VoucherPermissions = Awaited<ReturnType<typeof getVoucherPermissions>>;

export default function VouchersPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);

  const [activeTab, setActiveTab] = useState<VouchersTabId>('in');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const inRights = useModuleRights('cash-receipt');
  const outRights = useModuleRights('cash-handover');
  const [permissions, setPermissions] = useState<VoucherPermissions | null>(null);
  const [editVoucher, setEditVoucher] = useState<CashVoucher | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Auditing
  useCashReceiptTabAudit(activeTab);

  // Load sidebar collapsed state on mount
  useEffect(() => {
    const stored = localStorage.getItem('vouchersSidebarCollapsed');
    if (stored === 'false') {
      setIsSidebarCollapsed(false);
    }
  }, []);

  const toggleSidebar = () => {
    const nextState = !isSidebarCollapsed;
    setIsSidebarCollapsed(nextState);
    localStorage.setItem('vouchersSidebarCollapsed', String(nextState));
  };

  useEffect(() => {
    const validateAndSetUser = async () => {
      try {
        const user = await restoreSessionUser();
        if (user) {
          setCurrentUser(user);
          setIsAuthenticated(true);
          try {
            const perms = await getVoucherPermissions();
            setPermissions(perms);
          } catch {
            setPermissions({ in: { create: false, view: false }, out: { create: false, view: false }, admin: false, stats: false });
          }
        }
      } catch (error) {
        console.error('Error validating user:', error);
      } finally {
        setIsChecking(false);
      }
    };

    validateAndSetUser();
  }, []);

  const visibleTabs: VouchersTabId[] = permissions
    ? ([
        // a voucher being edited keeps its tab open, even without the right to create that type
        ...(permissions.in.create || editVoucher?.TYPE === 'IN' ? ['in'] : []),
        ...(permissions.out.create || editVoucher?.TYPE === 'OUT' ? ['out'] : []),
        ...(permissions.in.view || permissions.out.view ? ['saved'] : []),
      ] as VouchersTabId[])
    : [];

  useEffect(() => {
    if (visibleTabs.length && !visibleTabs.includes(activeTab)) setActiveTab(visibleTabs[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTabs.join(','), activeTab]);

  const handleLogin = async (user: any) => {
    setIsAuthenticated(true);
    setCurrentUser(user);
    localStorage.setItem('currentUser', JSON.stringify(user));
    try {
      const perms = await getVoucherPermissions();
      setPermissions(perms);
    } catch {
      setPermissions({ in: { create: false, view: false }, out: { create: false, view: false }, admin: false, stats: false });
    }
  };

  if (isChecking) {
    return <MainLoader message="Loading Vouchers Data..." />;
  }

  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <div className="flex min-h-screen bg-[#F8F9FA] text-black">
      {/* Sidebar - Desktop */}
      <aside className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 text-slate-800 fixed h-screen left-0 top-0 z-50 transition-all duration-300`}>
        <ModuleSidebar module="vouchers" showRefresh
          activeTab={activeTab}
          onTabChange={(tab) => {
            setEditVoucher(null);
            setActiveTab(tab);
          }}
          visibleTabs={visibleTabs}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          onRefresh={() => setRefreshTrigger((prev) => prev + 1)}
        />
      </aside>

      {/* Mobile Sidebar Overlay */}
      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* Mobile Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-50 w-72 bg-white text-slate-800 transition-transform duration-300 transform lg:hidden ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}>
        <ModuleSidebar module="vouchers" showRefresh
          activeTab={activeTab}
          onTabChange={(tab) => {
            setEditVoucher(null);
            setActiveTab(tab);
          }}
          visibleTabs={visibleTabs}
          isCollapsed={false}
          onToggleCollapse={() => { }}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          onRefresh={() => setRefreshTrigger((prev) => prev + 1)}
        />
      </aside>

      {/* Main Content Area */}
      <div className={`flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}>
        {/* Header - Mobile Only for Hamburger */}
        <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200 shadow-sm transition-all duration-300 no-print lg:hidden">
          <div className="px-4 py-3 flex items-center">
            <button
              onClick={() => setIsMobileSidebarOpen(true)}
              className="p-2.5 text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-all"
            >
              <Menu className="w-6 h-6" />
            </button>
            <span className="ml-3 text-lg font-extrabold text-slate-800 tracking-tight">
              Vouchers
            </span>
          </div>
        </header>

        {/* Main Content */}
        <div className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full flex flex-col">
          {!permissions ? (
            <TabLoader className="!min-h-[70vh] flex-1" />
          ) : visibleTabs.length === 0 ? (
            <NoPermission message="You don't have permission to use Vouchers." />
          ) : (
            <>
              {/* all tabs stay mounted: a hidden tab must not draw its DATABASE LOADING over the visible one */}
              {(['in', 'out'] as const).map((tab) => {
                const type = tab === 'in' ? 'IN' : 'OUT';
                const editing = editVoucher?.TYPE === type ? editVoucher : null;
                return (
                  <TabLoaderActiveContext.Provider key={tab} value={activeTab === tab}>
                    <div className={activeTab === tab ? 'block' : 'hidden'}>
                      {visibleTabs.includes(tab) && (
                        <VoucherEntry
                          key={editing?.ID || 'new'}
                          type={type}
                          currentUserName={currentUser?.name || ''}
                          editVoucher={editing}
                          onDone={() => {
                            setEditVoucher(null);
                            setRefreshTrigger((prev) => prev + 1);
                            setActiveTab('saved');
                          }}
                        />
                      )}
                    </div>
                  </TabLoaderActiveContext.Provider>
                );
              })}
              <TabLoaderActiveContext.Provider value={activeTab === 'saved'}>
              <div className={activeTab === 'saved' ? 'block' : 'hidden'}>
                {visibleTabs.includes('saved') && (
                  <VouchersRegister
                    canEdit={{ IN: inRights.canEdit, OUT: outRights.canEdit }}
                    canDelete={{ IN: inRights.canDelete, OUT: outRights.canDelete }}
                    currentUserName={currentUser?.name || ''}
                    onEdit={(v) => {
                      setEditVoucher(v);
                      setActiveTab(v.TYPE === 'IN' ? 'in' : 'out');
                    }}
                    refreshTrigger={refreshTrigger}
                  />
                )}
              </div>
              </TabLoaderActiveContext.Provider>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
