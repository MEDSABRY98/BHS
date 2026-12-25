'use client';

import TabPanel from '@/app/Components/Layout/TabPanel';
import ReportsTab from './Reports/ReportsTab';
import OverviewTab from './Overview/OverviewTab';
import RecordTab from './Record/RecordTab';
import { ICSessionProvider } from './Sessions/ICSessionContext';
import { type InventoryCountingTabId } from './Utils/Sidebar';

interface InventoryCountingTabProps {
  activeTab: InventoryCountingTabId;
  visitedTabs: Set<InventoryCountingTabId>;
  onTabChange?: (tab: InventoryCountingTabId) => void;
}

export default function InventoryCountingTab({ activeTab, visitedTabs }: InventoryCountingTabProps) {
  return (
    <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="min-h-[400px]">
        <ICSessionProvider>
          <TabPanel tabId="overview" activeTab={activeTab} isVisited={visitedTabs.has('overview')}>
            <OverviewTab active={activeTab === 'overview'} />
          </TabPanel>
          <TabPanel tabId="record" activeTab={activeTab} isVisited={visitedTabs.has('record')}>
            <RecordTab />
          </TabPanel>
        </ICSessionProvider>
        <TabPanel tabId="reports" activeTab={activeTab} isVisited={visitedTabs.has('reports')}>
          <ReportsTab active={activeTab === 'reports'} />
        </TabPanel>
      </div>
    </div>
  );
}
