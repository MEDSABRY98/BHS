'use server';

// Inventory Transfer (نقل بضاعة لشركة سيستر)
// Table: web_INVENTORY_TRANSFER (RLS on, no public access) — one row per product: TRANSFER_ID, PRODUCT_ID, QTY.
// Saved by the DB function web_save_inventory_transfer (it numbers the transfer TRF-YYYY-NNNN safely).
// Permissions (Admin Control → 'inventory-transfer'): tabs new / archive, action 'delete'.

import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/session';
import {
  INVENTORY_TRANSFER_SYSTEM_ID as SYSTEM_ID,
  INVENTORY_TRANSFER_TABS as ALL_TABS,
  MAX_TRANSFER_ITEMS,
  type InventoryTransferTabId,
  type TransferPermissions,
  type TransferProduct,
  type TransferRecord,
} from '../Utils/InventoryTransferTypes';

const TABLE = 'web_INVENTORY_TRANSFER';

function permissionsOf(user: SessionUserRecord): TransferPermissions {
  if (isAdminUser(user, SYSTEM_ID)) return { tabs: [...ALL_TABS], canDelete: isAdminUser(user, SYSTEM_ID, 'delete') };

  const raw = String(user.role || '').trim();
  let perms: Record<string, unknown> = {};
  if (raw) {
    try {
      perms = JSON.parse(raw);
    } catch {
      perms = {};
    }
  }
  if (Array.isArray(perms.systems) && !perms.systems.includes(SYSTEM_ID)) return { tabs: [], canDelete: false };
  const list = perms[SYSTEM_ID];
  const tabs = Array.isArray(list) ? ALL_TABS.filter((t) => list.includes(t)) : [...ALL_TABS];
  const actions = perms[`${SYSTEM_ID}-actions`];
  return { tabs, canDelete: Array.isArray(actions) && actions.includes('delete') };
}

async function requireTab(tab: InventoryTransferTabId): Promise<{ user: SessionUserRecord; perms: TransferPermissions }> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  const perms = permissionsOf(user);
  if (!perms.tabs.includes(tab)) throw new UnauthorizedError("You don't have permission for this action.");
  return { user, perms };
}

export async function getTransferPermissions(): Promise<TransferPermissions> {
  const user = await getSessionUser();
  if (!user) return { tabs: [], canDelete: false };
  return permissionsOf(user);
}

/** The product catalog (bhs_PRODUCTS) for the search box. */
export async function fetchTransferProducts(): Promise<TransferProduct[]> {
  await requireTab('new');
  const db = getSupabaseAdmin();
  const out: TransferProduct[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await db
      .from('bhs_PRODUCTS')
      .select('"PRODUCT ID", "PRODUCT BARCODE", "PRODUCT NAME", "ITEM CODE"')
      .order('PRODUCT NAME')
      .range(from, from + size - 1);
    if (error) throw new Error(error.message);
    for (const p of data || []) {
      const id = String((p as any)['PRODUCT ID'] ?? '').trim();
      if (!id) continue;
      out.push({
        productId: id,
        barcode: String((p as any)['PRODUCT BARCODE'] ?? '').trim(),
        name: String((p as any)['PRODUCT NAME'] ?? '').trim(),
        itemCode: (p as any)['ITEM CODE'] != null ? String((p as any)['ITEM CODE']) : '',
      });
    }
    if (!data || data.length < size) break;
  }
  return out;
}

/** Saves the products of one transfer (all or nothing) and returns its number. */
export async function saveTransfer(items: { productId: string; qty: number }[]): Promise<{ transferId: string }> {
  const { user } = await requireTab('new');
  if (!Array.isArray(items) || items.length === 0) throw new Error('Add at least one product');
  if (items.length > MAX_TRANSFER_ITEMS) throw new Error(`Maximum ${MAX_TRANSFER_ITEMS} products per transfer`);

  // same product twice = one row with the total quantity
  const merged = new Map<string, number>();
  for (const it of items) {
    const id = String(it?.productId ?? '').trim();
    const qty = Math.round((Number(it?.qty) || 0) * 1000) / 1000;
    if (!id) throw new Error('A product is missing');
    if (!(qty > 0)) throw new Error('Every quantity must be greater than zero');
    merged.set(id, Math.round(((merged.get(id) || 0) + qty) * 1000) / 1000);
  }
  const lines = Array.from(merged, ([PRODUCT_ID, QTY]) => ({ PRODUCT_ID, QTY }));

  const db = getSupabaseAdmin();
  // every product must exist in the catalog
  const { data: found, error: findErr } = await db.from('bhs_PRODUCTS').select('"PRODUCT ID"').in('PRODUCT ID', lines.map((l) => l.PRODUCT_ID));
  if (findErr) throw new Error(findErr.message);
  const known = new Set((found || []).map((r: any) => String(r['PRODUCT ID']).trim()));
  const missing = lines.filter((l) => !known.has(l.PRODUCT_ID));
  if (missing.length) throw new Error(`Product not found: ${missing.map((m) => m.PRODUCT_ID).join(', ')}`);

  const { data, error } = await db.rpc('web_save_inventory_transfer', {
    p_user_name: String(user.name || '').trim() || 'Unknown',
    p_lines: lines,
  });
  if (error) throw new Error(error.message);
  return { transferId: String(data) };
}

/** Every saved transfer (newest first) with the product details taken from bhs_PRODUCTS. */
export async function listTransfers(): Promise<TransferRecord[]> {
  await requireTab('archive');
  const db = getSupabaseAdmin();

  const rows: any[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await db.from(TABLE).select('*').order('ID', { ascending: true }).range(from, from + size - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < size) break;
  }

  const ids = Array.from(new Set(rows.map((r) => String(r.PRODUCT_ID).trim()).filter(Boolean)));
  const products = new Map<string, { barcode: string; name: string }>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await db.from('bhs_PRODUCTS').select('"PRODUCT ID", "PRODUCT BARCODE", "PRODUCT NAME"').in('PRODUCT ID', ids.slice(i, i + 150));
    if (error) throw new Error(error.message);
    for (const p of data || []) {
      products.set(String((p as any)['PRODUCT ID']).trim(), {
        barcode: String((p as any)['PRODUCT BARCODE'] ?? '').trim(),
        name: String((p as any)['PRODUCT NAME'] ?? '').trim(),
      });
    }
  }

  const map = new Map<string, TransferRecord>();
  for (const r of rows) {
    const tid = String(r.TRANSFER_ID);
    const pid = String(r.PRODUCT_ID).trim();
    const prod = products.get(pid);
    const qty = Number(r.QTY) || 0;
    const rec = map.get(tid) || { transferId: tid, createdAt: String(r.CREATED_AT || ''), createdBy: String(r.CREATED_BY || ''), totalQty: 0, items: [] };
    rec.items.push({ rowId: Number(r.ID), productId: pid, barcode: prod?.barcode || '', name: prod?.name || 'Unknown Product', qty });
    rec.totalQty += qty;
    map.set(tid, rec);
  }
  return Array.from(map.values())
    .map((t) => ({ ...t, totalQty: Math.round(t.totalQty * 1000) / 1000 }))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function deleteTransfer(transferId: string): Promise<{ success: true }> {
  const { perms } = await requireTab('archive');
  if (!perms.canDelete) throw new UnauthorizedError("You don't have permission to delete transfers.");
  const id = String(transferId || '').trim();
  if (!/^TRF-\d{4}-\d+$/.test(id)) throw new Error('Invalid transfer number');
  const { error } = await getSupabaseAdmin().from(TABLE).delete().eq('TRANSFER_ID', id);
  if (error) throw new Error(error.message);
  return { success: true };
}
