'use server';

// Money Tracking: which Transfer Request and which Voucher belong to each petty cash.
// Table: web_MONEY_TRACKING (RLS on, server only). Permissions (Admin Control → 'money-tracking'): tab tracking, action 'edit'.

import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/lib/session';
import {
  MONEY_TRACKING_SYSTEM_ID as SYSTEM_ID,
  MONEY_TRACKING_TABS as ALL_TABS,
  type MoneyTrackingPermissions,
  type TrackingData,
  type TrackingRow,
  type TransferOption,
  type VoucherOption,
} from '../Utils/MoneyTrackingTypes';

const TABLE = 'web_MONEY_TRACKING';

function permissionsOf(user: SessionUserRecord): MoneyTrackingPermissions {
  if (isAdminUser(user, SYSTEM_ID)) return { tabs: [...ALL_TABS], canEdit: isAdminUser(user, SYSTEM_ID, 'edit') };

  const raw = String(user.role || '').trim();
  let perms: Record<string, unknown> = {};
  if (raw) {
    try {
      perms = JSON.parse(raw);
    } catch {
      perms = {};
    }
  }
  if (Array.isArray(perms.systems) && !perms.systems.includes(SYSTEM_ID)) return { tabs: [], canEdit: false };
  const list = perms[SYSTEM_ID];
  const tabs = Array.isArray(list) ? ALL_TABS.filter((t) => list.includes(t)) : [...ALL_TABS];
  const actions = perms[`${SYSTEM_ID}-actions`];
  return { tabs, canEdit: Array.isArray(actions) && actions.includes('edit') };
}

async function requireUser(needEdit: boolean): Promise<SessionUserRecord> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  const perms = permissionsOf(user);
  if (!perms.tabs.includes('tracking') || (needEdit && !perms.canEdit)) throw new UnauthorizedError("You don't have permission for this action.");
  return user;
}

export async function getMoneyTrackingPermissions(): Promise<MoneyTrackingPermissions> {
  const user = await getSessionUser();
  if (!user) return { tabs: [], canEdit: false };
  return permissionsOf(user);
}

async function readAll(table: string, select: string, order: string): Promise<any[]> {
  const db = getSupabaseAdmin();
  const out: any[] = [];
  const size = 1000;
  for (let from = 0; from < 100000; from += size) {
    const { data, error } = await db.from(table).select(select).order(order, { ascending: false }).range(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return out;
}

const day = (v: unknown) => String(v ?? '').slice(0, 10);

/** Every petty cash with its links + the Transfer Requests and Vouchers to pick from. */
export async function listMoneyTracking(): Promise<TrackingData> {
  await requireUser(false);
  const [pcs, links, reqs, vouchers, bens] = await Promise.all([
    readAll('web_PETTY_CASH', 'ID, EMPLOYEE_NAME, CREATED_BY, CREATED_AT, TOTAL_AMOUNT, STATUS', 'CREATED_AT'),
    readAll(TABLE, 'PETTY_CASH_ID, TRANSFER_NO, VOUCHER_ID', 'PETTY_CASH_ID'),
    readAll('web_TRANSFER_REQUESTS', 'REQUEST_NO, REQUEST_DATE, AMOUNT, CURRENCY, BENEFICIARY_ID', 'REQUEST_DATE'),
    readAll('web_CASH_VOUCHERS', 'ID, TYPE, DATE, PARTY, AMOUNT', 'DATE'),
    readAll('web_TRANSFER_BENEFICIARIES', 'ID, NAME', 'ID'),
  ]);
  const byPc = new Map<string, { transferNo: string | null; voucherId: string | null }>();
  for (const l of links) byPc.set(String(l.PETTY_CASH_ID), { transferNo: l.TRANSFER_NO || null, voucherId: l.VOUCHER_ID || null });
  const benName = new Map<string, string>(bens.map((b: any) => [String(b.ID), String(b.NAME || '')]));

  const rows: TrackingRow[] = pcs.map((p: any) => {
    const l = byPc.get(String(p.ID));
    return {
      pettyCashId: String(p.ID),
      employee: String(p.EMPLOYEE_NAME || p.CREATED_BY || ''),
      date: day(p.CREATED_AT),
      total: Number(p.TOTAL_AMOUNT) || 0,
      status: String(p.STATUS || ''),
      transferNo: l?.transferNo || null,
      voucherId: l?.voucherId || null,
    };
  });
  const transfers: TransferOption[] = reqs.map((r: any) => ({
    no: String(r.REQUEST_NO),
    date: day(r.REQUEST_DATE),
    amount: Number(r.AMOUNT) || 0,
    currency: String(r.CURRENCY || 'AED'),
    beneficiary: benName.get(String(r.BENEFICIARY_ID)) || '',
  }));
  const vouchersOut: VoucherOption[] = vouchers.map((v: any) => ({
    id: String(v.ID),
    type: v.TYPE === 'OUT' ? 'OUT' : 'IN',
    date: day(v.DATE),
    party: String(v.PARTY || ''),
    amount: Number(v.AMOUNT) || 0,
  }));
  return { rows, transfers, vouchers: vouchersOut };
}

/** Ties a petty cash to a Transfer Request and / or a Voucher (null = no link). */
export async function saveMoneyLink(pettyCashId: string, transferNo: string | null, voucherId: string | null): Promise<{ success: true }> {
  const user = await requireUser(true);
  const pc = String(pettyCashId || '').trim();
  if (!pc) throw new Error('Missing petty cash');
  const t = transferNo ? String(transferNo).trim() : null;
  const v = voucherId ? String(voucherId).trim() : null;
  const db = getSupabaseAdmin();

  const { data: exists, error: pcErr } = await db.from('web_PETTY_CASH').select('ID').eq('ID', pc).maybeSingle();
  if (pcErr) throw new Error(pcErr.message);
  if (!exists) throw new Error('This petty cash no longer exists');
  if (t) {
    const { data } = await db.from('web_TRANSFER_REQUESTS').select('REQUEST_NO').eq('REQUEST_NO', t).maybeSingle();
    if (!data) throw new Error('This transfer request no longer exists');
  }
  if (v) {
    const { data } = await db.from('web_CASH_VOUCHERS').select('ID').eq('ID', v).maybeSingle();
    if (!data) throw new Error('This voucher no longer exists');
  }

  if (!t && !v) {
    const { error } = await db.from(TABLE).delete().eq('PETTY_CASH_ID', pc);
    if (error) throw new Error(error.message);
    return { success: true };
  }
  const { error } = await db
    .from(TABLE)
    .upsert({ PETTY_CASH_ID: pc, TRANSFER_NO: t, VOUCHER_ID: v, UPDATED_BY: user.name || String(user.id), UPDATED_AT: new Date().toISOString() }, { onConflict: 'PETTY_CASH_ID' });
  if (error) throw new Error(error.message);
  return { success: true };
}
