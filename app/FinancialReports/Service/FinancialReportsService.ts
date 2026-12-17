'use server';

// Financial Reports: month cards (uploaded account balances) + the account → Income Statement line mapping.
// Tables: web_FINREP_MONTHS, web_FINREP_ENTRIES, web_FINREP_ACCOUNTS (RLS on, server only).
// Permissions (Admin Control → 'financial-reports'): tabs upload / mapping, action 'edit'.

import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/session';
import {
  FIN_REPORTS_SYSTEM_ID as SYSTEM_ID,
  FIN_REPORTS_TABS as ALL_TABS,
  BLOCK_ORDER,
  DEFAULT_SECTIONS,
  NET_SALES_KEY,
  sortByMonth,
  sortSections,
  type FinReportsPermissions,
  type FinReportsTabId,
  type MappingData,
  type MonthDetail,
  type MonthCard,
  type Section,
  type SectionBlock,
  type SectionSign,
  type UploadRow,
} from '../Utils/FinancialReportsTypes';

const MONTHS = 'web_FINREP_MONTHS';
const ENTRIES = 'web_FINREP_ENTRIES';
const ACCOUNTS = 'web_FINREP_ACCOUNTS';
const SECTIONS = 'web_FINREP_SECTIONS';

function permissionsOf(user: SessionUserRecord): FinReportsPermissions {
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
  return { tabs, canEdit: false }; // editing comes from Module Admins only
}

async function requireUser(tab: FinReportsTabId | FinReportsTabId[], needEdit: boolean): Promise<SessionUserRecord> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  const perms = permissionsOf(user);
  const tabs = Array.isArray(tab) ? tab : [tab];
  if (!tabs.some((t) => perms.tabs.includes(t)) || (needEdit && !perms.canEdit)) {
    throw new UnauthorizedError("You don't have permission for this action.");
  }
  return user;
}

export async function getFinancialReportsPermissions(): Promise<FinReportsPermissions> {
  const user = await getSessionUser();
  if (!user) return { tabs: [], canEdit: false };
  return permissionsOf(user);
}

async function readAll(table: string, select: string, order: string): Promise<any[]> {
  const db = getSupabaseAdmin();
  const out: any[] = [];
  const size = 1000;
  for (let from = 0; from < 200000; from += size) {
    const { data, error } = await db.from(table).select(select).order(order, { ascending: true }).range(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return out;
}

// ── Shares of Net Sales ──────────────────────────────────────
// An entry can hold a PCT (its % of the month's Net Sales) instead of a fixed AMOUNT. The amount is worked out here, so
// every tab (P&L, Comparison, Break-Even) simply gets amounts. PCT is a nullable column of web_FINREP_ENTRIES
// (financial_reports_pct.sql); until it exists everything works with fixed amounts only.

type EntryRow = { MONTH_ID: number; ACCOUNT: string; AMOUNT: number; PCT: number | null };

async function readEntryRows(): Promise<EntryRow[]> {
  let rows: any[];
  try {
    rows = await readAll(ENTRIES, 'MONTH_ID, ACCOUNT, AMOUNT, PCT', 'MONTH_ID');
  } catch {
    rows = await readAll(ENTRIES, 'MONTH_ID, ACCOUNT, AMOUNT', 'MONTH_ID');
  }
  return rows.map((e: any) => ({ MONTH_ID: Number(e.MONTH_ID), ACCOUNT: String(e.ACCOUNT), AMOUNT: Number(e.AMOUNT) || 0, PCT: e.PCT === null || e.PCT === undefined ? null : Number(e.PCT) }));
}

/** Net Sales of each month: the fixed amounts of the accounts in the Net Sales section. */
function netSalesByMonth(entries: EntryRow[], lineOf: (account: string) => string | null): Map<number, number> {
  const m = new Map<number, number>();
  for (const e of entries) if (e.PCT === null && lineOf(e.ACCOUNT) === NET_SALES_KEY) m.set(e.MONTH_ID, (m.get(e.MONTH_ID) || 0) + e.AMOUNT);
  return m;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const amountOfEntry = (e: EntryRow, net: Map<number, number>) => (e.PCT === null ? e.AMOUNT : round2(((net.get(e.MONTH_ID) || 0) * e.PCT) / 100));

/** Saves one entry: a fixed amount (pct = null) or a share of Net Sales. */
async function writeEntry(monthId: number, account: string, amount: number, pct: number | null): Promise<void> {
  const db = getSupabaseAdmin();
  const row = { MONTH_ID: monthId, ACCOUNT: account, AMOUNT: pct === null ? amount : 0 };
  const r = await db.from(ENTRIES).upsert({ ...row, PCT: pct }, { onConflict: 'MONTH_ID,ACCOUNT' });
  if (!r.error) return;
  if (pct !== null) throw new Error(/PCT/i.test(r.error.message) ? 'Run financial_reports_pct.sql first (the % of Net Sales column is missing)' : r.error.message);
  if (!/PCT/i.test(r.error.message)) throw new Error(r.error.message);
  const r2 = await db.from(ENTRIES).upsert(row, { onConflict: 'MONTH_ID,ACCOUNT' }); // the column does not exist yet: fixed amounts only
  if (r2.error) throw new Error(r2.error.message);
}

// ── Sections ─────────────────────────────────────────────────

/** The sections as saved (defaults when the table is missing / empty), sorted like the statement. */
async function readSections(): Promise<Section[]> {
  let rows: any[] = [];
  try {
    rows = await readAll(SECTIONS, 'KEY, NAME, BLOCK, SIGN, ORDER_INDEX', 'ORDER_INDEX');
  } catch {
    rows = [];
  }
  if (rows.length === 0) return sortSections(DEFAULT_SECTIONS);
  return sortSections(
    rows.map((r: any) => ({
      key: String(r.KEY),
      name: String(r.NAME),
      block: (BLOCK_ORDER.includes(r.BLOCK) ? r.BLOCK : 'opex') as SectionBlock,
      sign: (r.SIGN === 'income' ? 'income' : 'expense') as SectionSign,
      order: Number(r.ORDER_INDEX) || 0,
    })),
  );
}

const sectionRow = (s: Section) => ({ KEY: s.key, NAME: s.name, BLOCK: s.block, SIGN: s.sign, ORDER_INDEX: s.order });

/** Makes sure the table holds the sections (writes the defaults the first time). */
async function ensureSections(): Promise<Section[]> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.from(SECTIONS).select('KEY').limit(1);
  if (error) throw new Error('Run financial_reports_sections.sql first');
  if (!data || data.length === 0) {
    const { error: e2 } = await db.from(SECTIONS).upsert(DEFAULT_SECTIONS.map(sectionRow), { onConflict: 'KEY' });
    if (e2) throw new Error(e2.message);
  }
  return readSections();
}

const sectionKeyOf = (sections: Section[], v: unknown): string | null => {
  const k = String(v ?? '').trim().toLowerCase();
  if (!k) return null;
  return sections.find((s) => s.key.toLowerCase() === k || s.name.toLowerCase() === k)?.key || null;
};

export async function getSectionNames(): Promise<string[]> {
  await requireUser('upload', false);
  return (await readSections()).map((s) => s.name);
}

// ── Upload tab ───────────────────────────────────────────────

export async function listMonthCards(): Promise<MonthCard[]> {
  await requireUser(['upload', 'mapping'], false);
  const [months, entries, accounts] = await Promise.all([
    readAll(MONTHS, 'ID, NAME, CREATED_AT', 'ID'),
    readAll(ENTRIES, 'MONTH_ID, ACCOUNT', 'MONTH_ID'),
    readAll(ACCOUNTS, 'ACCOUNT, LINE', 'ACCOUNT'),
  ]);
  const lineByAccount = new Map<string, string | null>(accounts.map((a: any) => [String(a.ACCOUNT), a.LINE || null]));
  const stats = new Map<number, { accounts: number; unmapped: number }>();
  for (const e of entries) {
    const id = Number(e.MONTH_ID);
    const s = stats.get(id) || { accounts: 0, unmapped: 0 };
    s.accounts++;
    if (!lineByAccount.get(String(e.ACCOUNT))) s.unmapped++;
    stats.set(id, s);
  }
  return sortByMonth(
    months.map((m: any) => ({
      id: Number(m.ID),
      name: String(m.NAME),
      accounts: stats.get(Number(m.ID))?.accounts || 0,
      unmapped: stats.get(Number(m.ID))?.unmapped || 0,
      createdAt: String(m.CREATED_AT || '').slice(0, 10),
    })),
  );
}

export async function createMonthCard(name: string): Promise<{ id: number }> {
  const user = await requireUser('upload', true);
  const n = String(name || '').trim();
  if (!n) throw new Error('Please enter a name');
  const db = getSupabaseAdmin();
  const { data: dup } = await db.from(MONTHS).select('ID').ilike('NAME', n).maybeSingle();
  if (dup) throw new Error('A card with this name already exists');
  const { data, error } = await db.from(MONTHS).insert({ NAME: n, CREATED_BY: user.name || String(user.id) }).select('ID').single();
  if (error) throw new Error(error.message);
  return { id: Number(data.ID) };
}

export async function renameMonthCard(id: number, name: string): Promise<{ success: true }> {
  await requireUser('upload', true);
  const n = String(name || '').trim();
  if (!n) throw new Error('Please enter a name');
  const db = getSupabaseAdmin();
  const { data: dup } = await db.from(MONTHS).select('ID').ilike('NAME', n).neq('ID', id).maybeSingle();
  if (dup) throw new Error('A card with this name already exists');
  const { error } = await db.from(MONTHS).update({ NAME: n }).eq('ID', id);
  if (error) throw new Error(error.message);
  return { success: true };
}

export async function deleteMonthCard(id: number): Promise<{ success: true }> {
  await requireUser('upload', true);
  const db = getSupabaseAdmin();
  const e1 = await db.from(ENTRIES).delete().eq('MONTH_ID', id);
  if (e1.error) throw new Error(e1.error.message);
  const e2 = await db.from(MONTHS).delete().eq('ID', id);
  if (e2.error) throw new Error(e2.error.message);
  return { success: true };
}

/** Replaces the month's accounts with the uploaded rows. New account names are added to the mapping list. */
export async function uploadMonthAccounts(id: number, rows: UploadRow[]): Promise<{ accounts: number; added: number; unmapped: number }> {
  const user = await requireUser('upload', true);
  const db = getSupabaseAdmin();
  const sections = await readSections();
  const { data: month } = await db.from(MONTHS).select('ID').eq('ID', id).maybeSingle();
  if (!month) throw new Error('This card no longer exists');
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('The file has no rows');

  // one row per account name (same name twice → amounts are added)
  const merged = new Map<string, { account: string; amount: number; line: string | null }>();
  for (const r of rows) {
    const account = String(r.account || '').replace(/\s+/g, ' ').trim();
    const amount = Number(r.amount);
    if (!account || !Number.isFinite(amount)) continue;
    const k = account.toLowerCase();
    const cur = merged.get(k);
    if (cur) {
      cur.amount = Math.round((cur.amount + amount) * 100) / 100;
      if (!cur.line) cur.line = sectionKeyOf(sections, r.line);
    } else {
      merged.set(k, { account, amount: Math.round(amount * 100) / 100, line: sectionKeyOf(sections, r.line) });
    }
  }
  if (merged.size === 0) throw new Error('No valid rows found');

  // known accounts (case-insensitive) keep their spelling / line / order
  const known = await readAll(ACCOUNTS, 'ACCOUNT, LINE, ORDER_INDEX', 'ACCOUNT');
  const byLower = new Map<string, { account: string; line: string | null }>(known.map((a: any) => [String(a.ACCOUNT).toLowerCase(), { account: String(a.ACCOUNT), line: a.LINE || null }]));
  const baseOrder = known.reduce((m: number, a: any) => Math.max(m, Number(a.ORDER_INDEX) || 0), 0);

  const newAccounts: { ACCOUNT: string; LINE: string | null; ORDER_INDEX: number }[] = [];
  const fixLines: { account: string; line: string }[] = [];
  const entryRows: { MONTH_ID: number; ACCOUNT: string; AMOUNT: number }[] = [];
  for (const [k, r] of merged) {
    const hit = byLower.get(k);
    if (hit) {
      if (!hit.line && r.line) fixLines.push({ account: hit.account, line: r.line });
      entryRows.push({ MONTH_ID: id, ACCOUNT: hit.account, AMOUNT: r.amount });
    } else {
      newAccounts.push({ ACCOUNT: r.account, LINE: r.line, ORDER_INDEX: 0 });
      entryRows.push({ MONTH_ID: id, ACCOUNT: r.account, AMOUNT: r.amount });
    }
  }

  // new accounts land in A-Z order (the Mapping tab lists them by this order; you can move them afterwards)
  newAccounts.sort((a, b) => a.ACCOUNT.localeCompare(b.ACCOUNT, 'en', { sensitivity: 'base', numeric: true }));
  newAccounts.forEach((a, i) => { a.ORDER_INDEX = baseOrder + i + 1; });

  const chunk = <T,>(a: T[], n = 500) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
  for (const part of chunk(newAccounts)) {
    const { error } = await db.from(ACCOUNTS).insert(part);
    if (error) throw new Error(error.message);
  }
  for (const f of fixLines) {
    const { error } = await db.from(ACCOUNTS).update({ LINE: f.line }).eq('ACCOUNT', f.account);
    if (error) throw new Error(error.message);
  }
  // the accounts that are a share of Net Sales stay (unless the file brings the same account with an amount)
  const keptShares = (await readEntryRows()).filter((e) => e.MONTH_ID === id && e.PCT !== null && !entryRows.some((r) => r.ACCOUNT.toLowerCase() === e.ACCOUNT.toLowerCase()));
  const del = await db.from(ENTRIES).delete().eq('MONTH_ID', id);
  if (del.error) throw new Error(del.error.message);
  for (const part of chunk(entryRows)) {
    const { error } = await db.from(ENTRIES).insert(part);
    if (error) throw new Error(error.message);
  }
  for (const k of keptShares) await writeEntry(id, k.ACCOUNT, 0, k.PCT);
  await db.from(MONTHS).update({ UPDATED_BY: user.name || String(user.id), UPDATED_AT: new Date().toISOString() }).eq('ID', id);

  const lines = await readAll(ACCOUNTS, 'ACCOUNT, LINE', 'ACCOUNT');
  const lineMap = new Map<string, string | null>(lines.map((a: any) => [String(a.ACCOUNT), a.LINE || null]));
  return {
    accounts: entryRows.length,
    added: newAccounts.length,
    unmapped: entryRows.filter((e) => !lineMap.get(e.ACCOUNT)).length,
  };
}

// ── Upload tab → one card: its accounts (add / edit / delete) ───────────

export async function getMonthDetail(monthId: number): Promise<MonthDetail> {
  await requireUser(['upload', 'mapping'], false);
  const db = getSupabaseAdmin();
  const { data: month } = await db.from(MONTHS).select('ID, NAME').eq('ID', monthId).maybeSingle();
  if (!month) throw new Error('This card no longer exists');
  const [allEntries, accounts, sections] = await Promise.all([readEntryRows(), readAll(ACCOUNTS, 'ACCOUNT, LINE, ORDER_INDEX', 'ORDER_INDEX'), readSections()]);
  const entries = allEntries.filter((e) => e.MONTH_ID === monthId);
  const info = new Map<string, { line: string | null; order: number }>(accounts.map((a: any) => [String(a.ACCOUNT), { line: a.LINE || null, order: Number(a.ORDER_INDEX) || 0 }]));
  const net = netSalesByMonth(entries, (a) => info.get(a)?.line || null);
  const secIdx = new Map(sections.map((x, i) => [x.key, i]));
  const rows = entries
    .map((e) => ({ account: e.ACCOUNT, amount: amountOfEntry(e, net), pct: e.PCT, line: info.get(e.ACCOUNT)?.line || null, order: info.get(e.ACCOUNT)?.order || 0 }))
    .sort((a, b) => (a.line ? secIdx.get(a.line) ?? 999 : -1) - (b.line ? secIdx.get(b.line) ?? 999 : -1) || a.order - b.order || a.account.localeCompare(b.account));
  return {
    id: Number(month.ID),
    name: String(month.NAME),
    sections,
    entries: rows,
    accounts: accounts.map((a: any) => ({ account: String(a.ACCOUNT), line: a.LINE || null })),
  };
}

/** Adds an account to the card (oldAccount = null) or edits one of its rows. The account's section is the shared mapping. */
export async function saveMonthEntry(monthId: number, oldAccount: string | null, account: string, amount: number, line: string | null, pct: number | null = null): Promise<{ success: true }> {
  await requireUser('upload', true);
  const n = String(account || '').replace(/\s+/g, ' ').trim();
  const value = Math.round(Number(amount) * 100) / 100;
  if (!n) throw new Error('Please enter the account name');
  if (pct !== null && !Number.isFinite(Number(pct))) throw new Error('Please enter a valid percentage');
  if (pct === null && !Number.isFinite(value)) throw new Error('Please enter a valid amount');
  const db = getSupabaseAdmin();
  const { data: month } = await db.from(MONTHS).select('ID').eq('ID', monthId).maybeSingle();
  if (!month) throw new Error('This card no longer exists');
  const target = line ? sectionKeyOf(await readSections(), line) : null;
  if (line && !target) throw new Error('Unknown section');

  const { data: hit } = await db.from(ACCOUNTS).select('ACCOUNT, LINE').ilike('ACCOUNT', n.replace(/[%_\\]/g, (c) => `\\${c}`)).maybeSingle();
  const name = hit ? String(hit.ACCOUNT) : n;
  const renamed = !!oldAccount && oldAccount !== name;
  if (!oldAccount || renamed) {
    const { data: dup } = await db.from(ENTRIES).select('ACCOUNT').eq('MONTH_ID', monthId).eq('ACCOUNT', name).maybeSingle();
    if (dup) throw new Error('This account is already in this month');
  }
  if (!hit) {
    const { data: last } = await db.from(ACCOUNTS).select('ORDER_INDEX').order('ORDER_INDEX', { ascending: false }).limit(1).maybeSingle();
    const ins = await db.from(ACCOUNTS).insert({ ACCOUNT: name, LINE: target, ORDER_INDEX: (Number(last?.ORDER_INDEX) || 0) + 1 });
    if (ins.error) throw new Error(ins.error.message);
  } else if (oldAccount || target) {
    const u = await db.from(ACCOUNTS).update({ LINE: target }).eq('ACCOUNT', name);
    if (u.error) throw new Error(u.error.message);
  }
  if (renamed) {
    const d = await db.from(ENTRIES).delete().eq('MONTH_ID', monthId).eq('ACCOUNT', oldAccount);
    if (d.error) throw new Error(d.error.message);
  }
  await writeEntry(monthId, name, value, pct === null ? null : Number(pct));
  return { success: true };
}

/** Removes the account from this card only (it stays in the other months and in the mapping list). */
export async function deleteMonthEntry(monthId: number, account: string): Promise<{ success: true }> {
  await requireUser('upload', true);
  const { error } = await getSupabaseAdmin().from(ENTRIES).delete().eq('MONTH_ID', monthId).eq('ACCOUNT', account);
  if (error) throw new Error(error.message);
  return { success: true };
}

// ── Mapping tab ──────────────────────────────────────────────

export async function getMapping(): Promise<MappingData> {
  await requireUser('mapping', false);
  return buildMapping();
}

/** Same data as the Mapping tab, for the Comparison tab. */
export async function getComparisonData(): Promise<MappingData> {
  await requireUser('comparison', false);
  return buildMapping();
}

/** Same data as the Mapping tab, for the P&L tab. */
export async function getPnlData(): Promise<MappingData> {
  await requireUser('pnl', false);
  return buildMapping();
}

/** Moves a whole section up / down inside its block (the subtotals stay where they are). */
export async function moveLine(key: string, direction: 'up' | 'down'): Promise<{ success: true }> {
  await requireUser('mapping', true);
  const all = await ensureSections();
  const me = all.find((s) => s.key === key);
  if (!me) throw new Error('This section no longer exists');
  const group = all.filter((s) => s.block === me.block);
  const i = group.findIndex((s) => s.key === key);
  const j = direction === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= group.length) return { success: true };
  [group[i], group[j]] = [group[j], group[i]];
  const { error } = await getSupabaseAdmin()
    .from(SECTIONS)
    .upsert(group.map((s, k) => sectionRow({ ...s, order: k + 1 })), { onConflict: 'KEY' }); // full rows: an upsert tries an INSERT first, so NAME / BLOCK / SIGN can't be left out
  if (error) throw new Error(error.message);
  return { success: true };
}

async function buildMapping(): Promise<MappingData> {
  const [months, accounts, entries, sections] = await Promise.all([
    readAll(MONTHS, 'ID, NAME', 'ID'),
    readAll(ACCOUNTS, 'ACCOUNT, LINE, ORDER_INDEX', 'ORDER_INDEX'),
    readEntryRows(),
    readSections(),
  ]);
  const lines = new Map<string, string | null>(accounts.map((a: any) => [String(a.ACCOUNT), a.LINE || null]));
  const net = netSalesByMonth(entries, (a) => lines.get(a) || null);
  const amounts = new Map<string, Record<number, number>>();
  const pcts = new Map<string, Record<number, number>>();
  for (const e of entries) {
    const o = amounts.get(e.ACCOUNT) || {};
    o[e.MONTH_ID] = amountOfEntry(e, net);
    amounts.set(e.ACCOUNT, o);
    if (e.PCT !== null) {
      const p = pcts.get(e.ACCOUNT) || {};
      p[e.MONTH_ID] = e.PCT;
      pcts.set(e.ACCOUNT, p);
    }
  }
  return {
    months: sortByMonth(months.map((m: any) => ({ id: Number(m.ID), name: String(m.NAME) }))),
    sections,
    accounts: accounts.map((a: any) => ({
      account: String(a.ACCOUNT),
      line: a.LINE || null,
      order: Number(a.ORDER_INDEX) || 0,
      amounts: amounts.get(String(a.ACCOUNT)) || {},
      pcts: pcts.get(String(a.ACCOUNT)) || {},
    })),
  };
}

/** Maps an account to a line (null = unmapped). It goes to the end of that line's order. */
export async function setAccountLine(account: string, line: string | null): Promise<{ success: true }> {
  await requireUser('mapping', true);
  const db = getSupabaseAdmin();
  const target = line ? sectionKeyOf(await readSections(), line) : null;
  if (line && !target) throw new Error('Unknown section');
  const { data: last } = await db.from(ACCOUNTS).select('ORDER_INDEX').order('ORDER_INDEX', { ascending: false }).limit(1).maybeSingle();
  const { error } = await db.from(ACCOUNTS).update({ LINE: target, ORDER_INDEX: (Number(last?.ORDER_INDEX) || 0) + 1 }).eq('ACCOUNT', account);
  if (error) throw new Error(error.message);
  return { success: true };
}

/** Renames an account everywhere (its mapping and every month's amount). */
export async function renameAccount(oldName: string, newName: string): Promise<{ success: true }> {
  await requireUser('mapping', true);
  return doRenameAccount(oldName, newName);
}

async function doRenameAccount(oldName: string, newName: string): Promise<{ success: true }> {
  const from = String(oldName || '');
  const to = String(newName || '').replace(/\s+/g, ' ').trim();
  if (!to) throw new Error('Please enter a name');
  if (to === from) return { success: true };
  const db = getSupabaseAdmin();
  const { data: clash } = await db.from(ACCOUNTS).select('ACCOUNT').ilike('ACCOUNT', to.replace(/[%_\\]/g, (c) => `\\${c}`)).neq('ACCOUNT', from).maybeSingle();
  if (clash) throw new Error('Another account already has this name');
  const a = await db.from(ACCOUNTS).update({ ACCOUNT: to }).eq('ACCOUNT', from);
  if (a.error) throw new Error(a.error.message);
  const e = await db.from(ENTRIES).update({ ACCOUNT: to }).eq('ACCOUNT', from);
  if (e.error) {
    await db.from(ACCOUNTS).update({ ACCOUNT: from }).eq('ACCOUNT', to);
    throw new Error(e.error.message);
  }
  return { success: true };
}

/** Moves an account up / down inside its line. */
export async function moveAccount(account: string, direction: 'up' | 'down'): Promise<{ success: true }> {
  await requireUser('mapping', true);
  const db = getSupabaseAdmin();
  const { data: me } = await db.from(ACCOUNTS).select('ACCOUNT, LINE').eq('ACCOUNT', account).maybeSingle();
  if (!me) throw new Error('This account no longer exists');
  let q = db.from(ACCOUNTS).select('ACCOUNT, ORDER_INDEX');
  q = me.LINE ? q.eq('LINE', me.LINE) : q.is('LINE', null);
  const { data, error } = await q.order('ORDER_INDEX', { ascending: true }).order('ACCOUNT', { ascending: true });
  if (error) throw new Error(error.message);
  const list = (data || []).map((a: any) => String(a.ACCOUNT));
  const i = list.indexOf(account);
  const j = direction === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return { success: true };
  [list[i], list[j]] = [list[j], list[i]];
  const results = await Promise.all(list.map((a, idx) => db.from(ACCOUNTS).update({ ORDER_INDEX: idx + 1 }).eq('ACCOUNT', a)));
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);
  return { success: true };
}

// ── Manage tab: sections + accounts ──────────────────────────

export async function getManageData(): Promise<MappingData> {
  await requireUser('manage', false);
  return buildMapping();
}

const BLOCKS_OK = (b: unknown): b is SectionBlock => BLOCK_ORDER.includes(b as SectionBlock);

export async function createSection(name: string, block: SectionBlock, sign: SectionSign): Promise<{ success: true }> {
  await requireUser('manage', true);
  const n = String(name || '').replace(/\s+/g, ' ').trim();
  if (!n) throw new Error('Please enter a name');
  if (!BLOCKS_OK(block)) throw new Error('Choose where the section goes');
  const all = await ensureSections();
  if (all.some((s) => s.name.toLowerCase() === n.toLowerCase())) throw new Error('A section with this name already exists');
  const key = `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const order = all.reduce((m, s) => Math.max(m, s.order), 0) + 1;
  const { error } = await getSupabaseAdmin().from(SECTIONS).insert(sectionRow({ key, name: n, block, sign: sign === 'income' ? 'income' : 'expense', order }));
  if (error) throw new Error(error.message);
  return { success: true };
}

export async function updateSection(key: string, patch: { name?: string; block?: SectionBlock; sign?: SectionSign }): Promise<{ success: true }> {
  await requireUser('manage', true);
  const all = await ensureSections();
  const me = all.find((s) => s.key === key);
  if (!me) throw new Error('This section no longer exists');
  const upd: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    const n = String(patch.name).replace(/\s+/g, ' ').trim();
    if (!n) throw new Error('Please enter a name');
    if (all.some((s) => s.key !== key && s.name.toLowerCase() === n.toLowerCase())) throw new Error('A section with this name already exists');
    upd.NAME = n;
  }
  if (key !== NET_SALES_KEY) {
    if (patch.block !== undefined) {
      if (!BLOCKS_OK(patch.block)) throw new Error('Choose where the section goes');
      if (patch.block !== me.block) {
        upd.BLOCK = patch.block;
        upd.ORDER_INDEX = all.filter((s) => s.block === patch.block).reduce((m, s) => Math.max(m, s.order), 0) + 1;
      }
    }
    if (patch.sign !== undefined) upd.SIGN = patch.sign === 'income' ? 'income' : 'expense';
  }
  if (Object.keys(upd).length === 0) return { success: true };
  const { error } = await getSupabaseAdmin().from(SECTIONS).update(upd).eq('KEY', key);
  if (error) throw new Error(error.message);
  return { success: true };
}

/** Deletes a section; its accounts go back to "Not mapped". Net Sales can not be deleted (the % column depends on it). */
export async function deleteSection(key: string): Promise<{ success: true }> {
  await requireUser('manage', true);
  if (key === NET_SALES_KEY) throw new Error('Net Sales can not be deleted');
  await ensureSections();
  const db = getSupabaseAdmin();
  const a = await db.from(ACCOUNTS).update({ LINE: null }).eq('LINE', key);
  if (a.error) throw new Error(a.error.message);
  const d = await db.from(SECTIONS).delete().eq('KEY', key);
  if (d.error) throw new Error(d.error.message);
  return { success: true };
}

export async function createAccount(name: string, line: string | null, monthId?: number | null, amount?: number | null): Promise<{ success: true }> {
  await requireUser('manage', true);
  const n = String(name || '').replace(/\s+/g, ' ').trim();
  if (!n) throw new Error('Please enter a name');
  const db = getSupabaseAdmin();
  const target = line ? sectionKeyOf(await readSections(), line) : null;
  if (line && !target) throw new Error('Unknown section');
  const { data: dup } = await db.from(ACCOUNTS).select('ACCOUNT').ilike('ACCOUNT', n.replace(/[%_\\]/g, (c) => `\\${c}`)).maybeSingle();
  if (dup) throw new Error('An account with this name already exists');
  const { data: last } = await db.from(ACCOUNTS).select('ORDER_INDEX').order('ORDER_INDEX', { ascending: false }).limit(1).maybeSingle();
  const ins = await db.from(ACCOUNTS).insert({ ACCOUNT: n, LINE: target, ORDER_INDEX: (Number(last?.ORDER_INDEX) || 0) + 1 });
  if (ins.error) throw new Error(ins.error.message);
  if (monthId && amount !== null && amount !== undefined && Number.isFinite(Number(amount))) {
    const e = await db.from(ENTRIES).upsert({ MONTH_ID: monthId, ACCOUNT: n, AMOUNT: Math.round(Number(amount) * 100) / 100 }, { onConflict: 'MONTH_ID,ACCOUNT' });
    if (e.error) throw new Error(e.error.message);
  }
  return { success: true };
}

/** Edits an account: name, section and the amount in each month (null = no amount in that month). */
export async function updateAccount(
  oldName: string,
  patch: { name: string; line: string | null; amounts: Record<number, number | null>; pcts?: Record<number, number> },
): Promise<{ success: true }> {
  await requireUser('manage', true);
  const db = getSupabaseAdmin();
  const target = patch.line ? sectionKeyOf(await readSections(), patch.line) : null;
  if (patch.line && !target) throw new Error('Unknown section');
  if (String(patch.name || '').replace(/\s+/g, ' ').trim() !== oldName) await doRenameAccount(oldName, patch.name);
  const name = String(patch.name || '').replace(/\s+/g, ' ').trim() || oldName;
  const u = await db.from(ACCOUNTS).update({ LINE: target }).eq('ACCOUNT', name);
  if (u.error) throw new Error(u.error.message);
  for (const [mid, val] of Object.entries(patch.amounts || {})) {
    const monthId = Number(mid);
    if (val === null || val === undefined || !Number.isFinite(Number(val))) {
      const r = await db.from(ENTRIES).delete().eq('MONTH_ID', monthId).eq('ACCOUNT', name);
      if (r.error) throw new Error(r.error.message);
    } else {
      await writeEntry(monthId, name, Math.round(Number(val) * 100) / 100, null);
    }
  }
  for (const [mid, p] of Object.entries(patch.pcts || {})) {
    if (!Number.isFinite(Number(p))) throw new Error('Invalid percentage');
    await writeEntry(Number(mid), name, 0, Number(p));
  }
  return { success: true };
}

export async function deleteAccount(name: string): Promise<{ success: true }> {
  await requireUser('manage', true);
  const db = getSupabaseAdmin();
  const e = await db.from(ENTRIES).delete().eq('ACCOUNT', name);
  if (e.error) throw new Error(e.error.message);
  const a = await db.from(ACCOUNTS).delete().eq('ACCOUNT', name);
  if (a.error) throw new Error(a.error.message);
  return { success: true };
}
