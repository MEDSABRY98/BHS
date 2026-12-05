'use client';

import { isAdminRole } from '@/lib/AdminRole';
import { useState, useEffect } from 'react';
import NewTransferTab from '@/app/InventoryTransfer/Components/NewTransferTab';
import TransferArchiveTab from '@/app/InventoryTransfer/Components/TransferArchiveTab';
import { getTransferPermissions } from '@/app/InventoryTransfer/Service/InventoryTransferService';
import { useInventoryTransferTabAudit } from '@/app/AdminControl/Code/Audit/Model/InventoryTransferTabAudit';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import {
  ArrowLeft,
  ArrowRightLeft,
  Plus,
  Layers,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Lock,
  History
} from 'lucide-react';
import type { InventoryTransferTabId } from '@/app/AdminControl/Code/Audit/Model/InventoryTransferTabAudit';
import { getAllowedModuleTabIds } from '@/app/AdminControl/AdminControl/AdminControlTab';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';

const TRANSFER_TABS: { id: InventoryTransferTabId; label: string; icon: typeof Plus }[] = [
  { id: 'new', label: 'New Transfer', icon: Plus },
  { id: 'archive', label: 'Transfer Archive', icon: History },
];
const TRANSFER_TAB_IDS = TRANSFER_TABS.map((tab) => tab.id);

export default function InventoryTransferPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [isAllowed, setIsAllowed] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);
  const [refresh, setRefresh] = useState(0);
  const [canDelete, setCanDelete] = useState(false);
  useEffect(() => {
    if (!isAuthenticated) return;
    getTransferPermissions().then((p) => setCanDelete(p.canDelete)).catch(() => setCanDelete(false));
  }, [isAuthenticated]);
  const [activeSubTab, setActiveSubTab] = useState<InventoryTransferTabId>('new');
  useInventoryTransferTabAudit(activeSubTab);

  useEffect(() => {
    if (!currentUser) return;
    const allowedTabs = getAllowedModuleTabIds(currentUser, 'inventory-transfer', TRANSFER_TAB_IDS);
    if (allowedTabs.length > 0 && !allowedTabs.includes(activeSubTab)) {
      setActiveSubTab(allowedTabs[0] as InventoryTransferTabId);
    }
    try {
      const perms = JSON.parse(currentUser.role || '{}');
      if (Array.isArray(perms.systems)) {
        setIsAllowed(perms.systems.includes('inventory-transfer') || isAdminRole(currentUser, 'inventory-transfer'));
      }
    } catch {
      // keep current allow state
    }
  }, [currentUser, activeSubTab]);

  // Sidebar Collapse states
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [userInitial, setUserInitial] = useState('U');

  useEffect(() => {
    const savedUser = localStorage.getItem('currentUser');
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        setCurrentUser(parsed);
        setIsAuthenticated(true);
        if (parsed.name) {
          setUserInitial(parsed.name.charAt(0).toUpperCase());
        }

        // Check permission for inventory-scrap
        if (isAdminRole(parsed, 'inventory-transfer')) {
          setIsAllowed(true);
        } else {
          try {
            const roleStr = parsed.role || '';
            if (roleStr) {
              const perms = JSON.parse(roleStr);
              if (perms.systems) {
                setIsAllowed(perms.systems.includes('inventory-transfer'));
              } else {
                setIsAllowed(true);
              }
            } else {
              setIsAllowed(true);
            }
          } catch (e) {
            setIsAllowed(true);
          }
        }
        const allowedTabs = getAllowedModuleTabIds(parsed, 'inventory-transfer', TRANSFER_TAB_IDS);
        if (allowedTabs.length > 0 && !allowedTabs.includes('new')) {
          setActiveSubTab(allowedTabs[0] as InventoryTransferTabId);
        }
      } catch (e) {
        localStorage.removeItem('currentUser');
      } finally {
        setIsChecking(false);
      }
    } else {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    const stored = localStorage.getItem('transferSidebarCollapsed');
    if (stored === 'true') {
      setIsCollapsed(true);
    }
  }, []);

  const toggleSidebar = () => {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);
    localStorage.setItem('transferSidebarCollapsed', String(nextState));
  };

  const handleLogin = (user: any) => {
    setIsAuthenticated(true);
    setCurrentUser(user);
    if (user.name) {
      setUserInitial(user.name.charAt(0).toUpperCase());
    }
    localStorage.setItem('currentUser', JSON.stringify(user));

    // Check permission for inventory-scrap on login
    if (isAdminRole(user, 'inventory-transfer')) {
      setIsAllowed(true);
    } else {
      try {
        const roleStr = user.role || '';
        if (roleStr) {
          const perms = JSON.parse(roleStr);
          if (perms.systems) {
            setIsAllowed(perms.systems.includes('inventory-transfer'));
          } else {
            setIsAllowed(true);
          }
        } else {
          setIsAllowed(true);
        }
      } catch (e) {
        setIsAllowed(true);
      }
    }
    const allowedTabs = getAllowedModuleTabIds(user, 'inventory-transfer', TRANSFER_TAB_IDS);
    if (allowedTabs.length > 0 && !allowedTabs.includes('new')) {
      setActiveSubTab(allowedTabs[0] as InventoryTransferTabId);
    }
  };

  if (isChecking) {
    return <MainLoader />;
  }

  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} />;
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center p-6 text-center select-none font-sans">
        <div className="bg-white rounded-3xl p-8 max-w-md w-full shadow-lg border border-slate-200/60 flex flex-col items-center">
          <div className="w-16 h-16 bg-red-50 border border-red-100 rounded-2xl flex items-center justify-center mb-6 text-red-500 shadow-sm">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Access Denied</h2>
          <p className="text-slate-500 mt-2 font-medium">You do not have permission to access the Inventory Transfer module.</p>
          <button
            onClick={() => window.location.href = '/'}
            className="mt-8 w-full flex items-center justify-center gap-2.5 bg-slate-900 hover:bg-black text-white font-bold py-3.5 px-6 rounded-2xl transition-all shadow-md active:scale-95 text-sm uppercase tracking-wider"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F8F9FA] text-black font-sans selection:bg-blue-100 selection:text-blue-900">

      {/* Desktop Sidebar */}
      <aside className={`hidden lg:flex flex-col ${isCollapsed ? 'w-20' : 'w-72'} bg-white text-slate-800 border-r border-slate-200 shadow-2xl fixed h-screen left-0 top-0 z-50 transition-all duration-300`}>
        <div className={`px-4 ${isCollapsed ? 'px-2' : 'px-6'} pt-6 pb-2 shrink-0 transition-all duration-300`}>
          <button
            onClick={() => window.location.href = '/'}
            className={`flex items-center justify-center ${isCollapsed ? 'gap-0' : 'gap-3'} py-2.5 text-[#B8860B] hover:text-[#D4AF37] transition-all duration-200 group w-full cursor-pointer bg-slate-50 rounded-xl border border-slate-200`}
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
              <ArrowRightLeft className="w-6 h-6 text-white" />
            </div>
            {!isCollapsed && (
              <div className="animate-in fade-in duration-300">
                <h2 className="text-lg font-bold tracking-tight text-slate-900">Inventory Transfer</h2>
              </div>
            )}
          </div>
        </div>

        <nav className="flex-1 mt-4 overflow-y-auto no-scrollbar px-3 space-y-1">
          {TRANSFER_TABS.filter((tab) =>
            getAllowedModuleTabIds(currentUser, 'inventory-transfer', TRANSFER_TAB_IDS).includes(tab.id)
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id)}
                className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'px-4'} py-3.5 rounded-xl transition-all duration-200 group relative cursor-pointer ${isActive
                    ? 'bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-white shadow-lg shadow-[#D4AF37]/30 border-l-4 border-[#D4AF37] font-bold'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                title={isCollapsed ? tab.label : undefined}
              >
                <Icon className={`w-5 h-5 transition-colors shrink-0 ${isCollapsed ? '' : 'mr-3'} ${isActive ? 'text-white' : 'group-hover:text-slate-800'}`} />
                {!isCollapsed && (
                  <span className="text-sm tracking-wide whitespace-nowrap overflow-hidden text-left">{tab.label}</span>
                )}
                {!isCollapsed && isActive && (
                  <ChevronRight className="w-4 h-4 ml-auto text-white animate-in fade-in duration-200" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 mt-auto flex justify-center shrink-0">
          <button
            onClick={toggleSidebar}
            className="flex items-center justify-center w-10 h-10 hover:bg-slate-100 rounded-xl transition-all duration-200 text-slate-500 cursor-pointer"
            title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {isCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
          </button>
        </div>
      </aside>

      {/* Main Content Area - Shifted by Sidebar Width on Desktop */}
      <div className={`flex-grow flex flex-col min-w-0 ${isCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}>

        {/* Header - Mobile */}
        <header className="lg:hidden flex items-center justify-between p-4 bg-white border-b border-gray-200 sticky top-0 z-30 shadow-sm">
          <button onClick={() => setIsSidebarOpen(true)} className="p-2 text-black cursor-pointer">
            <Menu className="w-6 h-6" />
          </button>
          <div className="flex items-center">
            <div className="w-8 h-8 bg-black rounded-lg flex items-center justify-center mr-2">
              <ArrowRightLeft className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <h1 className="font-black text-slate-800 text-base">BHS TRANSFER</h1>
          </div>
          <div className="w-10 h-10 bg-black text-[#D4AF37] rounded-full flex items-center justify-center text-sm font-bold shadow-sm">
            {userInitial}
          </div>
        </header>

        {/* Mobile Sidebar Overlay */}
        {isSidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}

        {/* Mobile Sidebar Menu */}
        <aside className={`fixed inset-y-0 left-0 z-50 w-72 bg-white text-slate-800 border-r border-slate-200 transition-transform duration-300 transform lg:hidden ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}>
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="absolute right-4 top-4 p-2 text-slate-500 hover:text-slate-800 cursor-pointer"
            title="Close Sidebar"
          >
            <X className="w-6 h-6" />
          </button>

          <div className="px-6 pt-6 pb-2 shrink-0">
            <button
              onClick={() => window.location.href = '/'}
              className="flex items-center justify-center gap-3 py-2.5 text-[#B8860B] hover:text-[#D4AF37] transition-all duration-200 group w-full cursor-pointer bg-slate-50 rounded-xl border border-slate-200"
            >
              <ArrowLeft className="w-5 h-5 shrink-0 group-hover:-translate-x-1 transition-transform" />
              <span className="text-xs font-black uppercase tracking-[0.2em]">Back Home</span>
            </button>
          </div>

          <div className="px-4 pt-2 pb-6 shrink-0 flex flex-col items-center justify-center border-b border-slate-100">
            <div className="w-12 h-12 bg-gradient-to-br from-[#D4AF37] to-[#B8860B] rounded-2xl flex items-center justify-center mb-3 shadow-lg shadow-[#D4AF37]/30">
              <ArrowRightLeft className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">Inventory Transfer</h2>
          </div>

          <nav className="flex-1 mt-4 overflow-y-auto no-scrollbar px-3 space-y-1">
            {TRANSFER_TABS.filter((tab) =>
              getAllowedModuleTabIds(currentUser, 'inventory-transfer', TRANSFER_TAB_IDS).includes(tab.id)
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveSubTab(tab.id);
                    setIsSidebarOpen(false);
                  }}
                  className={`w-full flex items-center px-4 py-3.5 rounded-xl transition-all duration-200 group relative cursor-pointer ${isActive
                      ? 'bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-white shadow-lg shadow-[#D4AF37]/30 border-l-4 border-[#D4AF37] font-bold'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                >
                  <Icon className={`w-5 h-5 mr-3 shrink-0 ${isActive ? 'text-white' : 'group-hover:text-slate-800'}`} />
                  <span className="text-sm tracking-wide text-left">{tab.label}</span>
                  {isActive && <ChevronRight className="w-4 h-4 ml-auto text-white" />}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Component Area */}
        <main className="flex-grow p-4 md:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className={activeSubTab === 'new' ? 'block' : 'hidden'}>
              <NewTransferTab onSaved={() => setRefresh((n) => n + 1)} />
            </div>
            <div className={activeSubTab === 'archive' ? 'block' : 'hidden'}>
              <TransferArchiveTab refreshTrigger={refresh} canDelete={canDelete} />
            </div>
          </div>
        </main>
      </div>

    </div>
  );
}
