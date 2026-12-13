'use client';

// The file box every tool starts with: click to choose or drop a file. The file is read in the browser only.

import { useRef, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';

export default function UploadZone({
  accept,
  title,
  fileName,
  onFile,
}: {
  accept: string;
  title: string;
  fileName: string | null;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={`cursor-pointer rounded-3xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
        over ? 'border-[#C4A052] bg-[#C4A052]/10' : 'border-slate-300 bg-white hover:border-[#C4A052]'
      }`}
    >
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
      <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0a0f1d] text-[#D4AF37]">
        <FileSpreadsheet className="h-6 w-6" />
      </span>
      <span className="block text-base font-black text-slate-900">{fileName || title}</span>
      <span className="mt-1 block text-xs font-bold uppercase tracking-[0.18em] text-slate-400">{accept.replace(/\./g, '').replace(/,/g, ' / ')}</span>
    </div>
  );
}
