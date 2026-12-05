import React from 'react';
import { BarChart3, FileText, LayoutDashboard, Clock, FileSpreadsheet, CalendarDays } from 'lucide-react';

type TabType = 'dashboard' | 'invoices' | 'notes' | 'overdue' | 'monthly';

interface TabsNavProps {
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
  notesCount: number;
}

export default function TabsNav({ activeTab, setActiveTab, notesCount }: TabsNavProps) {
  const tabs: { key: TabType; label: React.ReactNode; activeColor: string }[] = [
    { key: 'dashboard', label: '📊 Dashboard', activeColor: 'text-purple-700 border-purple-600 bg-purple-50' },
    { key: 'invoices', label: 'Invoices', activeColor: 'text-[#B8860B] border-[#D4AF37]/50 bg-amber-50' },
    { key: 'overdue', label: 'Overdue', activeColor: 'text-[#B8860B] border-[#D4AF37]/50 bg-amber-50' },
    { key: 'monthly', label: 'Monthly', activeColor: 'text-[#B8860B] border-[#D4AF37]/50 bg-amber-50' },
    { key: 'notes', label: <>Notes <span className="text-red-600">({notesCount})</span></>, activeColor: 'text-[#B8860B] border-[#D4AF37]/50 bg-amber-50' }
  ];

  return (
    <div className="mb-4 flex w-full border-b border-slate-200 bg-white shadow-sm rounded-t-xl overflow-hidden">
      {tabs.map(({ key, label, activeColor }) => (
        <button
          key={key}
          onClick={() => setActiveTab(key)}
          className={`flex-1 py-4 font-semibold transition-all duration-200 border-b-4 text-center ${
            activeTab === key
              ? activeColor
              : 'text-slate-500 border-transparent hover:text-slate-700 hover:bg-slate-50'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
