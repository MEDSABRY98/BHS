'use client';

// Custody Expense Settlement: the paper form on screen. Reference No. is given by the system when saved.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { HandCoins, RotateCcw } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import { amountToWords, uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext } from '../Shared/FormsArchiveTypes';
import { Bar, Box, Declaration, Field, PaperSheet, RefBox, Row, Signatures, formatTyping, parseMoney } from '../Shared/PaperForm';
import PaperEmployeeSection from '../Shared/PaperEmployeeSection';
import { emptyEmployee, type PaperEmployee } from '../Shared/PaperTypes';
import { ACK_AR, ACK_EN, APPROVALS, CUSTODY_SETTLEMENT_FORM_ID, type CustodySettlement } from './CustodySettlementTypes';

export default function CustodySettlementPage() {
  return (
    <FormShell<CustodySettlement>
      formId={CUSTODY_SETTLEMENT_FORM_ID}
      title="Custody Settlement"
      icon={HandCoins}
      maxWidth="max-w-[900px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <CustodySettlementForm ctx={ctx} />}
      onDownload={async (r) => {
        const { generateCustodySettlementPdf } = await import('./CustodySettlementPdf');
        await generateCustodySettlementPdf(r.DATA, r.REF_NO);
      }}
    />
  );
}

function CustodySettlementForm({ ctx }: { ctx: FormEditorContext<CustodySettlement> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA;
  const [date, setDate] = useState(init?.FORM_DATE || '');
  const [emp, setEmp] = useState<PaperEmployee>(init ? { EMP_ID: init.EMP_ID, EMP_NAME: init.EMP_NAME, DEPARTMENT: init.DEPARTMENT, JOB_TITLE: init.JOB_TITLE } : emptyEmployee());
  const [from, setFrom] = useState(init?.PERIOD_FROM || '');
  const [to, setTo] = useState(init?.PERIOD_TO || '');
  const [amount, setAmount] = useState(init?.AMOUNT ? String(init.AMOUNT).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '');
  const [notes, setNotes] = useState(init?.NOTES || '');
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const clearErr = (k: string) => setErrors((p) => (p[k] ? { ...p, [k]: false } : p));

  const value = parseMoney(amount);
  const words = value > 0 ? amountToWords(value) : '';

  const reset = () => {
    setDate('');
    setEmp(emptyEmployee());
    setFrom('');
    setTo('');
    setAmount('');
    setNotes('');
    setErrors({});
  };

  const read = (): CustodySettlement | null => {
    return {
      FORM_DATE: date,
      ...(Object.fromEntries(Object.entries(emp).map(([k, v]) => [k, v.trim()])) as unknown as PaperEmployee),
      PERIOD_FROM: from,
      PERIOD_TO: to,
      AMOUNT: value,
      AMOUNT_WORDS: words,
      NOTES: notes.trim(),
    };
  };

  useEffect(() => {
    ctx.registerSave(() => {
      const f = read();
      return (
        f && {
          TITLE: f.EMP_NAME ? `Custody Settlement · ${f.EMP_NAME}` : 'Custody Settlement',
          DOC_DATE: f.FORM_DATE || uaeToday(),
          AMOUNT: f.AMOUNT,
          DATA: f,
          afterSave: async (saved) => {
            const { generateCustodySettlementPdf } = await import('./CustodySettlementPdf');
            await generateCustodySettlementPdf(f, saved.REF_NO);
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
      <PaperSheet titleEn="CUSTODY EXPENSE SETTLEMENT" titleAr="نموذج تسوية عهدة مصروفات">
        <Row>
          <Field en="Reference No." ar="الرقم المرجعي"><RefBox refNo={ctx.editing?.REF_NO} /></Field>
          <Field en="Form Date" ar="تاريخ الفورم"><Box type="date" value={date} onChange={setDate} /></Field>
        </Row>
        <PaperEmployeeSection value={emp} onChange={setEmp} errors={errors} onTouch={clearErr} />
        <Bar en="Settlement Details" ar="بيانات التسوية" />
        <Row>
          <Field en="Period From" ar="الفترة من"><Box type="date" value={from} onChange={(v) => { setFrom(v); clearErr('from'); clearErr('to'); }} error={errors.from} /></Field>
          <Field en="Period To" ar="الفترة إلى"><Box type="date" value={to} onChange={(v) => { setTo(v); clearErr('to'); }} error={errors.to} /></Field>
        </Row>
        <Row>
          <Field en="Amount Spent (AED)" ar="المبلغ المصروف (درهم)">
            <Box value={amount} inputMode="decimal" onChange={(v) => { setAmount(formatTyping(v)); clearErr('amount'); }} error={errors.amount} />
          </Field>
          <Field en="Amount in Words" ar="المبلغ كتابةً"><Box value={words} readOnly /></Field>
        </Row>
        <Field en="Notes" ar="ملاحظات"><Box value={notes} height={200} onChange={setNotes} /></Field>
        <Bar en="Employee Acknowledgment" ar="إقرار الموظف" />
        <Declaration en={ACK_EN} ar={ACK_AR} />
        <Bar en="Approvals" ar="الاعتمادات" />
        <Signatures labels={APPROVALS} />
      </PaperSheet>
    </>
  );
}
