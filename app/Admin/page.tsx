'use client';

import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import { Fragment, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { MapPinned, Menu, PenLine, Shield, ShieldCheck, Users } from 'lucide-react';
import TabGroup from './Components/TabGroup';
import UserActivityTab from './Tabs/UserActivityTab';
import AdminControlTab from './Tabs/AdminControlTab';
import ModuleAdminsTab from './Tabs/ModuleAdminsTab';
import AreaManagersTab from './Tabs/AreaManagersTab';
import UsersTab from './Tabs/UsersTab';
import SignatoriesTab from './Tabs/SignatoriesTab';
import AppVersionsTab from './Tabs/AppVersionsTab';
import ModuleSidebar from '@/app/Components/Layout/ModuleSidebar';
import TabPanel from '@/app/Components/Layout/TabPanel';
import { restoreSessionUser } from '@/app/Components/Auth/SessionClient';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';

export default function AdminControlPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('admin-control');
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(new Set(['admin-control']));
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  // Refresh: the tabs load their own data, so they are mounted again (a new key) and read it afresh
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refreshTabs = () => {
    setRefreshing(true);
    setReloadKey((k) => k + 1);
    setTimeout(() => setRefreshing(false), 700);
  };
  const router = useRouter();

  useEffect(() => {
    const stored = localStorage.getItem('adminSidebarCollapsed');
    if (stored === 'false') {
      setIsSidebarCollapsed(false);
    }
  }, []);

  useEffect(() => {
    const validateAndSetUser = async () => {
      setIsLoading(true);
      const user = await restoreSessionUser();
      if (user) {
        setCurrentUser(user);
        setIsAuthenticated(true);
        if (!isAdminRole(user)) {
          router.push('/');
        }
      }
      setTimeout(() => setIsLoading(false), 800);
    };

    void validateAndSetUser();
  }, [router]);

  const handleLogin = (user: any) => {
    setIsAuthenticated(true);
    setCurrentUser(user);
    localStorage.setItem('currentUser', JSON.stringify(user));
    if (!isAdminRole(user)) {
      router.push('/');
    }
  };

  useEffect(() => {
    setVisitedTabs((prev) => new Set(prev).add(activeTab));
  }, [activeTab]);

  const toggleSidebar = () => {
    const nextState = !isSidebarCollapsed;
    setIsSidebarCollapsed(nextState);
    localStorage.setItem('adminSidebarCollapsed', String(nextState));
  };

  const adminName = currentUser?.name || '';

  if (isLoading) {
    return <MainLoader />;
  }

  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} />;
  }

  if (!isAdminRole(currentUser)) {
    return null;
  }

  return (
    <div className="flex min-h-screen bg-[#F8F9FA] text-black">
      <aside
        className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 text-slate-800 fixed h-screen left-0 top-0 z-50 transition-all duration-300`}
      >
        <ModuleSidebar module="admin" showRefresh onRefresh={refreshTabs} refreshing={refreshing}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebar}
        />
      </aside>

      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-white text-slate-800 transition-transform duration-300 transform lg:hidden ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}
      >
        <ModuleSidebar module="admin" showRefresh onRefresh={refreshTabs} refreshing={refreshing}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isCollapsed={false}
          onToggleCollapse={() => { }}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
        />
      </aside>

      <div
        className={`flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}
      >
        <div className="lg:hidden p-4 flex items-center bg-white border-b border-slate-200">
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            className="p-2.5 text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-all"
          >
            <Menu className="w-6 h-6" />
          </button>
          <span className="ml-3 font-bold text-slate-800">Admin</span>
        </div>

        <div className="max-w-[95%] 2xl:max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 flex-1 w-full">
          <Fragment key={reloadKey}>
          <TabPanel tabId="users" activeTab={activeTab} isVisited={visitedTabs.has('users')}>
            <TabGroup
              items={[
                { id: 'accounts', label: 'Users', icon: Users, content: <UsersTab /> },
                { id: 'signatories', label: 'Signatories', icon: PenLine, content: <SignatoriesTab /> },
              ]}
            />
          </TabPanel>
          <TabPanel tabId="admin-control" activeTab={activeTab} isVisited={visitedTabs.has('admin-control')}>
            <TabGroup
              items={[
                { id: 'modules', label: 'Admin Control', icon: Shield, content: <AdminControlTab /> },
                { id: 'module-admins', label: 'Module Admins', icon: ShieldCheck, content: <ModuleAdminsTab /> },
                { id: 'area-managers', label: 'Area Managers', icon: MapPinned, content: <AreaManagersTab /> },
              ]}
            />
          </TabPanel>
          <TabPanel tabId="user-activity" activeTab={activeTab} isVisited={visitedTabs.has('user-activity')}>
            <UserActivityTab adminName={adminName} />
          </TabPanel>
          <TabPanel tabId="app-versions" activeTab={activeTab} isVisited={visitedTabs.has('app-versions')}>
            <AppVersionsTab />
          </TabPanel>
          </Fragment>
        </div>
      </div>
    </div>
  );
}
