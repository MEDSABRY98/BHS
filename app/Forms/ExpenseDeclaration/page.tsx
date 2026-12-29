'use client';

// Expense Declaration (expense with no invoice): the paper form on screen. Reference No. is given by the system when saved.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileSignature, RotateCcw } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import FormShell from '../Shared/FormShell';
import { amountToWords, uaeToday } from '../Shared/FormsUtils';
import type { FormEditorContext } from '../Shared/FormsArchiveTypes';
import { Bar, Box, Checks, Declaration, Field, PaperSheet, RefBox, Row, Signatures, formatTyping, parseMoney } from '../Shared/PaperForm';
import PaperEmployeeSection from '../Shared/PaperEmployeeSection';
import { emptyEmployee, type PaperEmployee } from '../Shared/PaperTypes';
import { APPROVALS, DECLARATION_AR, DECLARATION_EN, EVIDENCE_TYPES, EXPENSE_DECLARATION_FORM_ID, type ExpenseDeclaration } from './ExpenseDeclarationTypes';

export default function ExpenseDeclarationPage() {
  return (
    <FormShell<ExpenseDeclaration>
      formId={EXPENSE_DECLARATION_FORM_ID}
      title="Expense Declaration"
      icon={FileSignature}
      maxWidth="max-w-[900px]"
      saveLabel="Save & PDF"
      renderNew={(ctx) => <ExpenseDeclarationForm ctx={ctx} />}
      onDownload={async (r) => {
        const { generateExpenseDeclarationPdf } = await import('./ExpenseDeclarationPdf');
        await generateExpenseDeclarationPdf(r.DATA, r.REF_NO);
      }}
    />
  );
}

function ExpenseDeclarationForm({ ctx }: { ctx: FormEditorContext<ExpenseDeclaration> }) {
  const { actionsEl } = ctx;
  const init = ctx.editing?.DATA;
  const [date, setDate] = useState(init?.FORM_DATE || '');
  const [emp, setEmp] = useState<PaperEmployee>(init ? { EMP_ID: init.EMP_ID, EMP_NAME: init.EMP_NAME, DEPARTMENT: init.DEPARTMENT, JOB_TITLE: init.JOB_TITLE } : emptyEmployee());
  const [expDate, setExpDate] = useState(init?.EXPENSE_DATE || '');
  const [paidTo, setPaidTo] = useState(init?.PAID_TO || '');
  const [amount, setAmount] = useState(init?.AMOUNT ? String(init.AMOUNT).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '');
  const [evidence, setEvidence] = useState<string[]>(init?.EVIDENCE || []);
  const [desc, setDesc] = useState(init?.DESCRIPTION || '');
  const [reason, setReason] = useState(init?.NO_INVOICE_REASON || '');
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const clearErr = (k: string) => setErrors((p) => (p[k] ? { ...p, [k]: false } : p));

  const value = parseMoney(amount);
  const words = value > 0 ? amountToWords(value) : '';

  const reset = () => {
    setDate('');
    setEmp(emptyEmployee());
    setExpDate('');
    setPaidTo('');
    setAmount('');
    setEvidence([]);
    setDesc('');
    setReason('');
    setErrors({});
  };

  const read = (): ExpenseDeclaration | null => {
    return {
      FORM_DATE: date,
      ...(Object.fromEntries(Object.entries(emp).map(([k, v]) => [k, v.trim()])) as unknown as PaperEmployee),
      EXPENSE_DATE: expDate,
      PAID_TO: paidTo.trim(),
      AMOUNT: value,
      AMOUNT_WORDS: words,
      EVIDENCE: evidence,
      DESCRIPTION: desc.trim(),
      NO_INVOICE_REASON: reason.trim(),
    };
  };

  useEffect(() => {
    ctx.registerSave(() => {
      const f = read();
      return (
        f && {
          TITLE: f.EMP_NAME ? `Expense Declaration · ${f.EMP_NAME}` : 'Expense Declaration',
          DOC_DATE: f.FORM_DATE || uaeToday(),
          AMOUNT: f.AMOUNT,
          DATA: f,
          afterSave: async (saved) => {
            const { generateExpenseDeclarationPdf } = await import('./ExpenseDeclarationPdf');
            await generateExpenseDeclarationPdf(f, saved.REF_NO);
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
      <PaperSheet titleEn="EXPENSE DECLARATION FORM" titleAr="نموذج إقرار مصروف بدون فاتورة">
        <Row>
          <Field en="Reference No." ar="الرقم المرجعي"><RefBox refNo={ctx.editing?.REF_NO} /></Field>
          <Field en="Form Date" ar="تاريخ الفورم"><Box type="date" value={date} onChange={setDate} /></Field>
        </Row>
        <PaperEmployeeSection value={emp} onChange={setEmp} errors={errors} onTouch={clearErr} />
        <Bar en="Expense Details" ar="تفاصيل المصروف" />
        <Row>
          <Field en="Expense Date" ar="تاريخ المصروف"><Box type="date" value={expDate} onChange={(v) => { setExpDate(v); clearErr('expDate'); }} error={errors.expDate} /></Field>
          <Field en="Paid To" ar="المدفوع له"><Box value={paidTo} onChange={(v) => { setPaidTo(v); clearErr('paidTo'); }} error={errors.paidTo} /></Field>
        </Row>
        <Row>
          <Field en="Amount Paid (AED)" ar="المبلغ المصروف (درهم)">
            <Box value={amount} inputMode="decimal" onChange={(v) => { setAmount(formatTyping(v)); clearErr('amount'); }} error={errors.amount} />
          </Field>
          <Field en="Amount in Words" ar="المبلغ كتابةً"><Box value={words} readOnly /></Field>
        </Row>
        <Field en="Supporting Evidence" ar="نوع الإثبات">
          <Checks multi options={EVIDENCE_TYPES} value={evidence} onChange={(v) => { setEvidence(v); clearErr('evidence'); }} error={errors.evidence} />
        </Field>
        <Field en="Description of Expense" ar="وصف المصروف"><Box value={desc} height={90} onChange={(v) => { setDesc(v); clearErr('desc'); }} error={errors.desc} /></Field>
        <Field en="Reason No Invoice Is Available" ar="سبب عدم وجود فاتورة"><Box value={reason} height={60} onChange={(v) => { setReason(v); clearErr('reason'); }} error={errors.reason} /></Field>
        <Bar en="Employee Declaration" ar="إقرار الموظف" />
        <Declaration en={DECLARATION_EN} ar={DECLARATION_AR} />
        <Bar en="Approvals" ar="الاعتمادات" />
        <Signatures labels={APPROVALS} />
      </PaperSheet>
    </>
  );
}
