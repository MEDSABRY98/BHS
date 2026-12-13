// An amount box accepts a plain number (a fixed amount) or a number with % (a share of the month's Net Sales).

export type AmountInput = { kind: 'amount'; value: number } | { kind: 'pct'; value: number };

export function parseAmountInput(raw: string): AmountInput | null {
  const t = String(raw ?? '').replace(/,/g, '').replace(/\s+/g, '').trim();
  if (!t) return null;
  const isPct = t.endsWith('%');
  const n = Number(isPct ? t.slice(0, -1) : t);
  if (!Number.isFinite(n)) return null;
  return isPct ? { kind: 'pct', value: n } : { kind: 'amount', value: n };
}

/** What the box shows when editing: "2.5%" for a share, the number for a fixed amount. */
export const amountInputText = (amount: number, pct: number | null | undefined): string => (pct !== null && pct !== undefined ? `${pct}%` : String(amount));
