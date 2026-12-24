'use client';

import { ArrowLeft, Lock } from 'lucide-react';
import './DataState.css';

interface NoPermissionProps {
  title?: string;
  message?: string;
  /** true when the page has nothing else on it (no sidebar / header around it) */
  fullScreen?: boolean;
  /** hide the Back Home button */
  hideHome?: boolean;
}

/** The screen of a user who has an account but no permission for the module / tab / form (same look family as NoData and TabFetchError). */
export default function NoPermission({
  title = 'NO ACCESS',
  message = "You don't have permission to use this section.",
  fullScreen = false,
  hideHome = false,
}: NoPermissionProps) {
  return (
    <div className={`data-state-simple data-state-fade-in ${fullScreen ? '!min-h-screen bg-[#F8F9FA]' : ''}`.trim()}>
      <div className="relative mb-7">
        <div className="absolute inset-0 rounded-3xl bg-[#B8892A]/25 blur-2xl" aria-hidden />
        <div className="relative w-20 h-20 rounded-3xl bg-[#0a0f1d] border border-[#B8892A]/50 flex items-center justify-center shadow-xl shadow-slate-900/20">
          <Lock className="w-9 h-9 text-[#D4AF37]" strokeWidth={1.75} />
        </div>
      </div>
      <div className="data-state-title">{title}</div>
      <div className="w-10 h-0.5 rounded-full bg-gradient-to-r from-transparent via-[#B8892A] to-transparent mt-4" aria-hidden />
      <div className="data-state-message">{message}</div>
      {!hideHome && (
        <button type="button" className="data-state-reload" onClick={() => { window.location.href = '/'; }}>
          <ArrowLeft className="data-state-reload-icon" />
          Back Home
        </button>
      )}
    </div>
  );
}
