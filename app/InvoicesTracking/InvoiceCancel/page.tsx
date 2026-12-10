'use client';

import { useState } from 'react';
import { Archive, PenLine } from 'lucide-react';
import InvoiceCancelEntryTab from './EntryTab';
import InvoiceCancelArchiveTab from './ArchiveTab';

export default function InvoiceCancelPage() {
  const [tab, setTab] = useState<'entry' | 'archive'>('entry');
  return (
    <div className="space-y-8">
      <div className="inline-grid grid-cols-2 gap-1 p-1 bg-slate-100/80 rounded-xl">
        {([['entry', 'Entry', PenLine], ['archive', 'Archive', Archive]] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-7 h-10 inline-flex items-center justify-center gap-2 text-sm font-semibold rounded-lg transition-all ${tab === id ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]' : 'text-slate-500 hover:text-slate-800'}`}
          >
            <Icon className={`w-4 h-4 ${tab === id ? 'text-[#D4AF37]' : ''}`} />
            {label}
          </button>
        ))}
      </div>
      {/* the entry stays mounted so a half-filled form is not lost when looking at the archive */}
      <div className={tab === 'entry' ? '' : 'hidden'}>
        <InvoiceCancelEntryTab />
      </div>
      {tab === 'archive' && <InvoiceCancelArchiveTab />}
    </div>
  );
}
