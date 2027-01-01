'use client';

// One sidebar tab that holds a few related Admin screens, with equal switch buttons on top.
// A screen loads the first time it is opened and keeps its state while you switch.
import { useState, type ComponentType, type ReactNode } from 'react';
import TabPanel, { useTabActive } from '@/app/Components/Layout/TabPanel';

export type GroupItem = { id: string; label: string; icon: ComponentType<{ className?: string }>; content: ReactNode };

export default function TabGroup({ items }: { items: GroupItem[] }) {
  const [view, setView] = useState(items[0].id);
  const [visited, setVisited] = useState<Set<string>>(() => new Set([items[0].id]));
  const onScreen = useTabActive();

  const open = (id: string) => {
    setView(id);
    setVisited((prev) => new Set(prev).add(id));
  };

  return (
    <div className="space-y-5">
      <div className="max-w-[1600px] mx-auto px-4 md:px-6">
        <div className="grid grid-flow-row sm:grid-flow-col sm:auto-cols-fr gap-1 p-1 bg-white border border-slate-200 rounded-2xl shadow-sm">
          {items.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => open(id)}
              className={`flex items-center justify-center gap-2 h-11 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${view === id ? 'bg-[#0a0f1d] text-[#C4A052] shadow-md' : 'text-slate-500 hover:bg-slate-100'}`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {items.map((item) => (
        <TabPanel key={item.id} tabId={item.id} activeTab={onScreen ? view : ''} isVisited={visited.has(item.id)}>
          {item.content}
        </TabPanel>
      ))}
    </div>
  );
}
