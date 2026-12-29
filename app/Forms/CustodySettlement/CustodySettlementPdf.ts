'use client';

// Custody Expense Settlement PDF: the same sheet as on screen, drawn to A4.

import { createElement } from 'react';
import { paperSheetToPdf } from '../Shared/PaperPrint';
import CustodySettlementPrint from './CustodySettlementPrint';
import type { CustodySettlement } from './CustodySettlementTypes';

export async function generateCustodySettlementPdf(f: CustodySettlement, refNo: string) {
  await paperSheetToPdf(createElement(CustodySettlementPrint, { f, refNo }), 'Custody Expense Settlement', `Custody_Settlement_${refNo || f.FORM_DATE}.pdf`);
}
