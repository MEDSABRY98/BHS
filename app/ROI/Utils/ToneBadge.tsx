'use client';

import type { Tone } from './Types';

const CLASS: Record<Tone, string> = {
  green: 'bg-emerald-100 text-emerald-700',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-700',
  slate: 'bg-slate-100 text-slate-600',
};

export default function ToneBadge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`inline-block text-[11px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap ${CLASS[tone]}`}>{children}</span>;
}
