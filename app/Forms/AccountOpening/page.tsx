'use client';

// New Customer / Supplier: name, credit limit and payment term. Download the PDF and save it to the archive.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Building2, CalendarDays, RotateCcw, Truck, Users } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import { formatAmount, round2, uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext } from '../Shared/FormsArchiveTypes';
import { ACCOUNT_KINDS, ACCOUNT_OPENING_FORM_ID, kindLabel, type AccountKind, type AccountOpening } from './AccountOpeningTypes';

export default function AccountOpeningPage() {
  return (
    <FormShell<AccountOpening>
      formId={ACCOUNT_OPENING_FORM_ID}
      title="New Customer / Supplier"
      icon={Building2}
      maxWidth="max-w-[1100px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <AccountOpeningForm ctx={ctx} />}
      archiveGroupBy={(r) =>
        r.DATA?.KIND === 'supplier'
          ? { key: '1-supplier', label: 'Suppliers', noun: 'account', hideSum: true }
          : { key: '2-customer', label: 'Customers', noun: 'account', hideSum: true }
      }
      onDownload={async (r) => {
        const { generateAccountOpeningPdf } = await import('./AccountOpeningPdf');
        await generateAccountOpeningPdf(r.DATA);
      }}
    />
  );
}

const parseAmount = (v: string) => round2(Number(String(v).replace(/,/g, '')) || 0);

/** Live thousands separators while typing: "5305.5" → "5,305.5" (max 2 decimals). */
function formatTyping(raw: string): string {
  let v = raw.replace(/[^\d.]/g, '');
  const dot = v.indexOf('.');
  if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  const [int, dec] = v.split('.');
  const intFmt = (int.replace(/^0+(?=\d)/, '') || (dec !== undefined ? '0' : '')).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dec !== undefined ? `${intFmt}.${dec}` : intFmt;
}

const field =
  'w-full rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 placeholder:text-slate-300 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052] transition-all';
const labelCls = 'block text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-2';

function AccountOpeningForm({ ctx }: { ctx: FormEditorContext<AccountOpening> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA; // a saved form opened for edit
  const [date, setDate] = useState(init?.DATE || uaeToday());
  const [kind, setKind] = useState<AccountKind>(init?.KIND || 'customer');
  const [name, setName] = useState(init?.NAME || '');
  const [credit, setCredit] = useState(init?.CREDIT_LIMIT ? formatAmount(init.CREDIT_LIMIT) : '');
  const [paymentTerm, setPaymentTerm] = useState(init?.PAYMENT_TERM || '');
  const [errors, setErrors] = useState<Record<string, boolean>>({});

  const clearErr = (k: string) => setErrors((p) => ({ ...p, [k]: false }));
  const err = (k: string) => (errors[k] ? '!border-red-400 !bg-red-50/40' : '');
  const creditValue = parseAmount(credit);

  const reset = () => {
    setDate(uaeToday());
    setKind('customer');
    setName('');
    setCredit('');
    setPaymentTerm('');
    setErrors({});
  };

  /** the filled form, or null (fields highlighted) */
  const read = (): AccountOpening | null => {
    const errs: Record<string, boolean> = {};
    if (!date) errs.date = true;
    if (!name.trim()) errs.name = true;
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error('Fill the highlighted fields');
      return null;
    }
    return {
      DATE: date,
      KIND: kind,
      NAME: name.trim(),
      CREDIT_LIMIT: creditValue,
      PAYMENT_TERM: paymentTerm.trim(),
    };
  };

  // Save (shell header button)
  useEffect(() => {
    ctx.registerSave(() => {
      const f = read();
      return (
        f && {
          TITLE: `${kindLabel(f.KIND)} · ${f.NAME}`,
          DOC_DATE: f.DATE,
          AMOUNT: f.CREDIT_LIMIT || null,
          DATA: f,
          afterSave: async () => {
            const { generateAccountOpeningPdf } = await import('./AccountOpeningPdf');
            await generateAccountOpeningPdf(f);
          },
        }
      );
    });
  });

  return (
    <div className="space-y-4">
      {actionsEl &&
        createPortal(
          <button
            type="button"
            onClick={reset}
            className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 flex items-center justify-center"
            title="Clear"
            aria-label="Clear"
          >
            <RotateCcw className="w-4 h-4" />
          </button>,
          actionsEl,
        )}

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="h-1.5 bg-[#182E56]" />
        <div className="h-[2px] bg-[#C4A052]" />

        <div className="p-5 sm:p-7 space-y-6">
          {/* Date / Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className={`rounded-2xl bg-[#F5F7FB] border border-slate-100 px-4 py-3 block cursor-pointer focus-within:border-[#C4A052] focus-within:ring-4 focus-within:ring-[#C4A052]/15 transition-all ${err('date')}`}>
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 flex items-center gap-1.5">
                <CalendarDays className="w-3 h-3" /> Date
              </span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full bg-transparent text-base font-black text-slate-900 focus:outline-none" />
            </label>
            <div className="rounded-2xl bg-[#F5F7FB] border border-slate-100 px-4 py-3">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Account Type</p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {ACCOUNT_KINDS.map((k) => {
                  const sel = kind === k.id;
                  const Icon = k.id === 'customer' ? Users : Truck;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setKind(k.id)}
                      className={`h-8 rounded-lg text-xs font-black inline-flex items-center justify-center gap-1.5 transition-all ${
                        sel ? 'bg-[#182E56] text-[#C4A052]' : 'bg-white text-slate-500 border border-slate-200 hover:text-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {k.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Name */}
          <div>
            <label className={labelCls}>{kindLabel(kind)} Name *</label>
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                clearErr('name');
              }}
              dir="auto"
              maxLength={150}
              placeholder={`${kindLabel(kind)} full name`}
              className={`${field} h-12 px-4 ${err('name')}`}
            />
          </div>

          {/* Credit limit · Payment term */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Credit Limit (AED)</label>
              <input
                value={credit}
                onChange={(e) => setCredit(formatTyping(e.target.value))}
                onBlur={() => credit && setCredit(creditValue ? formatAmount(creditValue) : '')}
                inputMode="decimal"
                placeholder="0.00"
                className={`${field} h-12 px-4`}
              />
            </div>
            <div>
              <label className={labelCls}>Payment Term</label>
              <input value={paymentTerm} onChange={(e) => setPaymentTerm(e.target.value)} dir="auto" maxLength={60} placeholder="e.g. 60 days" className={`${field} h-12 px-4`} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
