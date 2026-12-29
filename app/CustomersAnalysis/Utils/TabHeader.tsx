import { allTabs } from './sidebarTabs';

// The one header of every Customers Analysis tab: same icon tile, same title as the sidebar
export default function TabHeader({ tabId }: { tabId: string }) {
  const tab = allTabs.find((t) => t.id === tabId);
  if (!tab) return null;
  const Icon = tab.icon;

  return (
    <div className="flex items-center gap-3 shrink-0">
      <span className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center">
        <Icon className="w-6 h-6" />
      </span>
      <h1 className="text-3xl font-normal text-slate-900 tracking-tight whitespace-nowrap">{tab.label}</h1>
    </div>
  );
}
