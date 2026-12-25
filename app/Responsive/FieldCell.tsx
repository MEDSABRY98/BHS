import type { ReactNode } from 'react';

/**
 * One box of an entry line. From 640px up it adds nothing (display: contents);
 * on phones it writes the box's name above it, in place of the table header.
 */
export default function FieldCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents max-sm:block max-sm:min-w-0">
      <span className="hidden max-sm:block mb-1 text-center text-[10px] font-black uppercase tracking-wider text-slate-400">{label}</span>
      {children}
    </div>
  );
}
