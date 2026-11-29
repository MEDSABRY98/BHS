// Inventory Transfer — goods moved to the sister company (quantities only, no prices).
// Table web_INVENTORY_TRANSFER: one row per product, rows of one transfer share TRANSFER_ID (TRF-2026-0001).
// The row keeps only the PRODUCT_ID — barcode / name come from bhs_PRODUCTS when it is shown.

export const INVENTORY_TRANSFER_SYSTEM_ID = 'inventory-transfer';

export type InventoryTransferTabId = 'new' | 'archive';
export const INVENTORY_TRANSFER_TABS: InventoryTransferTabId[] = ['new', 'archive'];

export type TransferProduct = {
  productId: string;
  barcode: string;
  name: string;
  itemCode: string;
};

export type TransferItem = {
  rowId: number;
  productId: string;
  barcode: string;
  name: string;
  qty: number;
};

export type TransferRecord = {
  transferId: string;
  createdAt: string;
  createdBy: string;
  totalQty: number;
  items: TransferItem[];
};

export type TransferPermissions = {
  tabs: InventoryTransferTabId[];
  canDelete: boolean;
};

export const MAX_TRANSFER_ITEMS = 300;
