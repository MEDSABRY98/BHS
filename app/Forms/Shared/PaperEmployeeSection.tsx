'use client';

import { Bar, Box, Field, Row } from './PaperForm';
import type { PaperEmployee } from './PaperTypes';

/** "Employee Information" block of the paper forms: ID, Name / Department, Job Title */
export default function PaperEmployeeSection({ value, onChange, errors, onTouch }: { value: PaperEmployee; onChange: (v: PaperEmployee) => void; errors: Record<string, boolean>; onTouch: (k: string) => void }) {
  const set = (k: keyof PaperEmployee) => (v: string) => {
    onChange({ ...value, [k]: v });
    onTouch(k);
  };
  return (
    <>
      <Bar en="Employee Information" ar="بيانات الموظف" />
      <Row>
        <Field en="Employee ID" ar="الرقم الوظيفي"><Box value={value.EMP_ID} onChange={set('EMP_ID')} error={errors.EMP_ID} /></Field>
        <Field en="Employee Name" ar="اسم الموظف"><Box value={value.EMP_NAME} onChange={set('EMP_NAME')} error={errors.EMP_NAME} /></Field>
      </Row>
      <Row>
        <Field en="Department" ar="القسم"><Box value={value.DEPARTMENT} onChange={set('DEPARTMENT')} error={errors.DEPARTMENT} /></Field>
        <Field en="Job Title" ar="المسمى الوظيفي"><Box value={value.JOB_TITLE} onChange={set('JOB_TITLE')} error={errors.JOB_TITLE} /></Field>
      </Row>
    </>
  );
}
