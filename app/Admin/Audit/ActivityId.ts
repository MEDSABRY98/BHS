import { newRowId } from '@/app/Components/Ids/RowId';

/** One new UUID per activity row. */
export async function AllocateActivityIds(_supabase: unknown, count: number): Promise<string[]> {
  return Array.from({ length: Math.max(0, count) }, newRowId);
}
