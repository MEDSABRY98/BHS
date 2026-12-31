'use client';

// Month card downloads (Credit Notes): Excel (summary + notes) and PDF.

import { exportStyledExcelWorkbook } from '@/app/Components/Export/ExcelExport';
import type { IntercompanyLine } from '@/app/Forms/Intercompany/IntercompanyTypes';
import { monthLabel, type CreditReconcileMonth } from './CreditReconcileTypes';

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};
const NOTE_TYPE = 'Credit Notes' as const;

export async function exportCreditReconcileMonthExcel(g: CreditReconcileMonth) {
  const type = NOTE_TYPE;
  const summary = [{ Item: type, Count: g.notes.length, Amount: g.total }];
  const rows = [...g.notes].sort((a, b) => a.ID.localeCompare(b.ID, undefined, { numeric: true })).flatMap((n) =>
    (n.LINES.length ? n.LINES : [{ description: '', amount: n.TOTAL }]).map((l, i) => ({
      'Note No.': n.ID,
      Date: fmtDate(n.NOTE_DATE),
      Period: monthLabel(n.PERIOD),
      Description: l.description || '-',
      Amount: l.amount,
      'Note Total': i === 0 ? n.TOTAL : '',
    })),
  );
  await exportStyledExcelWorkbook(
    [
      { name: 'Summary', data: summary, options: { numericColumns: ['Amount'] } },
      { name: 'Notes', data: rows, options: { numericColumns: ['Amount', 'Note Total'] } },
    ],
    `Intercompany_Reconcile_${type.replace(' ', '_')}_${g.key}`,
  );
}

const ACCOUNT_NAME = 'Al Marai – Dubai FMCG';

/** The month as Intercompany Reconciliation lines: debit notes in the Debit column, credit notes in the Credit column, ordered by the note number. */
function toIntercompanyLines(g: CreditReconcileMonth): IntercompanyLine[] {
  const lines: IntercompanyLine[] = g.notes.flatMap((n) =>
    (n.LINES.length ? n.LINES : [{ description: '', amount: n.TOTAL }]).map((l) => ({
      ENTRY_DATE: n.NOTE_DATE,
      ACCOUNT_NAME: ACCOUNT_NAME,
      REFERENCE: n.ID,
      LABEL: l.description || null,
      DEBIT: 0,
      CREDIT: l.amount,
    })),
  );
  return lines.sort((a, b) => String(a.REFERENCE || '').localeCompare(String(b.REFERENCE || ''), undefined, { numeric: true, sensitivity: 'base' })); // by note number (the sort is stable: a note's lines keep their order)
}

/** Same PDF as the Intercompany Reconciliation form (same layout, order and approvals). */
export async function exportCreditReconcileMonthPdf(g: CreditReconcileMonth) {
  let dateFrom: string;
  let dateTo: string;
  if (/^\d{4}-\d{2}$/.test(g.key)) {
    const [y, m] = g.key.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    dateFrom = `${g.key}-01`;
    dateTo = `${g.key}-${String(last).padStart(2, '0')}`;
  } else {
    // the opening balance card is not a month: use the first and last note dates
    const dates = g.notes.map((n) => n.NOTE_DATE).filter(Boolean).sort();
    dateFrom = dates[0] || '';
    dateTo = dates[dates.length - 1] || '';
  }
  const { exportIntercompanyPdf } = await import('@/app/Forms/Intercompany/IntercompanyPdf');
  await exportIntercompanyPdf(toIntercompanyLines(g), { dateFrom, dateTo, noteType: NOTE_TYPE });
}
