'use client';

// Expense Declaration PDF: the same sheet as on screen, drawn to A4.

import { createElement } from 'react';
import { paperSheetToPdf } from '../Shared/PaperPrint';
import ExpenseDeclarationPrint from './ExpenseDeclarationPrint';
import type { ExpenseDeclaration } from './ExpenseDeclarationTypes';

export async function generateExpenseDeclarationPdf(f: ExpenseDeclaration, refNo: string) {
  await paperSheetToPdf(createElement(ExpenseDeclarationPrint, { f, refNo }), 'Expense Declaration Form', `Expense_Declaration_${refNo || f.FORM_DATE}.pdf`);
}
