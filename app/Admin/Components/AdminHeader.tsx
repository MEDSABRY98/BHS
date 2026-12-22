// Admin module — the one header of all its tabs, and the styles that go inside it (navy + gold).
import type { ComponentType, ReactNode } from 'react';

export const HEADER_INPUT =
  'w-full h-11 pl-10 pr-4 rounded-xl bg-white/10 border border-white/10 text-sm font-semibold text-white placeholder:text-white/40 outline-none transition-all focus:bg-white/15 focus:border-[#C4A052] focus:ring-4 focus:ring-[#C4A052]/20';
export const HEADER_BUTTON =
  'h-11 px-5 rounded-xl bg-[#C4A052] text-[#0a0f1d] text-sm font-black flex items-center justify-center gap-2 transition-all hover:bg-[#d4b163] active:scale-95 disabled:opacity-50 shrink-0';

export default function AdminHeader({
  icon: Icon,
  title,
  subtitle,
  leading,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  title: ReactNode;
  subtitle?: ReactNode;
  /** before the icon (a back button) */
  leading?: ReactNode;
  /** right side: search, main button */
  children?: ReactNode;
}) {
  return (
    <header className="rounded-3xl bg-[#0a0f1d] px-5 py-5 md:px-7 md:py-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {leading}
          <span className="w-12 h-12 rounded-2xl bg-[#C4A052]/15 border border-[#C4A052]/30 text-[#C4A052] flex items-center justify-center shrink-0">
            <Icon className="w-6 h-6" />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-white truncate">{title}</h1>
            {subtitle && <p className="text-sm font-medium text-white/50 mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {children && <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full lg:w-auto">{children}</div>}
      </div>
    </header>
  );
}
