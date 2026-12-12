// Inventory Adjustment form: products whose stock must be corrected — per line: barcode, product name,
// the quantity in the system, the quantity really counted and the reason (every field is required).
// Saved forms go to the shared forms archive (DATA = InventoryAdjustment).

export const INVENTORY_ADJUSTMENT_FORM_ID = 'inventory-adjustment';

export interface InventoryAdjustmentLine {
  BARCODE: string;
  PRODUCT_NAME: string;
  SYSTEM_QTY: number; // quantity in the system
  ACTUAL_QTY: number; // quantity really there
  REASON: string;
}

export interface InventoryAdjustment {
  DATE: string; // yyyy-mm-dd — date of the form
  LINES: InventoryAdjustmentLine[];
}

const round3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;

/** actual − system (negative = the system has more than what is there) */
export const lineDiff = (l: { SYSTEM_QTY: number; ACTUAL_QTY: number }) => round3((Number(l.ACTUAL_QTY) || 0) - (Number(l.SYSTEM_QTY) || 0));

/** 1250.5 → "1,250.5" (no forced decimals; quantities can be whole or fractional) */
export const formatQty = (n: number | null | undefined) => (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 3 });

/** +5 / −3 / 0 */
export const formatDiff = (n: number) => (n > 0 ? '+' : n < 0 ? '-' : '') + formatQty(Math.abs(n));

export const diffTotals = (lines: { SYSTEM_QTY: number; ACTUAL_QTY: number }[]) => ({
  system: round3(lines.reduce((s, l) => s + (Number(l.SYSTEM_QTY) || 0), 0)),
  actual: round3(lines.reduce((s, l) => s + (Number(l.ACTUAL_QTY) || 0), 0)),
  diff: round3(lines.reduce((s, l) => s + lineDiff(l), 0)),
});
