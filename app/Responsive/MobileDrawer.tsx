'use client';

import { Menu } from 'lucide-react';
import { useState, type ReactNode } from 'react';

/**
 * Below 1024px: a top bar with the menu button, and the module sidebar as a drawer.
 * The page hides its fixed sidebar with `hidden lg:block` and leaves room for the bar with `max-lg:pt-14`.
 * The drawer moves with `left`, not transform, so the filter dialogs inside the sidebar stay full screen.
 */
export default function MobileDrawer({ title, children }: { title: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="lg:hidden">
      <header className="fixed top-0 inset-x-0 z-30 h-14 px-4 flex items-center bg-white border-b border-slate-200 shadow-sm">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Sidebar"
          className="p-2.5 text-slate-600 rounded-xl hover:bg-slate-100"
        >
          <Menu className="w-6 h-6" />
        </button>
        <span className="ml-3 text-lg font-extrabold text-slate-800 tracking-tight">{title}</span>
      </header>

      {open && <div className="fixed inset-0 z-40 bg-black/50" onClick={close} />}
      <aside className={`fixed inset-y-0 z-50 w-72 bg-white transition-[left] duration-300 ${open ? 'left-0' : '-left-72'}`}>
        {children(close)}
      </aside>
    </div>
  );
}
