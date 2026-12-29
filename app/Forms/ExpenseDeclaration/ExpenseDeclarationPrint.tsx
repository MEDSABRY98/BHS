import { Bar, Box, Checks, Declaration, Field, PaperSheet, RefBox, Row, Signatures } from '../Shared/PaperForm';
import { formatAmount } from '../Shared/FormsUtils';
import { APPROVALS, DECLARATION_AR, DECLARATION_EN, EVIDENCE_TYPES, type ExpenseDeclaration } from './ExpenseDeclarationTypes';

const noop = () => {};

/** the sheet as it is printed (read-only, same layout as the form on screen) */
export default function ExpenseDeclarationPrint({ f, refNo }: { f: ExpenseDeclaration; refNo: string }) {
  return (
    <PaperSheet print titleEn="EXPENSE DECLARATION FORM" titleAr="نموذج إقرار مصروف بدون فاتورة">
      <Row>
        <Field en="Reference No." ar="الرقم المرجعي"><RefBox refNo={refNo} /></Field>
        <Field en="Form Date" ar="تاريخ الفورم"><Box type="date" value={f.FORM_DATE} /></Field>
      </Row>
      <Bar en="Employee Information" ar="بيانات الموظف" />
      <Row>
        <Field en="Employee ID" ar="الرقم الوظيفي"><Box value={f.EMP_ID} /></Field>
        <Field en="Employee Name" ar="اسم الموظف"><Box value={f.EMP_NAME} /></Field>
      </Row>
      <Row>
        <Field en="Department" ar="القسم"><Box value={f.DEPARTMENT} /></Field>
        <Field en="Job Title" ar="المسمى الوظيفي"><Box value={f.JOB_TITLE} /></Field>
      </Row>
      <Bar en="Expense Details" ar="تفاصيل المصروف" />
      <Row>
        <Field en="Expense Date" ar="تاريخ المصروف"><Box type="date" value={f.EXPENSE_DATE} /></Field>
        <Field en="Paid To" ar="المدفوع له"><Box value={f.PAID_TO} /></Field>
      </Row>
      <Row>
        <Field en="Amount Paid (AED)" ar="المبلغ المصروف (درهم)"><Box value={f.AMOUNT > 0 ? formatAmount(f.AMOUNT) : ''} /></Field>
        <Field en="Amount in Words" ar="المبلغ كتابةً"><Box value={f.AMOUNT_WORDS} /></Field>
      </Row>
      <Field en="Supporting Evidence" ar="نوع الإثبات"><Checks multi options={EVIDENCE_TYPES} value={f.EVIDENCE} onChange={noop} /></Field>
      <Field en="Description of Expense" ar="وصف المصروف"><Box value={f.DESCRIPTION} height={90} /></Field>
      <Field en="Reason No Invoice Is Available" ar="سبب عدم وجود فاتورة"><Box value={f.NO_INVOICE_REASON} height={60} /></Field>
      <Bar en="Employee Declaration" ar="إقرار الموظف" />
      <Declaration en={DECLARATION_EN} ar={DECLARATION_AR} />
      <Bar en="Approvals" ar="الاعتمادات" />
      <Signatures labels={APPROVALS} />
    </PaperSheet>
  );
}
