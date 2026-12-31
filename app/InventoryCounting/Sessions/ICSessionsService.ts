'use server';
import { getSessionUser, isAdminUser, requireSession } from '@/app/Admin/Utils/Session';

import { bhs_supabase } from '@/app/api/Supabase/Supabase';

// Count sessions made in the BHS mobile app (lot based).
const SESSIONS_TABLE = 'app_INVENTORY_COUNT_SESSIONS';
const LOTS_TABLE = 'app_INVENTORY_COUNT_LOTS';
const SESSION_STOCK_TABLE = 'app_INVENTORY_COUNT_SESSION_STOCK';
const ENTRIES_TABLE = 'app_INVENTORY_COUNT_ENTRIES';
const PAGE_SIZE = 1000;
const IN_CHUNK = 200;

export interface ICSession {
  id: number;
  name: string;
  warehouse: string;
  status: 'OPEN' | 'CLOSED';
  createdBy: string;
  createdAt: string | null;
  closedAt: string | null;
}

export interface ICLotRow {
  lotId: number;
  productId: string;
  barcode: string;
  productName: string;
  lotNumber: string;
  expiryDate: string; // yyyy-mm-dd or ''
  expected: number;
  counted: number;
  variance: number;
}

export interface ICEntryRow {
  id: number;
  createdAt: string | null;
  userId: string;
  userName: string;
  lotId: number;
  qty: number;
  details: string;
}

export interface ICSessionData {
  session: ICSession;
  lots: ICLotRow[];
  entries: ICEntryRow[];
}

const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

type Query = { eq?: [string, unknown]; inList?: [string, unknown[]] };

/** Reads every row page by page with a stable order. */
async function fetchAll<T>(table: string, select: string, order: string[], q: Query = {}): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;
  while (true) {
    let query = bhs_supabase.from(table).select(select);
    if (q.eq) query = query.eq(q.eq[0], q.eq[1] as any);
    if (q.inList) query = query.in(q.inList[0], q.inList[1] as any[]);
    for (const column of order) query = query.order(column, { ascending: true });
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...(data as T[]));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return rows;
}

/** Same as fetchAll with an IN filter, split in chunks (long URLs fail). */
async function fetchIn<T>(table: string, select: string, order: string[], column: string, values: unknown[]): Promise<T[]> {
  const unique = Array.from(new Set(values));
  const rows: T[] = [];
  for (let i = 0; i < unique.length; i += IN_CHUNK) {
    rows.push(...(await fetchAll<T>(table, select, order, { inList: [column, unique.slice(i, i + IN_CHUNK)] })));
  }
  return rows;
}

function mapSession(r: any): ICSession {
  return {
    id: Number(r.ID),
    name: text(r.NAME),
    warehouse: text(r.WAREHOUSE),
    status: text(r.STATUS).toUpperCase() === 'CLOSED' ? 'CLOSED' : 'OPEN',
    createdBy: text(r.CREATED_BY),
    createdAt: r.CREATED_AT ?? null,
    closedAt: r.CLOSED_AT ?? null,
  };
}

export async function fetchICSessions(): Promise<ICSession[]> {
  await requireSession();
  const rows = await fetchAll<any>(SESSIONS_TABLE, 'ID,NAME,WAREHOUSE,STATUS,CREATED_BY,CREATED_AT,CLOSED_AT', ['ID']);
  return rows.map(mapSession).sort((a, b) => b.id - a.id);
}

/** Everything the Total Count / User Comparison / Record tabs need for one session. */
export async function fetchICSessionData(sessionId: number): Promise<ICSessionData> {
  await requireSession();
  const { data: sessionRow, error } = await bhs_supabase.from(SESSIONS_TABLE).select('*').eq('ID', sessionId).maybeSingle();
  if (error) throw new Error(`${SESSIONS_TABLE}: ${error.message}`);
  if (!sessionRow) throw new Error('This count session was not found.');

  const [stock, entries, users] = await Promise.all([
    fetchAll<any>(SESSION_STOCK_TABLE, 'LOT_ID,EXPECTED_QTY,PRODUCT_ID,LOT_NUMBER,EXPIRY_DATE', ['LOT_ID'], { eq: ['SESSION_ID', sessionId] }),
    fetchAll<any>(ENTRIES_TABLE, 'ID,LOT_ID,COUNTED_QTY,COUNT_DETAILS,USER_ID,CREATED_AT,PRODUCT_ID,LOT_NUMBER,EXPIRY_DATE', ['ID'], { eq: ['SESSION_ID', sessionId] }),
    fetchAll<any>('bhs_USERS', 'ID,NAME', ['ID']),
  ]);

  const expectedByLot = new Map<number, number>();
  for (const r of stock) expectedByLot.set(Number(r.LOT_ID), num(r.EXPECTED_QTY));
  const countedByLot = new Map<number, number>();
  for (const e of entries) countedByLot.set(Number(e.LOT_ID), (countedByLot.get(Number(e.LOT_ID)) ?? 0) + num(e.COUNTED_QTY));

  const lotIds = Array.from(new Set([...expectedByLot.keys(), ...countedByLot.keys()]));

  // The lot details saved with the count (snapshot) win; the live lots table is only a fallback.
  // This keeps old counts complete even after the lots stock is deleted or replaced.
  const snapshot = new Map<number, { PRODUCT_ID: string; LOT_NUMBER: string; EXPIRY_DATE: string | null }>();
  for (const r of [...stock, ...entries]) {
    const id = Number(r.LOT_ID);
    if (!snapshot.has(id) && text(r.PRODUCT_ID) && text(r.LOT_NUMBER)) {
      snapshot.set(id, { PRODUCT_ID: text(r.PRODUCT_ID), LOT_NUMBER: text(r.LOT_NUMBER), EXPIRY_DATE: r.EXPIRY_DATE ?? null });
    }
  }
  const missingIds = lotIds.filter((id) => !snapshot.has(id));
  const liveLots = missingIds.length
    ? await fetchIn<any>(LOTS_TABLE, 'ID,PRODUCT_ID,LOT_NUMBER,EXPIRY_DATE', ['ID'], 'ID', missingIds)
    : [];
  for (const l of liveLots) {
    snapshot.set(Number(l.ID), { PRODUCT_ID: text(l.PRODUCT_ID), LOT_NUMBER: text(l.LOT_NUMBER), EXPIRY_DATE: l.EXPIRY_DATE ?? null });
  }
  const lots = lotIds
    .filter((id) => snapshot.has(id))
    .map((id) => ({ ID: id, ...snapshot.get(id)! }));

  const productIds = Array.from(new Set(lots.map((l) => text(l.PRODUCT_ID)).filter(Boolean)));
  const products = productIds.length
    ? await fetchIn<any>('bhs_PRODUCTS', '"PRODUCT ID","PRODUCT BARCODE","PRODUCT NAME"', ['PRODUCT ID'], 'PRODUCT ID', productIds)
    : [];
  const productById = new Map<string, any>(products.map((p): [string, any] => [text(p['PRODUCT ID']), p]));
  const userName = new Map<string, string>(users.map((u): [string, string] => [text(u.ID), text(u.NAME)]));

  const lotRows: ICLotRow[] = lots.map((l) => {
    const lotId = Number(l.ID);
    const product = productById.get(text(l.PRODUCT_ID));
    const expected = expectedByLot.get(lotId) ?? 0;
    const counted = countedByLot.get(lotId) ?? 0;
    return {
      lotId,
      productId: text(l.PRODUCT_ID),
      barcode: text(product?.['PRODUCT BARCODE']),
      productName: text(product?.['PRODUCT NAME']) || text(l.PRODUCT_ID),
      lotNumber: text(l.LOT_NUMBER),
      expiryDate: text(l.EXPIRY_DATE).slice(0, 10),
      expected,
      counted,
      variance: counted - expected,
    };
  });
  lotRows.sort((a, b) => a.productName.localeCompare(b.productName) || a.lotNumber.localeCompare(b.lotNumber));

  const entryRows: ICEntryRow[] = entries
    .map((e) => ({
      id: Number(e.ID),
      createdAt: e.CREATED_AT ?? null,
      userId: text(e.USER_ID),
      userName: userName.get(text(e.USER_ID)) || text(e.USER_ID) || 'Unknown',
      lotId: Number(e.LOT_ID),
      qty: num(e.COUNTED_QTY),
      details: text(e.COUNT_DETAILS),
    }))
    .sort((a, b) => b.id - a.id);

  return { session: mapSession(sessionRow), lots: lotRows, entries: entryRows };
}

/** Checks the entry exists and its count session is still open; returns the session id. */
async function assertEntryEditable(entryId: number): Promise<number> {
  const { data: entry, error } = await bhs_supabase.from(ENTRIES_TABLE).select('ID,SESSION_ID').eq('ID', entryId).maybeSingle();
  if (error) throw new Error(`${ENTRIES_TABLE}: ${error.message}`);
  if (!entry) throw new Error('This record was not found (it may have been deleted).');
  const sessionId = Number(entry.SESSION_ID);
  const { data: session, error: sErr } = await bhs_supabase.from(SESSIONS_TABLE).select('STATUS').eq('ID', sessionId).maybeSingle();
  if (sErr) throw new Error(`${SESSIONS_TABLE}: ${sErr.message}`);
  if (text(session?.STATUS).toUpperCase() === 'CLOSED') throw new Error('This count session is closed, its records can no longer be changed.');
  return sessionId;
}

/** Edits one count record (lot, counted qty, details). */
export async function updateICEntry(entryId: number, changes: { lotId: number; qty: number; details: string }): Promise<void> {
  await requireSession();
  const sessionId = await assertEntryEditable(entryId);
  if (!Number.isFinite(changes.qty)) throw new Error('Counted qty must be a number.');

  // the lot must belong to this session (in its stock or already counted in it)
  const [{ count: inStock }, { count: inEntries }] = await Promise.all([
    bhs_supabase.from(SESSION_STOCK_TABLE).select('LOT_ID', { count: 'exact', head: true }).eq('SESSION_ID', sessionId).eq('LOT_ID', changes.lotId),
    bhs_supabase.from(ENTRIES_TABLE).select('ID', { count: 'exact', head: true }).eq('SESSION_ID', sessionId).eq('LOT_ID', changes.lotId),
  ]);
  if (!inStock && !inEntries) throw new Error('The chosen lot is not part of this count session.');

  const { error } = await bhs_supabase
    .from(ENTRIES_TABLE)
    .update({ LOT_ID: changes.lotId, COUNTED_QTY: changes.qty, COUNT_DETAILS: changes.details.trim() })
    .eq('ID', entryId);
  if (error) throw new Error(`${ENTRIES_TABLE}: ${error.message}`);
}

/** Deletes one count record. */
export async function deleteICEntry(entryId: number): Promise<void> {
  await requireSession();
  await assertEntryEditable(entryId);
  const { error } = await bhs_supabase.from(ENTRIES_TABLE).delete().eq('ID', entryId);
  if (error) throw new Error(`${ENTRIES_TABLE}: ${error.message}`);
}

/** Deletes one CLOSED count session with its records and expected stock. */
export async function deleteICSession(sessionId: number): Promise<void> {
  await requireSession();
  const { data: session, error } = await bhs_supabase.from(SESSIONS_TABLE).select('STATUS').eq('ID', sessionId).maybeSingle();
  if (error) throw new Error(`${SESSIONS_TABLE}: ${error.message}`);
  if (!session) throw new Error('This count session was not found.');
  if (text(session.STATUS).toUpperCase() !== 'CLOSED') throw new Error('Only a closed count can be deleted.');

  for (const table of [ENTRIES_TABLE, SESSION_STOCK_TABLE]) {
    const { error: childError } = await bhs_supabase.from(table).delete().eq('SESSION_ID', sessionId);
    if (childError) throw new Error(`${table}: ${childError.message}`);
  }
  const { count, error: deleteError } = await bhs_supabase.from(SESSIONS_TABLE).delete({ count: 'exact' }).eq('ID', sessionId);
  if (deleteError) throw new Error(`${SESSIONS_TABLE}: ${deleteError.message}`);
  if (!count) throw new Error('The count could not be deleted (check the table permissions).');
}

// ── opening / closing counts: admins only (same rule as the other BHS apps) ──
// Errors are returned, not thrown, so the message reaches the screen in production too.

type AdminResult = { id?: number; error?: string };

async function asAdmin(job: (userId: string) => Promise<number>): Promise<AdminResult> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: 'Your session has expired. Please log in again.' };
    if (!isAdminUser(user, 'inventory-counting')) return { error: 'Only an admin can open or close a count.' };
    return { id: await job(user.id) };
  } catch (e) {
    console.error('inventory count session', e);
    return { error: e instanceof Error ? e.message : 'Something went wrong.' };
  }
}

/** Opens a new count. The database function also saves the current stock of every lot as the expected quantity. */
export async function openICSession(name: string, warehouse: string): Promise<AdminResult> {
  return asAdmin(async (userId) => {
    const title = text(name).slice(0, 100);
    if (!title) throw new Error('Enter a name for the count.');
    const { data, error } = await bhs_supabase.rpc('open_inventory_count_session', {
      p_name: title,
      p_warehouse: text(warehouse).slice(0, 100),
      p_user_id: userId,
    });
    if (error) throw new Error(error.message);
    return Number(data);
  });
}

/** Closes an open count, or reopens a closed one (its records and expected stock stay as they are). */
export async function setICSessionStatus(sessionId: number, status: 'OPEN' | 'CLOSED'): Promise<AdminResult> {
  return asAdmin(async (userId) => {
    const closing = status === 'CLOSED';
    const { data, error } = await bhs_supabase
      .from(SESSIONS_TABLE)
      .update({ STATUS: status, CLOSED_BY: closing ? userId : null, CLOSED_AT: closing ? new Date().toISOString() : null })
      .eq('ID', sessionId)
      .select('ID');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('The count was not changed (not found, or the table permissions refused it).');
    return sessionId;
  });
}
