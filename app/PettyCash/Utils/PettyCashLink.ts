// Petty Cash → Transfer Requests / Vouchers: the petty cash data travels in sessionStorage, the other
// module opens its form already filled in. The record saved there keeps PETTY_CASH_ID, so Petty Cash shows its number.

export const PETTY_CASH_LINK_KEY = 'pettyCashLink';

export type PettyCashLinkKind = 'transfer' | 'voucher';

export interface PettyCashLink {
  kind: PettyCashLinkKind;
  pettyCashId: string;  // PC-0001
  employee: string;
  amount: number;
  reason: string;
}

export function stashPettyCashLink(link: PettyCashLink): void {
  try {
    sessionStorage.setItem(PETTY_CASH_LINK_KEY, JSON.stringify(link));
  } catch {
    // ignore
  }
}

/** Reads the waiting link (kept until it is saved or cleared, so a refresh does not lose it). */
export function peekPettyCashLink(kind: PettyCashLinkKind): PettyCashLink | null {
  try {
    const raw = sessionStorage.getItem(PETTY_CASH_LINK_KEY);
    if (!raw) return null;
    const l = JSON.parse(raw) as PettyCashLink;
    return l && l.kind === kind && l.pettyCashId ? l : null;
  } catch {
    return null;
  }
}

export function clearPettyCashLink(): void {
  try {
    sessionStorage.removeItem(PETTY_CASH_LINK_KEY);
  } catch {
    // ignore
  }
}

/** A transfer request / payment voucher made earlier, not yet linked to any petty cash. */
export interface LinkableRecord {
  id: string; // REQUEST_NO or voucher ID
  date: string;
  party: string; // beneficiary / paid to
  amount: number;
  currency: string;
  description: string;
  linkedTo: string[]; // other petty cash it is already linked to
}
