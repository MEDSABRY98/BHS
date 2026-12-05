'use client';

import { useMemo, useState } from 'react';
import { LayoutDashboard, Layers, Crosshair, Boxes, Users, UserCheck, CalendarRange, Gift, ArrowLeft, ChevronLeft, ChevronRight, X, RefreshCcw, PieChart, Presentation, Loader2, Wallet, LucideIcon } from 'lucide-react';
import { SalesFilterButton } from '@/app/SalesAnalysis/Model/SalesFilters';
import { getAllowedFinSalesTabIds, FinSalesTabId, FIN_SALES_TABS } from './FinSalesTabAccess';

const ICONS: Record<FinSalesTabId, LucideIcon> = {
  overview: LayoutDashboard, categories: Layers, profitability: Crosshair, products: Boxes,
  salespersons: UserCheck, customers: Users, trends: CalendarRange, leakage: Gift, expenses: Wallet,
};

interface Props {
  activeTab: string;
  onTabChange: (tab: string) => void;
  currentUser?: any;
  lastUpdated?: string | null;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onCloseMobile?: () => void;
  onRefresh?: () => void;
  onExportReport?: () => void;
  exporting?: boolean;
}

export default function FinSalesSidebar({ activeTab, onTabChange, currentUser, lastUpdated, isCollapsed, onToggleCollapse, onCloseMobile, onRefresh, onExportReport, exporting }: Props) {
  const [hovered, setHovered] = useState<{ label: string; top: number } | null>(null);
  const tabs = useMemo(() => {
    const allowed = new Set(getAllowedFinSalesTabIds(currentUser));
    return FIN_SALES_TABS.filter(t => allowed.has(t.id));
  }, [currentUser]);

  return (
    <div className="flex flex-col h-full bg-white text-slate-800 border-r border-slate-200">
      {onCloseMobile && (
        <button onClick={onCloseMobile} className="absolute right-4 top-4 p-2 text-slate-400 hover:text-slate-800 lg:hidden" title="Close Sidebar"><X className="w-6 h-6" /></button>
      )}

      <div className={`${isCollapsed ? 'px-2' : 'px-6'} pt-6 pb-2 shrink-0 transition-all duration-300`}>
        <button onClick={() => (window.location.href = '/')}
          className={`flex items-center justify-center ${isCollapsed ? 'gap-0' : 'gap-3'} py-2.5 text-[#B8860B] hover:text-[#D4AF37] transition-all duration-200 group w-full cursor-pointer bg-slate-50 rounded-xl border border-slate-100 hover:bg-slate-100`}
          title={isCollapsed ? 'Back to Home' : undefined}>
          <ArrowLeft className="w-5 h-5 shrink-0 group-hover:-translate-x-1 transition-transform" />
          {!isCollapsed && <span className="text-xs font-black uppercase tracking-[0.2em] whitespace-nowrap">Back Home</span>}
        </button>
      </div>

      <div className={`px-4 ${isCollapsed ? 'py-4' : 'pt-2 pb-6'} shrink-0 flex flex-col items-center justify-center transition-all duration-300 border-b border-slate-100`}>
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 bg-gradient-to-br from-[#D4AF37] to-[#B8860B] rounded-2xl flex items-center justify-center mb-3 shadow-lg shadow-[#D4AF37]/30 transition-all duration-300">
            <PieChart className="w-6 h-6 text-white" />
          </div>
          {!isCollapsed && <div className="animate-in fade-in duration-300"><h2 className="text-lg font-bold tracking-tight text-slate-900">Financial Sales</h2></div>}
        </div>
      </div>

      <nav className="flex-1 mt-4 overflow-y-auto no-scrollbar px-3 space-y-1">
        {tabs.map(tab => {
          const Icon = ICONS[tab.id];
          const active = activeTab === tab.id;
          return (
            <button key={tab.id}
              onMouseEnter={e => { if (isCollapsed) { const r = e.currentTarget.getBoundingClientRect(); setHovered({ label: tab.label, top: r.top + r.height / 2 - 12 }); } }}
              onMouseLeave={() => setHovered(null)}
              onClick={() => { onTabChange(tab.id); onCloseMobile?.(); }}
              className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'px-4'} py-3.5 rounded-xl transition-all duration-200 group relative ${
                active ? 'bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-white shadow-lg shadow-[#D4AF37]/30 font-bold' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'}`}>
              <Icon className={`w-5 h-5 shrink-0 ${isCollapsed ? '' : 'mr-3'} ${active ? 'text-white' : 'group-hover:text-[#B8860B]'}`} />
              {!isCollapsed && <span className="text-sm tracking-wide whitespace-nowrap overflow-hidden text-left">{tab.label}</span>}
              {!isCollapsed && active && <ChevronRight className="w-4 h-4 ml-auto text-white" />}
            </button>
          );
        })}
      </nav>


      <div className={`p-4 border-t border-slate-100 mt-auto flex ${isCollapsed ? 'flex-col items-center mx-auto' : 'flex-row justify-center'} gap-2 shrink-0`}>
        <button onClick={onToggleCollapse} className="flex items-center justify-center w-10 h-10 hover:bg-slate-100 rounded-xl transition-all text-slate-500 border border-slate-200 shrink-0" title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}>
          {isCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
        </button>
        <SalesFilterButton fixedSize />
        {onRefresh && (
          <button onClick={onRefresh} className="flex items-center justify-center w-10 h-10 hover:bg-slate-100 rounded-xl transition-all text-slate-500 border border-slate-200 shrink-0 group" title="Refresh data">
            <RefreshCcw className="w-5 h-5 group-hover:rotate-180 transition-transform duration-500" />
          </button>
        )}
        {onExportReport && (
          <button onClick={onExportReport} disabled={exporting} className="flex items-center justify-center w-10 h-10 hover:bg-slate-100 rounded-xl transition-all text-slate-500 border border-slate-200 shrink-0 disabled:opacity-60" title="Export report (PDF)">
            {exporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Presentation className="w-5 h-5" />}
          </button>
        )}
      </div>

      {hovered && isCollapsed && (
        <div className="fixed z-[100] flex items-center pointer-events-none animate-in fade-in slide-in-from-left-2 duration-200" style={{ top: hovered.top - 2, left: 70 }}>
          <div className="w-2 h-2 bg-white border-l border-b border-[#B8860B] rotate-45 -mr-1 z-10 relative" />
          <div className="bg-white border border-[#B8860B] text-slate-900 px-3 py-1.5 rounded-lg shadow-xl text-[13px] font-bold tracking-wide relative z-0 whitespace-nowrap">{hovered.label}</div>
        </div>
      )}
    </div>
  );
}
