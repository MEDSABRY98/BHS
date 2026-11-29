'use client';
import { useState } from 'react';
import { ArrowLeft, CalendarClock, ChevronLeft, ChevronRight, FileSpreadsheet, LayoutGrid, History, X, RefreshCw } from 'lucide-react';

export type ReportsTabId = 'reports' | 'scheduled' | 'log';

interface Props {
  activeTab: ReportsTabId;
  onTabChange: (tab: ReportsTabId) => void;
  /** the Scheduled Reports + Send Log tabs (admins of the module only) */
  showScheduled: boolean;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onCloseMobile?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
}

const TABS = [
  { id: 'reports' as const, label: 'Reports', icon: LayoutGrid, admin: false },
  { id: 'scheduled' as const, label: 'Scheduled Reports', icon: CalendarClock, admin: true },
  { id: 'log' as const, label: 'Send Log', icon: History, admin: true },
];

export default function ReportsSidebar({ activeTab, onTabChange, showScheduled, isCollapsed, onToggleCollapse, onCloseMobile, onRefresh, refreshing = false }: Props) {
  const [hovered, setHovered] = useState<{ label: string; top: number } | null>(null);

  return (
    <div className="flex flex-col h-full bg-[#0a0f1d] text-white border-r border-amber-950/20">
      {onCloseMobile && (
        <button onClick={onCloseMobile} className="absolute right-4 top-4 p-2 text-slate-400 hover:text-white lg:hidden" title="Close Sidebar">
          <X className="w-6 h-6" />
        </button>
      )}

      <div className={`px-4 ${isCollapsed ? 'px-2' : 'px-6'} pt-6 pb-2 shrink-0 transition-all duration-300`}>
        <button
          onClick={() => (window.location.href = '/')}
          className={`flex items-center justify-center ${isCollapsed ? 'gap-0' : 'gap-3'} py-2.5 text-amber-500 hover:text-amber-400 transition-all duration-200 group w-full cursor-pointer bg-white/5 rounded-xl border border-white/10`}
          title={isCollapsed ? 'Back to Home' : undefined}
        >
          <ArrowLeft className="w-5 h-5 shrink-0 group-hover:-translate-x-1 transition-transform" />
          {!isCollapsed && <span className="text-xs font-black uppercase tracking-[0.2em] whitespace-nowrap overflow-hidden">Back Home</span>}
        </button>
      </div>

      <div className={`px-4 ${isCollapsed ? 'py-4' : 'pt-2 pb-6'} shrink-0 flex flex-col items-center justify-center transition-all duration-300 border-b border-white/5`}>
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 bg-gradient-to-br from-amber-500 to-yellow-600 rounded-2xl flex items-center justify-center mb-3 shadow-lg shadow-amber-950/50">
            <FileSpreadsheet className="w-6 h-6 text-white" />
          </div>
          {!isCollapsed && (
            <div className="animate-in fade-in duration-300">
              <h2 className="text-lg font-bold tracking-tight text-white leading-tight">Reports</h2>
            </div>
          )}
        </div>
      </div>

      <nav className="flex-1 mt-4 overflow-y-auto no-scrollbar px-3 space-y-1">
        {TABS.filter((t) => showScheduled || !t.admin).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onMouseEnter={(e) => {
                if (isCollapsed) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHovered({ label: tab.label, top: rect.top + rect.height / 2 - 12 });
                }
              }}
              onMouseLeave={() => setHovered(null)}
              onClick={() => {
                onTabChange(tab.id);
                if (onCloseMobile) onCloseMobile();
              }}
              className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'px-4'} py-3.5 rounded-xl transition-all duration-200 group relative ${
                isActive
                  ? 'bg-gradient-to-r from-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-950/40 border-l-4 border-amber-400 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className={`w-5 h-5 shrink-0 ${isCollapsed ? '' : 'mr-3'} ${isActive ? 'text-white' : 'group-hover:text-white'}`} />
              {!isCollapsed && <span className="text-sm tracking-wide whitespace-nowrap overflow-hidden text-left">{tab.label}</span>}
              {!isCollapsed && isActive && <ChevronRight className="w-4 h-4 ml-auto text-amber-300" />}
            </button>
          );
        })}
      </nav>

      <div className={`p-4 border-t border-white/5 mt-auto flex ${isCollapsed ? 'flex-col items-center gap-3' : 'justify-center gap-3'} shrink-0`}>
        <button
          onClick={onToggleCollapse}
          className="hidden lg:flex items-center justify-center w-10 h-10 hover:bg-white/10 rounded-xl transition-all duration-200 text-amber-400"
          title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
        >
          {isCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
        </button>
        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={refreshing}
            className="flex items-center justify-center w-10 h-10 hover:bg-white/10 rounded-xl transition-all duration-200 text-emerald-400 disabled:opacity-50"
            title="Refresh Data"
          >
            <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>

      {hovered && isCollapsed && (
        <div className="fixed z-[100] flex items-center pointer-events-none animate-in fade-in slide-in-from-left-2 duration-200" style={{ top: hovered.top - 2, left: 70 }}>
          <div className="w-2 h-2 bg-white border-l border-b border-[#B8860B] rotate-45 -mr-1 z-10 relative" />
          <div className="bg-white border border-[#B8860B] text-slate-900 px-3 py-1.5 rounded-lg shadow-xl text-[13px] font-bold tracking-wide relative z-0 whitespace-nowrap">
            {hovered.label}
          </div>
        </div>
      )}
    </div>
  );
}
