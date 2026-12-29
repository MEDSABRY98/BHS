import { Bar, Box, Checks, Field, PaperSheet, RefBox, Row, Signatures } from '../Shared/PaperForm';
import { formatAmount } from '../Shared/FormsUtils';
import { APPROVALS, PAYMENT_METHODS, REQUEST_TYPES, type PaymentRequest } from './PaymentRequestTypes';

const noop = () => {};

/** the sheet as it is printed (read-only, same layout as the form on screen) */
export default function PaymentRequestPrint({ f, refNo }: { f: PaymentRequest; refNo: string }) {
  return (
    <PaperSheet print titleEn="PAYMENT REQUISITION FORM" titleAr="نموذج طلب صرف مبلغ مالي">
      <Row>
        <Field en="Request No." ar="رقم الطلب"><RefBox refNo={refNo} /></Field>
        <Field en="Date" ar="التاريخ"><Box type="date" value={f.FORM_DATE} /></Field>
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
      <Bar en="Request Details" ar="تفاصيل الطلب" />
      <Row>
        <Field en="Amount Requested (AED)" ar="المبلغ المطلوب (درهم)"><Box value={f.AMOUNT > 0 ? formatAmount(f.AMOUNT) : ''} /></Field>
        <Field en="Amount in Words" ar="المبلغ كتابةً"><Box value={f.AMOUNT_WORDS} /></Field>
      </Row>
      <Field en="Request Type" ar="نوع الطلب"><Checks options={REQUEST_TYPES} value={f.REQUEST_TYPE ? [f.REQUEST_TYPE] : []} onChange={noop} /></Field>
      <Field en="Payment Method" ar="طريقة الدفع"><Checks options={PAYMENT_METHODS} value={f.PAYMENT_METHOD ? [f.PAYMENT_METHOD] : []} cols={3} onChange={noop} /></Field>
      <Field en="Purpose / Justification" ar="الغرض من الطلب / المبررات"><Box value={f.PURPOSE} height={150} /></Field>
      <Bar en="Approvals" ar="الاعتمادات" />
      <Signatures labels={APPROVALS} />
      <Bar en="Disbursement" ar="الصرف" />
      <Row gap={8}>
        <Field en="Disbursing Party" ar="جهة الصرف"><Box value={f.DISBURSING_PARTY} height={80} /></Field>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ fontSize: 12, fontWeight: 700 }}>Disbursed By</div>
          <div style={{ height: 80, border: '1px solid #666', borderRadius: 3, background: '#fff' }} />
        </div>
      </Row>
    </PaperSheet>
  );
}
