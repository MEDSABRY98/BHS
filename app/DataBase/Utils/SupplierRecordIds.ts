import { newRowId } from '@/app/Components/Ids/RowId';

export type SupplierTableName = 'web_Suppliers_Purchase';

export async function allocateSupplierRecordIds(_table: SupplierTableName, count: number): Promise<string[]> {
  return Array.from({ length: Math.max(0, count) }, newRowId);
}
