'use client';

import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import { useState, useEffect } from 'react';
import UploadTab from '@/app/FinancialReports/Components/UploadTab';
import PnlTab from '@/app/FinancialReports/Components/PnlTab';
import ManageTab from '@/app/FinancialReports/Components/ManageTab';
import ComparisonTab from '@/app/FinancialReports/Components/ComparisonTab';
import BreakEvenTab from '@/app/FinancialReports/Components/BreakEvenTab';
import { getFinancialReportsPermissions } from '@/app/FinancialReports/Service/FinancialReportsService';
import { useFinancialReportsTabAudit } from '@/app/Admin/Audit/Model/FinancialReportsTabAudit';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import { TabLoaderActiveContext } from '@/app/Components/Loading/TabLoader';
import {
  ArrowLeft,
  BarChart3,
  Plus,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Lock,
  Upload,
  FileText,
  Settings2,
  GitCompare,
  Target,
  RefreshCw
} from 'lucide-react';
import type { FinancialReportsTabId } from '@/app/Admin/Audit/Model/FinancialReportsTabAudit';
import { getAllowedModuleTabIds } from '@/app/Admin/Tabs/AdminControlTab';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';

const FIN_TABS: { id: FinancialReportsTabId; label: string; icon: typeof Plus }[] = [
  { id: 'upload', label: 'Upload', icon: Upload },
  { id: 'manage', label: 'Manage', icon: Settings2 },
  { id: 'pnl', label: 'P&L', icon: FileText },
  { id: 'comparison', label: 'Comparison', icon: GitCompare },
  { id: 'breakeven', label: 'Break-Even Point', icon: Target },
];
const FIN_TAB_IDS = FIN_TABS.map((tab) => tab.id);

export default function MoneyTrackingPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [isAllowed, setIsAllowed] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);
  const [canEdit, setCanEdit] = useState(false);
  const [permsReady, setPermsReady] = useState(false); // the tabs wait for this so nothing pops in after the loader
  useEffect(() => {
    if (!isAuthenticated) return;
    getFinancialReportsPermissions().then((p) => setCanEdit(p.canEdit)).catch(() => setCanEdit(false)).finally(() => setPermsReady(true));
  }, [isAuthenticated]);
  const [activeSubTab, setActiveSubTab] = useState<FinancialReportsTabId>('upload');
  useFinancialReportsTabAudit(activeSubTab);

  useEffect(() => {
    if (!currentUser) return;
    const allowedTabs = getAllowedModuleTabIds(currentUser, 'financial-reports', FIN_TAB_IDS);
    if (allowedTabs.length > 0 && !allowedTabs.includes(activeSubTab)) {
      setActiveSubTab(allowedTabs[0] as FinancialReportsTabId);
    }
    try {
      const perms = JSON.parse(currentUser.role || '{}');
      if (Array.isArray(perms.systems)) {
        setIsAllowed(perms.systems.includes('financial-reports') || isAdminRole(currentUser, 'financial-reports'));
      }
    } catch {
      // keep current allow state
    }
  }, [currentUser, activeSubTab]);

  // Sidebar Collapse states
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [hoveredTab, setHoveredTab] = useState<{ label: string; top: number } | null>(null);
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

        // Check permission
        if (isAdminRole(parsed, 'financial-reports')) {
          setIsAllowed(true);
        } else {
          try {
            const roleStr = parsed.role || '';
            if (roleStr) {
              const perms = JSON.parse(roleStr);
              if (perms.systems) {
                setIsAllowed(perms.systems.includes('financial-reports'));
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
        const allowedTabs = getAllowedModuleTabIds(parsed, 'financial-reports', FIN_TAB_IDS);
        if (allowedTabs.length > 0 && !allowedTabs.includes('upload')) {
          setActiveSubTab(allowedTabs[0] as FinancialReportsTabId);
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
    const stored = localStorage.getItem('financialReportsSidebarCollapsed');
    if (stored === 'true') {
      setIsCollapsed(true);
    }
  }, []);

  // Tabs stay mounted once opened (no reloading when switching). Refresh / changes bump reloadKey → they re-fetch quietly.
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [visited, setVisited] = useState<Set<FinancialReportsTabId>>(new Set());
  useEffect(() => {
    setVisited((cur) => (cur.has(activeSubTab) ? cur : new Set(cur).add(activeSubTab)));
  }, [activeSubTab]);
  // load every tab the user can open as soon as the module opens
  useEffect(() => {
    if (!currentUser) return;
    const ids = getAllowedModuleTabIds(currentUser, 'financial-reports', FIN_TAB_IDS) as FinancialReportsTabId[];
    setVisited((cur) => new Set([...cur, ...ids]));
  }, [currentUser]);
  const refreshAll = () => {
    setRefreshing(true);
    setReloadKey((k) => k + 1);
    setTimeout(() => setRefreshing(false), 900);
  };
  const onChanged = () => setReloadKey((k) => k + 1);

  const toggleSidebar = () => {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);
    localStorage.setItem('financialReportsSidebarCollapsed', String(nextState));
  };

  const handleLogin = (user: any) => {
    setIsAuthenticated(true);
    setCurrentUser(user);
    if (user.name) {
      setUserInitial(user.name.charAt(0).toUpperCase());
    }
    localStorage.setItem('currentUser', JSON.stringify(user));

    // Check permission on login
    if (isAdminRole(user, 'financial-reports')) {
      setIsAllowed(true);
    } else {
      try {
        const roleStr = user.role || '';
        if (roleStr) {
          const perms = JSON.parse(roleStr);
          if (perms.systems) {
            setIsAllowed(perms.systems.includes('financial-reports'));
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
    const allowedTabs = getAllowedModuleTabIds(user, 'financial-reports', FIN_TAB_IDS);
    if (allowedTabs.length > 0 && !allowedTabs.includes('upload')) {
      setActiveSubTab(allowedTabs[0] as FinancialReportsTabId);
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
          <p className="text-slate-500 mt-2 font-medium">You do not have permission to access the Financial Reports module.</p>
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
              <BarChart3 className="w-6 h-6 text-white" />
            </div>
            {!isCollapsed && (
              <div className="animate-in fade-in duration-300">
                <h2 className="text-lg font-bold tracking-tight text-slate-900">Financial Reports</h2>
              </div>
            )}
          </div>
        </div>

        <nav className="flex-1 mt-4 overflow-y-auto no-scrollbar px-3 space-y-1">
          {FIN_TABS.filter((tab) =>
            getAllowedModuleTabIds(currentUser, 'financial-reports', FIN_TAB_IDS).includes(tab.id)
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id)}
                onMouseEnter={(e) => { if (isCollapsed) { const r = e.currentTarget.getBoundingClientRect(); setHoveredTab({ label: tab.label, top: r.top + r.height / 2 - 12 }); } }}
                onMouseLeave={() => setHoveredTab(null)}
                className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'px-4'} py-3.5 rounded-xl transition-all duration-200 group relative cursor-pointer ${isActive
                    ? 'bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-white shadow-lg shadow-[#D4AF37]/30 border-l-4 border-[#D4AF37] font-bold'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                  }`}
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

        <div className={`p-4 border-t border-slate-100 mt-auto flex ${isCollapsed ? 'flex-col' : 'flex-row'} items-center justify-center gap-2 shrink-0`}>
          <button
            onClick={refreshAll}
            className="flex items-center justify-center w-10 h-10 hover:bg-slate-100 rounded-xl transition-all duration-200 text-slate-500 hover:text-slate-800 cursor-pointer"
            title="Refresh data"
          >
            <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={toggleSidebar}
            className="flex items-center justify-center w-10 h-10 hover:bg-slate-100 rounded-xl transition-all duration-200 text-slate-500 cursor-pointer"
            title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {isCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
          </button>
        </div>

        {hoveredTab && isCollapsed && (
          <div className="fixed z-[100] flex items-center pointer-events-none animate-in fade-in slide-in-from-left-2 duration-200" style={{ top: hoveredTab.top - 2, left: 70 }}>
            <div className="w-2 h-2 bg-white border-l border-b border-[#B8860B] rotate-45 -mr-1 z-10 relative" />
            <div className="bg-white border border-[#B8860B] text-slate-900 px-3 py-1.5 rounded-lg shadow-xl text-[13px] font-bold tracking-wide relative z-0 whitespace-nowrap">{hoveredTab.label}</div>
          </div>
        )}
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
              <BarChart3 className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <h1 className="font-black text-slate-800 text-base">BHS FINANCE</h1>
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
              <BarChart3 className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">Financial Reports</h2>
          </div>

          <nav className="flex-1 mt-4 overflow-y-auto no-scrollbar px-3 space-y-1">
            {FIN_TABS.filter((tab) =>
              getAllowedModuleTabIds(currentUser, 'financial-reports', FIN_TAB_IDS).includes(tab.id)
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
          <div className="p-4 border-t border-slate-100 shrink-0">
            <button
              onClick={refreshAll}
              className="w-full flex items-center justify-center gap-2 h-10 hover:bg-slate-100 rounded-xl text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="text-sm font-semibold">Refresh</span>
            </button>
          </div>
        </aside>

        {/* Main Content Component Area */}
        <main className="flex-grow p-4 md:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500">
            {visited.has('upload') && (
              <div className={activeSubTab === 'upload' ? '' : 'hidden'}>
                <TabLoaderActiveContext.Provider value={activeSubTab === 'upload'}>
                  <UploadTab canEdit={canEdit} permsReady={permsReady} reloadKey={reloadKey} onChanged={onChanged} />
                </TabLoaderActiveContext.Provider>
              </div>
            )}
            {visited.has('manage') && (
              <div className={activeSubTab === 'manage' ? '' : 'hidden'}>
                <TabLoaderActiveContext.Provider value={activeSubTab === 'manage'}>
                  <ManageTab canEdit={canEdit} permsReady={permsReady} reloadKey={reloadKey} onChanged={onChanged} />
                </TabLoaderActiveContext.Provider>
              </div>
            )}
            {visited.has('comparison') && (
              <div className={activeSubTab === 'comparison' ? '' : 'hidden'}>
                <TabLoaderActiveContext.Provider value={activeSubTab === 'comparison'}>
                  <ComparisonTab reloadKey={reloadKey} />
                </TabLoaderActiveContext.Provider>
              </div>
            )}
            {visited.has('breakeven') && (
              <div className={activeSubTab === 'breakeven' ? '' : 'hidden'}>
                <TabLoaderActiveContext.Provider value={activeSubTab === 'breakeven'}>
                  <BreakEvenTab reloadKey={reloadKey} />
                </TabLoaderActiveContext.Provider>
              </div>
            )}
            {visited.has('pnl') && (
              <div className={activeSubTab === 'pnl' ? '' : 'hidden'}>
                <TabLoaderActiveContext.Provider value={activeSubTab === 'pnl'}>
                  <PnlTab reloadKey={reloadKey} />
                </TabLoaderActiveContext.Provider>
              </div>
            )}
          </div>
        </main>
      </div>

    </div>
  );
}
