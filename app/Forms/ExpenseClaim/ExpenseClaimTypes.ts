// Expense Claim form: expenses paid by a sales rep / driver, claimed back. Saved forms go to the shared forms archive (DATA = ExpenseClaim).

export const EXPENSE_CLAIM_FORM_ID = 'expense-claim';

export interface ExpenseClaimLine {
  INVOICE_DATE: string; // yyyy-mm-dd
  AMOUNT: number; // invoice amount (AED)
  BENEFICIARY?: string; // who was paid — no longer asked; kept on old claims
  ACCOUNT: string; // account name (the PDF groups by it)
  MEMO?: string; // what the expense was for — the PDF shows the column only when at least one line has it
}

export interface ExpenseClaim {
  DATE: string; // yyyy-mm-dd — date of the claim
  EMPLOYEE_NAME: string;
  NOTE?: string; // optional remark shown beside the employee name
  LINES: ExpenseClaimLine[];
}

export const linesTotal = (lines: { AMOUNT: number }[]) => Math.round(lines.reduce((s, l) => s + (Number(l.AMOUNT) || 0), 0) * 100) / 100;

/** the lines grouped by account (same name ignoring case/spaces), accounts A→Z, lines by invoice date */
export function groupByAccount(lines: ExpenseClaimLine[]): { account: string; lines: ExpenseClaimLine[]; total: number }[] {
  const map = new Map<string, { account: string; lines: ExpenseClaimLine[] }>();
  for (const l of lines) {
    const name = l.ACCOUNT.trim().replace(/\s+/g, ' ');
    const key = name.toLowerCase();
    if (!map.has(key)) map.set(key, { account: name, lines: [] });
    map.get(key)!.lines.push(l);
  }
  return Array.from(map.values())
    .sort((a, b) => a.account.localeCompare(b.account))
    .map((g) => {
      const sorted = [...g.lines].sort((a, b) => a.INVOICE_DATE.localeCompare(b.INVOICE_DATE));
      return { account: g.account, lines: sorted, total: linesTotal(sorted) };
    });
}
