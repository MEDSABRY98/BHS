'use client';

// Payment Requisition: the paper form on screen (same look as the printed form). Reference No. is given by the system when saved.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Banknote, RotateCcw } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import { amountToWords, uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext } from '../Shared/FormsArchiveTypes';
import { Bar, Box, Checks, Field, PaperSheet, RefBox, Row, Signatures, formatTyping, parseMoney } from '../Shared/PaperForm';
import PaperEmployeeSection from '../Shared/PaperEmployeeSection';
import { emptyEmployee, type PaperEmployee } from '../Shared/PaperTypes';
import { APPROVALS, PAYMENT_METHODS, PAYMENT_REQUEST_FORM_ID, REQUEST_TYPES, type PaymentRequest } from './PaymentRequestTypes';

export default function PaymentRequestPage() {
  return (
    <FormShell<PaymentRequest>
      formId={PAYMENT_REQUEST_FORM_ID}
      title="Payment Request"
      icon={Banknote}
      maxWidth="max-w-[900px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <PaymentRequestForm ctx={ctx} />}
      onDownload={async (r) => {
        const { generatePaymentRequestPdf } = await import('./PaymentRequestPdf');
        await generatePaymentRequestPdf(r.DATA, r.REF_NO);
      }}
    />
  );
}

function PaymentRequestForm({ ctx }: { ctx: FormEditorContext<PaymentRequest> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA;
  const [date, setDate] = useState(init?.FORM_DATE || '');
  const [emp, setEmp] = useState<PaperEmployee>(init ? { EMP_ID: init.EMP_ID, EMP_NAME: init.EMP_NAME, DEPARTMENT: init.DEPARTMENT, JOB_TITLE: init.JOB_TITLE } : emptyEmployee());
  const [amount, setAmount] = useState(init?.AMOUNT ? String(init.AMOUNT).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '');
  const [type, setType] = useState<string[]>(init?.REQUEST_TYPE ? [init.REQUEST_TYPE] : []);
  const [method, setMethod] = useState<string[]>(init?.PAYMENT_METHOD ? [init.PAYMENT_METHOD] : []);
  const [purpose, setPurpose] = useState(init?.PURPOSE || '');
  const [party, setParty] = useState(init?.DISBURSING_PARTY || '');
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const clearErr = (k: string) => setErrors((p) => (p[k] ? { ...p, [k]: false } : p));

  const value = parseMoney(amount);
  const words = value > 0 ? amountToWords(value) : '';

  const reset = () => {
    setDate('');
    setEmp(emptyEmployee());
    setAmount('');
    setType([]);
    setMethod([]);
    setPurpose('');
    setParty('');
    setErrors({});
  };

  const read = (): PaymentRequest | null => {
    return {
      FORM_DATE: date,
      ...Object.fromEntries(Object.entries(emp).map(([k, v]) => [k, v.trim()])) as unknown as PaperEmployee,
      AMOUNT: value,
      AMOUNT_WORDS: words,
      REQUEST_TYPE: type[0],
      PAYMENT_METHOD: method[0],
      PURPOSE: purpose.trim(),
      DISBURSING_PARTY: party.trim(),
    };
  };

  useEffect(() => {
    ctx.registerSave(() => {
      const f = read();
      return (
        f && {
          TITLE: f.EMP_NAME ? `Payment Request · ${f.EMP_NAME}` : 'Payment Request',
          DOC_DATE: f.FORM_DATE || uaeToday(),
          AMOUNT: f.AMOUNT,
          DATA: f,
          afterSave: async (saved) => {
            const { generatePaymentRequestPdf } = await import('./PaymentRequestPdf');
            await generatePaymentRequestPdf(f, saved.REF_NO);
          },
        }
      );
    });
  });

  return (
    <>
      {actionsEl &&
        createPortal(
          <button type="button" onClick={reset} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 flex items-center justify-center" title="Clear" aria-label="Clear">
            <RotateCcw className="w-4 h-4" />
          </button>,
          actionsEl,
        )}
      <PaperSheet titleEn="PAYMENT REQUISITION FORM" titleAr="نموذج طلب صرف مبلغ مالي">
        <Row>
          <Field en="Request No." ar="رقم الطلب"><RefBox refNo={ctx.editing?.REF_NO} /></Field>
          <Field en="Date" ar="التاريخ"><Box type="date" value={date} onChange={setDate} /></Field>
        </Row>
        <PaperEmployeeSection value={emp} onChange={setEmp} errors={errors} onTouch={clearErr} />
        <Bar en="Request Details" ar="تفاصيل الطلب" />
        <Row>
          <Field en="Amount Requested (AED)" ar="المبلغ المطلوب (درهم)">
            <Box value={amount} inputMode="decimal" onChange={(v) => { setAmount(formatTyping(v)); clearErr('amount'); }} error={errors.amount} />
          </Field>
          <Field en="Amount in Words" ar="المبلغ كتابةً"><Box value={words} readOnly /></Field>
        </Row>
        <Field en="Request Type" ar="نوع الطلب"><Checks options={REQUEST_TYPES} value={type} onChange={(v) => { setType(v); clearErr('type'); }} error={errors.type} /></Field>
        <Field en="Payment Method" ar="طريقة الدفع"><Checks options={PAYMENT_METHODS} value={method} cols={3} onChange={(v) => { setMethod(v); clearErr('method'); }} error={errors.method} /></Field>
        <Field en="Purpose / Justification" ar="الغرض من الطلب / المبررات">
          <Box value={purpose} height={150} onChange={(v) => { setPurpose(v); clearErr('purpose'); }} error={errors.purpose} />
        </Field>
        <Bar en="Approvals" ar="الاعتمادات" />
        <Signatures labels={APPROVALS} />
        <Bar en="Disbursement" ar="الصرف" />
        <Row gap={8}>
          <Field en="Disbursing Party" ar="جهة الصرف"><Box value={party} height={80} onChange={setParty} /></Field>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ fontSize: 12, fontWeight: 700 }}>Disbursed By</div>
            <div style={{ height: 80, border: '1px solid #666', borderRadius: 3, background: '#fff' }} />
          </div>
        </Row>
      </PaperSheet>
    </>
  );
}
