import { exportStyledExcelWorkbook } from '@/app/Components/Export/ExcelExport';
import {
  MEASURE_LABEL,
  accrueMonth,
  fmtDate,
  measureOf,
  monthLabel,
  round2,
  sumSplit,
  totalsFor,
  yearTotals,
  type Measure,
  type StaffEmployee,
  type StaffEntData,
} from './StaffEntitlementsTypes';

/** The Summary tab: one row per month with Leave / EOSB / Total split G&A and Operations. */
export async function exportSummaryExcel(data: StaffEntData, months: string[], yearly = false) {
  const monthly = totalsFor(data.employees, months, data.settings);
  const totals = yearly ? yearTotals(monthly) : monthly;
  const first = yearly ? 'Year' : 'Month';
  const rowOf = (label: string, count: number | '', pick: (k: 'leave' | 'eosb' | 'total') => { total: number; ga: number; ops: number }) => {
    const o: Record<string, unknown> = { [first]: label, Employees: count };
    for (const [name, k] of [['Annual Leave', 'leave'], ['End of Service', 'eosb'], ['Total Entitlement', 'total']] as const) {
      const s = pick(k);
      o[`${name} Total`] = s.total;
      o[`${name} G&A`] = s.ga;
      o[`${name} Operations`] = s.ops;
    }
    return o;
  };
  const rows = [
    ...totals.map((t) => rowOf(yearly ? t.month : monthLabel(t.month), t.count, (k) => t[k])),
    rowOf('Total', '', (k) => sumSplit(totals.map((t) => t[k]))),
  ];
  const numeric = Object.keys(rows[0]).filter((k) => k !== first && k !== 'Employees');
  await exportStyledExcelWorkbook([{ name: 'Summary', data: rows, options: { numericColumns: numeric } }], `Staff_Entitlements_Summary_${yearly ? 'Yearly_' : ''}${months[0]}_${months[months.length - 1]}`);
}

/** The Accrual tab: the employees on screen (search / department applied) for the chosen months and measure. */
export async function exportAccrualExcel(data: StaffEntData, employees: StaffEmployee[], months: string[], measure: Measure) {
  const totalRow: Record<string, number> = {};
  const rows: Record<string, unknown>[] = employees.map((e) => {
    const o: Record<string, unknown> = { Code: e.code, Name: e.name, Department: e.dept, 'Date of Joining': fmtDate(e.join), 'Full Salary': e.full, 'Basic Salary': e.basic };
    let sum = 0;
    for (const mo of months) {
      const v = measureOf(accrueMonth(e, mo, data.settings), measure);
      o[monthLabel(mo)] = v;
      totalRow[monthLabel(mo)] = round2((totalRow[monthLabel(mo)] || 0) + v);
      sum = round2(sum + v);
    }
    o.Total = sum;
    totalRow.Total = round2((totalRow.Total || 0) + sum);
    return o;
  });
  if (rows.length === 0) return;
  rows.push({ Code: 'Total', Name: `${employees.length} employees`, Department: '', 'Date of Joining': '', 'Full Salary': '', 'Basic Salary': '', ...totalRow });
  const numeric = Object.keys(rows[0]).filter((k) => !['Code', 'Name', 'Department', 'Date of Joining'].includes(k));
  await exportStyledExcelWorkbook([{ name: MEASURE_LABEL[measure], data: rows, options: { numericColumns: numeric } }], `Staff_Entitlements_${MEASURE_LABEL[measure].replace(/ /g, '_')}_${months[0]}_${months[months.length - 1]}`);
}

/** The Employees tab: the list on screen. */
export async function exportEmployeesExcel(employees: StaffEmployee[]) {
  const rows = employees.map((e) => ({
    Code: e.code,
    Name: e.name,
    Department: e.dept,
    'Date of Joining': fmtDate(e.join),
    'Full Salary': e.full,
    'Basic Salary': e.basic,
    'Accrual From': fmtDate(e.from),
    'Last Working Day': fmtDate(e.last),
    Notes: e.notes,
    'No Leave Allowance Periods': e.breaks.map((b) => `${fmtDate(b.from)} - ${fmtDate(b.to)}${b.note ? ` (${b.note})` : ''}`).join(' | '),
  }));
  await exportStyledExcelWorkbook([{ name: 'Employees', data: rows, options: { numericColumns: ['Full Salary', 'Basic Salary'] } }], 'Staff_Entitlements_Employees');
}

/** One employee: the monthly history and the yearly totals. */
export async function exportEmployeeHistoryExcel(e: StaffEmployee, history: { months: { label: string; days: string; off: number; leave: number; eosb: number; total: number; cumulative: number }[]; years: { year: string; months: number; leave: number; eosb: number; total: number }[] }) {
  const monthly = history.months.map((m) => ({ Month: m.label, Days: m.days, 'No-Allowance Days': m.off, 'Annual Leave': m.leave, 'End of Service': m.eosb, Total: m.total, Cumulative: m.cumulative }));
  const yearly = history.years.map((y) => ({ Year: y.year, Months: y.months, 'Annual Leave': y.leave, 'End of Service': y.eosb, Total: y.total }));
  const num = ['Annual Leave', 'End of Service', 'Total'];
  await exportStyledExcelWorkbook(
    [
      { name: 'Monthly', data: monthly, options: { numericColumns: [...num, 'Cumulative'] } },
      { name: 'Yearly', data: yearly, options: { numericColumns: num } },
    ],
    `Staff_Entitlements_${e.code}_${e.name.replace(/[^A-Za-z0-9]+/g, '_')}`,
  );
}
