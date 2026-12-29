'use client';

// Paper-form look for the web (A4 sheet, navy header with the logo lockup, bilingual labels, section bars, checkboxes, empty signature boxes).
// The three paper forms (Payment Request, Expense Declaration, Custody Settlement) are built from these pieces.

import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import { formatDate } from './FormsUtils';
import { LOGOS } from '@/app/Components/Company/Company';

/** true while the sheet is drawn for the PDF (plain read-only text, no input look) */
const PrintCtx = createContext(false);

export const PAPER_NAVY = '#12304f';

export function PaperSheet({ titleEn, titleAr, children, print = false }: { titleEn: string; titleAr: string; children: ReactNode; print?: boolean }) {
  return (
    <PrintCtx.Provider value={print}>
    <div className={print ? '' : 'overflow-x-auto pb-4'}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap');`}</style>
      <div
        className={print ? 'bg-white' : 'mx-auto bg-white border border-slate-300 shadow-lg'}
        style={{ width: 794, minHeight: 1123, fontFamily: "'Cairo','Segoe UI',Tahoma,sans-serif", color: '#111', display: 'flex', flexDirection: 'column' }}
      >
        <div style={{ background: PAPER_NAVY, height: 108, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 40px', flex: 'none' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGOS.lockupLight} alt="Al Marai Al Arabia · Swiftline FMCG" style={{ height: 62, width: 'auto' }} />
          <div style={{ textAlign: 'right', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
            <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: 1.5, lineHeight: 1.25, paddingBottom: 5, marginBottom: 5, borderBottom: '1px solid #6f8fb0', whiteSpace: 'nowrap' }}>{titleEn}</div>
            <div dir="rtl" lang="ar" style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.35 }}>{titleAr}</div>
          </div>
        </div>
        <div style={{ padding: '16px 40px 24px', display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>{children}</div>
      </div>
    </div>
    </PrintCtx.Provider>
  );
}

export function Row({ children, gap = 12 }: { children: ReactNode; gap?: number }) {
  return <div style={{ display: 'flex', gap, alignItems: 'stretch' }}>{children}</div>;
}

export function Bar({ en, ar }: { en: string; ar: string }) {
  return (
    <div style={{ background: '#ececec', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '3px 10px', fontSize: 13, fontWeight: 700, borderRadius: 3 }}>
      <span>{en}</span>
      <span dir="rtl" lang="ar">{ar}</span>
    </div>
  );
}

export function Field({ en, ar, children }: { en: string; ar: string; children: ReactNode }) {
  return (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, fontWeight: 600, lineHeight: 1.4 }}>
        <span>{en}</span>
        <span dir="rtl" lang="ar" style={{ fontSize: 13 }}>{ar}</span>
      </div>
      {children}
    </div>
  );
}

const boxStyle = (error?: boolean, readOnly?: boolean): CSSProperties => ({
  width: '100%',
  border: `1px solid ${error ? '#dc2626' : '#666'}`,
  background: error ? '#fef2f2' : readOnly ? '#f6f6f6' : '#fff',
  padding: '0 8px',
  fontSize: 13,
  fontFamily: 'inherit',
  color: readOnly ? '#555' : '#111',
  outline: 'none',
  borderRadius: 3,
});

/** one text box of the paper (a taller height makes it a multi-line box) */
export function Box({
  value, onChange, error, readOnly, type = 'text', height = 27, placeholder, inputMode,
}: {
  value: string;
  onChange?: (v: string) => void;
  error?: boolean;
  readOnly?: boolean;
  type?: string;
  height?: number;
  placeholder?: string;
  inputMode?: 'text' | 'decimal' | 'numeric';
}) {
  const print = useContext(PrintCtx);
  if (print) {
    return (
      <div
        dir="auto"
        style={{ ...boxStyle(false, false), height, boxSizing: 'border-box', padding: height > 40 ? '6px 8px' : '0 8px', display: 'flex', alignItems: height > 40 ? 'flex-start' : 'center', whiteSpace: 'pre-wrap', overflow: 'hidden', lineHeight: 1.5, background: '#fff', color: '#111' }}
      >
        <span style={{ width: '100%' }}>{type === 'date' ? formatDate(value) : value}</span>
      </div>
    );
  }
  if (height > 40) {
    return (
      <textarea
        dir="auto"
        value={value}
        readOnly={readOnly}
        placeholder={placeholder}
        onChange={(e) => onChange?.(e.target.value)}
        style={{ ...boxStyle(error, readOnly), height, padding: '6px 8px', resize: 'none', lineHeight: 1.5 }}
      />
    );
  }
  return (
    <input
      dir="auto"
      type={type}
      value={value}
      readOnly={readOnly}
      placeholder={placeholder}
      inputMode={inputMode}
      onChange={(e) => onChange?.(e.target.value)}
      style={{ ...boxStyle(error, readOnly), height }}
    />
  );
}

export interface CheckOption {
  value: string;
  en: string;
  ar: string;
}

/** checkbox group; single choice unless multi (click a ticked one again to clear it) */
export function Checks({ options, value, onChange, multi, error, cols = 2 }: { options: CheckOption[]; value: string[]; onChange: (v: string[]) => void; multi?: boolean; error?: boolean; cols?: 2 | 3 }) {
  const toggle = (v: string) => {
    const on = value.includes(v);
    onChange(multi ? (on ? value.filter((x) => x !== v) : [...value, v]) : on ? [] : [v]);
  };
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 12px', padding: error ? 4 : 0, outline: error ? '1px solid #dc2626' : 'none' }}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button key={o.value} type="button" onClick={() => toggle(o.value)} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, textAlign: 'left', width: cols === 3 ? 'calc(33.33% - 8px)' : 'calc(50% - 6px)', background: 'none', border: 0, padding: 0, cursor: 'pointer', fontFamily: 'inherit' }}>
            <span style={{ width: 14, height: 14, flex: 'none', borderRadius: 2, border: '1.5px solid #333', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, lineHeight: 1, fontWeight: 900 }}>{on ? '✓' : ''}</span>
            <span>{o.en}</span>
            <span style={{ color: '#999' }}>|</span>
            <span dir="rtl" lang="ar">{o.ar}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Declaration({ en, ar }: { en: string; ar: string }) {
  return (
    <div style={{ border: '1px solid #666', borderRadius: 3, background: '#f7f7f7', padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ fontSize: 12, lineHeight: 1.5 }}>{en}</div>
      <div dir="rtl" lang="ar" style={{ fontSize: 13, lineHeight: 1.6 }}>{ar}</div>
    </div>
  );
}

/** empty signature boxes (title on top, an empty box to sign in) */
export function Signatures({ labels, height = 110 }: { labels: string[]; height?: number }) {
  return (
    <Row gap={8}>
      {labels.map((l) => (
        <div key={l} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.35 }}>{l}</div>
          <div style={{ height, border: '1px solid #666', borderRadius: 3, background: '#fff' }} />
        </div>
      ))}
    </Row>
  );
}

/** Reference No. box: assigned by the system when the form is saved */
export function RefBox({ refNo }: { refNo?: string | null }) {
  return <Box value={refNo || ''} readOnly placeholder="Auto · assigned on save | تلقائي عند الحفظ" />;
}

export const parseMoney = (v: string) => Math.round((Number(String(v).replace(/,/g, '')) || 0) * 100) / 100;

/** live thousands separators while typing: "5305.5" → "5,305.5" (max 2 decimals) */
export function formatTyping(raw: string): string {
  let v = raw.replace(/[^\d.]/g, '');
  const dot = v.indexOf('.');
  if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  const [int, dec] = v.split('.');
  const intFmt = (int.replace(/^0+(?=\d)/, '') || (dec !== undefined ? '0' : '')).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dec !== undefined ? `${intFmt}.${dec}` : intFmt;
}
