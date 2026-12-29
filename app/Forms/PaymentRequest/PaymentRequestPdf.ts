'use client';

// Payment Requisition PDF: the same sheet as on screen, drawn to A4.

import { createElement } from 'react';
import { paperSheetToPdf } from '../Shared/PaperPrint';
import PaymentRequestPrint from './PaymentRequestPrint';
import type { PaymentRequest } from './PaymentRequestTypes';

export async function generatePaymentRequestPdf(f: PaymentRequest, refNo: string) {
  await paperSheetToPdf(createElement(PaymentRequestPrint, { f, refNo }), 'Payment Requisition Form', `Payment_Request_${refNo || f.FORM_DATE}.pdf`);
}
