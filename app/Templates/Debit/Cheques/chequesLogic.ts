// Cheques: reads the Payments file and takes the cheque details out of the memo of each line
// (CHQ NO. 012130 · FROM "name" · FOR note - received by). Pure functions.

export interface ChequeRow {
  owner: string;
  dateReceived: string;
  chqDate: string;
  chqNo: string;
  amount: string;
  receivedBy: string;
  note: string;
  flagged: boolean;
}

const text = (v: unknown): string => (v == null ? '' : String(v)).trim();

function parseMemo(memo: string) {
  let flagged = false;
  const chq = memo.match(/CHQ\.?\s*(?:NO\.?|#)?\s*([0-9A-Za-z\-/]+)/i) || memo.match(/CHEQUE\.?\s*(?:NO\.?|#)?\s*([0-9A-Za-z\-/]+)/i);
  const chqNo = chq ? chq[1].trim() : '';
  if (!chqNo) flagged = true;

  const forMatch = memo.match(/FOR\s+(.+)$/i);
  const noteRaw = forMatch ? forMatch[1].trim() : '';
  // the last " - name" is who received the cheque
  const dash = noteRaw.lastIndexOf(' - ');
  let note = noteRaw;
  let receivedBy = '';
  if (dash !== -1) {
    note = noteRaw.substring(0, dash).trim();
    receivedBy = noteRaw.substring(dash + 3).trim();
  } else {
    flagged = true;
  }
  return { chqNo, note, receivedBy, flagged };
}

export function parseCheques(rows: string[][]): ChequeRow[] {
  let headerIdx = rows.findIndex((r) => {
    const c = (r || []).map((x) => text(x).toLowerCase());
    return c.includes('customer/vendor') || (c.includes('memo') && c.some((x) => x.includes('amount')));
  });
  if (headerIdx === -1) headerIdx = 0;
  const header = (rows[headerIdx] || []).map((c) => text(c).toLowerCase());
  const at = (pred: (h: string) => boolean) => header.findIndex(pred);
  const iCustomer = at((h) => h.includes('customer') || h.includes('vendor'));
  const iAcc = at((h) => h.includes('accounting date'));
  const iPay = at((h) => h.includes('payment date'));
  const iAmount = at((h) => h.includes('amount'));
  const iMemo = at((h) => h.includes('memo'));
  if (iMemo === -1) throw new Error('Missing column: Memo');

  const out: ChequeRow[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;
    const memo = text(row[iMemo]);
    if (!memo) continue; // group / subtotal lines have no memo
    const customer = iCustomer !== -1 ? text(row[iCustomer]) : '';
    const p = parseMemo(memo);
    out.push({
      owner: customer,
      dateReceived: iAcc !== -1 ? text(row[iAcc]) : '',
      chqDate: iPay !== -1 ? text(row[iPay]) : '',
      chqNo: p.chqNo,
      amount: iAmount !== -1 ? text(row[iAmount]) : '',
      receivedBy: p.receivedBy,
      note: p.note,
      flagged: p.flagged,
    });
  }
  if (!out.length) throw new Error('No lines with a memo were found in the file.');
  return out;
}

/** the columns of the cheques file */
export const CHEQUE_HEADERS = ['Cheque Owner', 'Date Received', 'Cheque Date', 'Cheque No', 'Amount', 'Received By', 'Notes'] as const;

export function chequeRecords(rows: ChequeRow[]): Record<string, unknown>[] {
  return rows.map((r) => ({
    [CHEQUE_HEADERS[0]]: r.owner,
    [CHEQUE_HEADERS[1]]: r.dateReceived,
    [CHEQUE_HEADERS[2]]: r.chqDate,
    [CHEQUE_HEADERS[3]]: r.chqNo,
    [CHEQUE_HEADERS[4]]: Number(String(r.amount).replace(/,/g, '')) || 0,
    [CHEQUE_HEADERS[5]]: r.receivedBy,
    [CHEQUE_HEADERS[6]]: r.note,
  }));
}
