import { Bar, Box, Declaration, Field, PaperSheet, RefBox, Row, Signatures } from '../Shared/PaperForm';
import { formatAmount } from '../Shared/FormsUtils';
import { ACK_AR, ACK_EN, APPROVALS, type CustodySettlement } from './CustodySettlementTypes';

/** the sheet as it is printed (read-only, same layout as the form on screen) */
export default function CustodySettlementPrint({ f, refNo }: { f: CustodySettlement; refNo: string }) {
  return (
    <PaperSheet print titleEn="CUSTODY EXPENSE SETTLEMENT" titleAr="نموذج تسوية عهدة مصروفات">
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
      <Bar en="Settlement Details" ar="بيانات التسوية" />
      <Row>
        <Field en="Period From" ar="الفترة من"><Box type="date" value={f.PERIOD_FROM} /></Field>
        <Field en="Period To" ar="الفترة إلى"><Box type="date" value={f.PERIOD_TO} /></Field>
      </Row>
      <Row>
        <Field en="Amount Spent (AED)" ar="المبلغ المصروف (درهم)"><Box value={f.AMOUNT > 0 ? formatAmount(f.AMOUNT) : ''} /></Field>
        <Field en="Amount in Words" ar="المبلغ كتابةً"><Box value={f.AMOUNT_WORDS} /></Field>
      </Row>
      <Field en="Notes" ar="ملاحظات"><Box value={f.NOTES} height={200} /></Field>
      <Bar en="Employee Acknowledgment" ar="إقرار الموظف" />
      <Declaration en={ACK_EN} ar={ACK_AR} />
      <Bar en="Approvals" ar="الاعتمادات" />
      <Signatures labels={APPROVALS} />
    </PaperSheet>
  );
}
