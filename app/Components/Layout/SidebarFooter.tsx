'use client';

import React, { createContext, useContext, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Filter, RefreshCw } from 'lucide-react';

/**
 * One shared look for the bottom row of every sidebar:
 * collapse / expand, filter, refresh (+ optional extra action buttons).
 */
const BASE =
  'relative flex items-center justify-center w-10 h-10 rounded-xl border transition-all duration-200 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';
export const SIDEBAR_ICON_BTN = `${BASE} border-slate-200 text-slate-500 hover:bg-slate-100`;
const SIDEBAR_ICON_BTN_DARK = `${BASE} border-white/10 text-emerald-400 hover:bg-white/10`;

const DarkCtx = createContext(false);
const useBtn = () => (useContext(DarkCtx) ? SIDEBAR_ICON_BTN_DARK : SIDEBAR_ICON_BTN);

export function SidebarFooter({
  isCollapsed,
  dark = false,
  children,
}: {
  isCollapsed: boolean;
  /** for the few sidebars that still use the dark theme */
  dark?: boolean;
  children: React.ReactNode;
}) {
  return (
    <DarkCtx.Provider value={dark}>
    <div
      className={`p-4 border-t ${dark ? 'border-white/5' : 'border-slate-100'} mt-auto flex flex-wrap ${
        isCollapsed ? 'flex-col items-center' : 'flex-row justify-center'
      } gap-2 shrink-0`}
    >
      {children}
    </div>
    </DarkCtx.Provider>
  );
}

export function SidebarCollapseButton({
  isCollapsed,
  onToggle,
}: {
  isCollapsed: boolean;
  onToggle: () => void;
}) {
  const btn = useBtn();
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`${btn} hidden lg:flex`}
      title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
    >
      {isCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
    </button>
  );
}

export function SidebarFilterButton({
  onClick,
  active = false,
  title = 'Filters',
  onMouseEnter,
  onMouseLeave,
}: {
  onClick: () => void;
  active?: boolean;
  title?: string;
  onMouseEnter?: React.MouseEventHandler<HTMLButtonElement>;
  onMouseLeave?: React.MouseEventHandler<HTMLButtonElement>;
}) {
  const btn = useBtn();
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`${btn} ${active ? 'bg-amber-50 border-amber-300 text-[#B8860B]' : ''}`}
      title={title}
    >
      <Filter className="w-5 h-5" />
      {active && (
        <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-amber-400 border-2 border-white" />
      )}
    </button>
  );
}

/**
 * Refresh button. When a sidebar's page gives no refresh handler the button
 * still works: it re-fetches the current route.
 */
export function SidebarRefreshButton({
  onClick,
  refreshing = false,
  disabled = false,
  title = 'Refresh Data',
}: {
  onClick?: () => void | Promise<unknown>;
  refreshing?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  const btn = useBtn();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const spinning = refreshing || busy;

  const handle = async () => {
    if (onClick) {
      await onClick();
      return;
    }
    setBusy(true);
    router.refresh();
    setTimeout(() => setBusy(false), 800);
  };

  return (
    <button
      type="button"
      onClick={() => void handle()}
      disabled={disabled || spinning}
      className={btn}
      title={spinning ? 'Refreshing...' : title}
    >
      <RefreshCw className={`w-5 h-5 ${spinning ? 'animate-spin text-[#D4AF37]' : ''}`} />
    </button>
  );
}

/** Any other icon action (export, etc.) in the same look. */
export function SidebarActionButton({
  onClick,
  title,
  disabled = false,
  loading = false,
  children,
  className = '',
}: {
  onClick: () => void;
  title: string;
  disabled?: boolean;
  loading?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const btn = useBtn();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className={`${btn} ${className}`}
      title={title}
    >
      {children}
    </button>
  );
}
