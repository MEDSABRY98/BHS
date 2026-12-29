// The one place that says what is still open on a customer's ledger line.
// Every screen, PDF, Excel, email and report takes it from here: change the rule here only.

/** Amounts this small count as closed. */
export const OPEN_TOLERANCE = 0.01;

export type LedgerLine = { matching?: string | null; debit?: number | null; credit?: number | null; residualAmount?: number | null };

/** The residual the sheet puts on a matched line (the line that carries what is left of its matching group). */
export function residualOf(line: LedgerLine): number | undefined {
  if (!line.matching) return undefined;
  const residual = Number(line.residualAmount) || 0;
  return Math.abs(residual) > OPEN_TOLERANCE ? residual : undefined;
}

/** Open amount: a matched line = its residual only, an unmatched line = debit − credit. 0 when nothing is open. */
export function openAmountOf(line: LedgerLine): number {
  if (line.matching) return residualOf(line) ?? 0;
  const net = (Number(line.debit) || 0) - (Number(line.credit) || 0);
  return Math.abs(net) > OPEN_TOLERANCE ? net : 0;
}

/** Open lines only, each showing what is left: netDebt = open amount, and for matched lines credit = debit − open. */
export function toOpenItems<T extends LedgerLine>(lines: T[]): Array<T & { netDebt: number; residual?: number }> {
  return lines
    .filter((line) => openAmountOf(line) !== 0)
    .map((line) => {
      const open = openAmountOf(line);
      return line.matching ? { ...line, credit: (Number(line.debit) || 0) - open, netDebt: open, residual: open } : { ...line, netDebt: open };
    });
}
