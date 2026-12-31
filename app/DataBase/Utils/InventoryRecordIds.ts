import { newRowId } from '@/app/Components/Ids/RowId';

export type InventoryTableName =
  | 'web_INVENTORY_MOVES'
  | 'web_INVENTORY_ITEM_CODE'
  | 'mix_INVENTORY_COUNT_DETAILS'
  | 'mix_INVENTORY_COUNT_TOTALS';

export async function getNextInventoryRecordId(_table: InventoryTableName): Promise<string> {
  return newRowId();
}
