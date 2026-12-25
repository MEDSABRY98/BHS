'use client';

import { useState } from 'react';
import { ClipboardList, CheckCircle2, User, ClipboardCheck } from 'lucide-react';
import PendingDriverInvoices from './Components/PendingDriverInvoices';
import DeliveredDriverInvoices from './Components/DeliveredDriverInvoices';
import PendingCustomerInvoices from './Components/PendingCustomerInvoices';
import HandoverReports from './Components/DailyHandover';
import { useInvoicesTrackingReportsTabAudit } from '@/app/Admin/Audit/Model/InvoicesTrackingTabAudit';
import TabLoader from '@/app/Components/Loading/TabLoader';
import { useInvoicesTrackingData } from '../Context/InvoicesTrackingDataContext';

type ReportTab = 'pending' | 'pending-customer' | 'delivered' | 'handover';

export default function ReportsPage() {
  const [activeTab, setActiveTab] = useState<ReportTab>('pending');
  useInvoicesTrackingReportsTabAudit(activeTab);
  // a report is built the first time it is opened, then stays (so its choices are kept)
  const [opened, setOpened] = useState<ReportTab[]>(['pending']);
  if (!opened.includes(activeTab)) setOpened([...opened, activeTab]);
  const { loading } = useInvoicesTrackingData();

  // Loader only (no header / report buttons) until the LPO data is loaded
  if (loading) return <TabLoader />;

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-normal text-black tracking-tighter">
            Reports
          </h1>
        </div>
      </div>

      {/* Segmented Pill Selector (Report Types) */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-2 bg-white p-2 rounded-[2rem] border border-gray-100 shadow-sm w-full max-w-5xl mx-auto">
        <button
          onClick={() => setActiveTab('pending')}
          className={`flex items-center justify-center gap-3 px-6 py-3.5 rounded-[1.5rem] text-[10px] font-black uppercase tracking-[0.2em] transition-all duration-300 w-full cursor-pointer ${
            activeTab === 'pending'
              ? 'bg-black text-[#D4AF37] shadow-lg shadow-black/10'
              : 'text-gray-400 hover:text-black hover:bg-gray-50'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          Pending Invoices
        </button>

        <button
          onClick={() => setActiveTab('pending-customer')}
          className={`flex items-center justify-center gap-3 px-6 py-3.5 rounded-[1.5rem] text-[10px] font-black uppercase tracking-[0.2em] transition-all duration-300 w-full cursor-pointer ${
            activeTab === 'pending-customer'
              ? 'bg-black text-[#D4AF37] shadow-lg shadow-black/10'
              : 'text-gray-400 hover:text-black hover:bg-gray-50'
          }`}
        >
          <User className="w-4 h-4" />
          Pending Customer Invoices
        </button>

        <button
          onClick={() => setActiveTab('delivered')}
          className={`flex items-center justify-center gap-3 px-6 py-3.5 rounded-[1.5rem] text-[10px] font-black uppercase tracking-[0.2em] transition-all duration-300 w-full cursor-pointer ${
            activeTab === 'delivered'
              ? 'bg-black text-[#D4AF37] shadow-lg shadow-black/10'
              : 'text-gray-400 hover:text-black hover:bg-gray-50'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          Delivered Invoices
        </button>

        <button
          onClick={() => setActiveTab('handover')}
          className={`flex items-center justify-center gap-3 px-6 py-3.5 rounded-[1.5rem] text-[10px] font-black uppercase tracking-[0.2em] transition-all duration-300 w-full cursor-pointer ${
            activeTab === 'handover'
              ? 'bg-black text-[#D4AF37] shadow-lg shadow-black/10'
              : 'text-gray-400 hover:text-black hover:bg-gray-50'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          Daily Handover
        </button>
      </div>

      <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className={activeTab === 'pending' ? '' : 'hidden'}>
          {opened.includes('pending') && <PendingDriverInvoices />}
        </div>
        <div className={activeTab === 'pending-customer' ? '' : 'hidden'}>
          {opened.includes('pending-customer') && <PendingCustomerInvoices />}
        </div>
        <div className={activeTab === 'delivered' ? '' : 'hidden'}>
          {opened.includes('delivered') && <DeliveredDriverInvoices />}
        </div>
        <div className={activeTab === 'handover' ? '' : 'hidden'}>
          {opened.includes('handover') && <HandoverReports />}
        </div>
      </div>
    </div>
  );
}



