'use server';

// Analytic Allocation
// Tables (RLS on, no public access — only reachable through these actions):
//   web_ANALYTIC_ACCOUNTS     analytic accounts
//   web_ANALYTIC_PROJECTS     projects (optional, chosen next to an account in a split)
//   web_ANALYTIC_PEOPLE       people + their default split (ACCOUNTS jsonb)
//   web_ANALYTIC_ALLOCATIONS  saved allocations (archive) with PEOPLE + LINES jsonb snapshots
//   web_ANALYTIC_EXPENSES     what was charged to each account / project per month (one row per name + month)
// Accounts and people are shared by everyone with the tab. Archive: each user sees his own, the admin sees all;
// only the admin edits / deletes a saved allocation.

import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/session';
import {
  ANALYTIC_SYSTEM_ID,
  byName,
  cleanSplit,
  computeAllocation,
  round2,
  toUuid,
  type AnalyticAccount,
  type AnalyticProject,
  type AnalyticPermissions,
  type AnalyticPerson,
  type AnalyticTabId,
  type Allocation,
  type AllocationInput,
  type AllocationPerson,
  type ExpenseEntry,
  nameKey,
} from '../Utils/AnalyticTypes';

const ACCOUNTS = 'web_ANALYTIC_ACCOUNTS';
const PROJECTS = 'web_ANALYTIC_PROJECTS';
const PEOPLE = 'web_ANALYTIC_PEOPLE';
const ALLOCATIONS = 'web_ANALYTIC_ALLOCATIONS';
const EXPENSES = 'web_ANALYTIC_EXPENSES';
const ALL_TABS: AnalyticTabId[] = ['allocate', 'accounts', 'projects', 'people', 'archive', 'expenses'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ─────────────────────────────────────────────────────────────
//  Permissions (Admin Control → 'analytic-allocation', tabs: accounts / people / allocate / archive)
// ─────────────────────────────────────────────────────────────
function permissionsOf(user: SessionUserRecord): AnalyticPermissions {
  if (isAdminUser(user, ANALYTIC_SYSTEM_ID)) return { tabs: [...ALL_TABS], admin: true };
  const raw = String(user.role || '').trim();
  if (!raw) return { tabs: [...ALL_TABS], admin: false };
  let perms: Record<string, unknown>;
  try {
    perms = JSON.parse(raw);
  } catch {
    return { tabs: [...ALL_TABS], admin: false };
  }
  if (Array.isArray(perms.systems) && !perms.systems.includes(ANALYTIC_SYSTEM_ID)) return { tabs: [], admin: false };
  const list = perms[ANALYTIC_SYSTEM_ID];
  // 'projects' follows 'accounts' (it used to be a part of that tab), so nobody loses it
  return { tabs: Array.isArray(list) ? ALL_TABS.filter((t) => list.includes(t) || (t === 'projects' && list.includes('accounts'))) : [...ALL_TABS], admin: false };
}

async function requireUser(): Promise<SessionUserRecord> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  return user;
}

async function requireTab(...tabs: AnalyticTabId[]) {
  const user = await requireUser();
  const perms = permissionsOf(user);
  if (!tabs.some((t) => perms.tabs.includes(t))) throw new UnauthorizedError("You don't have permission for this action.");
  return { user, perms };
}

/** jsonb filter value for PEOPLE @> [...]: must be sent as JSON text (an array would be sent as a Postgres array → "invalid input syntax for type json"). */
const peopleHas = (items: Record<string, string>[]) => JSON.stringify(items);

const cleanName = (s: unknown, max = 120) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const dupError = (error: any, what: string) => (error?.code === '23505' ? new Error(`${what} already exists`) : new Error(error?.message || 'Database error'));

export async function getAnalyticPermissions(): Promise<AnalyticPermissions> {
  return permissionsOf(await requireUser());
}

// ─────────────────────────────────────────────────────────────
//  Accounts
// ─────────────────────────────────────────────────────────────
export async function listAnalyticAccounts(): Promise<AnalyticAccount[]> {
  await requireTab(...ALL_TABS);
  const { data, error } = await getSupabaseAdmin().from(ACCOUNTS).select('ID, NAME, IS_ACTIVE');
  if (error) throw new Error(error.message);
  return (data || []).map((r: any) => ({ ID: String(r.ID), NAME: String(r.NAME), IS_ACTIVE: r.IS_ACTIVE !== false })).sort((a, b) => byName(a.NAME, b.NAME));
}

export async function saveAnalyticAccount(input: { ID?: string; NAME: string; IS_ACTIVE?: boolean }): Promise<AnalyticAccount> {
  await requireTab('accounts');
  const db = getSupabaseAdmin();
  const NAME = cleanName(input?.NAME, 80);
  if (!NAME) throw new Error('Account name is required');
  const IS_ACTIVE = input?.IS_ACTIVE !== false;

  if (!input?.ID) {
    const { data, error } = await db.from(ACCOUNTS).insert({ NAME, IS_ACTIVE }).select('ID, NAME, IS_ACTIVE').single();
    if (error) throw dupError(error, `Account "${NAME}"`);
    return { ID: String(data.ID), NAME: data.NAME, IS_ACTIVE: data.IS_ACTIVE !== false };
  }

  const { data: old, error: oldErr } = await db.from(ACCOUNTS).select('NAME').eq('ID', input.ID).single();
  if (oldErr) throw new Error(oldErr.message);
  const { data, error } = await db.from(ACCOUNTS).update({ NAME, IS_ACTIVE }).eq('ID', input.ID).select('ID, NAME, IS_ACTIVE').single();
  if (error) throw dupError(error, `Account "${NAME}"`);

  // Renamed: carry the new name into the people's default splits (saved allocations keep their snapshot)
  if (old.NAME !== NAME) {
    const { data: people } = await db.from(PEOPLE).select('ID, ACCOUNTS');
    for (const p of people || []) {
      const split = cleanSplit(p.ACCOUNTS);
      if (!split.some((s) => s.ACCOUNT === old.NAME)) continue;
      await db.from(PEOPLE).update({ ACCOUNTS: cleanSplit(split.map((s) => (s.ACCOUNT === old.NAME ? { ...s, ACCOUNT: NAME } : s))) }).eq('ID', p.ID);
    }
  }
  return { ID: String(data.ID), NAME: data.NAME, IS_ACTIVE: data.IS_ACTIVE !== false };
}

export async function deleteAnalyticAccount(id: string): Promise<{ success: true }> {
  await requireTab('accounts');
  const db = getSupabaseAdmin();
  const { data: acc } = await db.from(ACCOUNTS).select('NAME').eq('ID', id).single();
  if (acc) {
    const { data: people } = await db.from(PEOPLE).select('NAME, ACCOUNTS');
    const users = (people || []).filter((p: any) => cleanSplit(p.ACCOUNTS).some((s) => s.ACCOUNT === acc.NAME)).map((p: any) => p.NAME);
    if (users.length) throw new Error(`"${acc.NAME}" is used by ${users.slice(0, 3).join(', ')}${users.length > 3 ? ` +${users.length - 3}` : ''}. Remove it from them or make it inactive.`);
  }
  const { error } = await db.from(ACCOUNTS).delete().eq('ID', id);
  if (error) throw new Error(error.message);
  return { success: true };
}

/** Same account + project line twice after a merge: the fixed percentages are added (an equal-share line stays equal-share). */
function joinSplit(lines: any[]) {
  const by = new Map<string, any>();
  for (const l of lines) {
    const key = `${String(l?.ACCOUNT ?? '').trim()}|${String(l?.PROJECT ?? '').trim()}`.toLowerCase();
    const prev = by.get(key);
    if (!prev) by.set(key, { ...l });
    else prev.PCT = prev.PCT === null || prev.PCT === undefined || l.PCT === null || l.PCT === undefined ? null : Math.min(100, round2(Number(prev.PCT) + Number(l.PCT)));
  }
  return cleanSplit(Array.from(by.values()));
}

/** Moves the saved expenses of one name to another (amounts of the same month are added). Silent when the expenses table does not exist yet. */
async function moveExpenses(db: ReturnType<typeof getSupabaseAdmin>, from: string, to: string, kind: 'account' | 'project') {
  const { data: rows, error } = await db.from(EXPENSES).select('ID, MONTH, AMOUNT').eq('NAME', from);
  if (error || !rows?.length) return;
  const { data: mine } = await db.from(EXPENSES).select('MONTH, AMOUNT').eq('NAME', to);
  const have = new Map((mine || []).map((r: any) => [String(r.MONTH), Number(r.AMOUNT) || 0]));
  const now = new Date().toISOString();
  const up = rows.map((r: any) => ({ NAME: to, KIND: kind, MONTH: String(r.MONTH), AMOUNT: round2((have.get(String(r.MONTH)) || 0) + (Number(r.AMOUNT) || 0)), UPDATED_AT: now }));
  const { error: upErr } = await db.from(EXPENSES).upsert(up, { onConflict: 'NAME,MONTH' });
  if (upErr) throw new Error(upErr.message);
  await db.from(EXPENSES).delete().eq('NAME', from);
}

/** Merges account `sourceId` into account `targetId`: the people's splits and the saved expenses move to the target, the source is deleted.
 *  Saved allocations keep their own copy (like a rename). */
export async function mergeAnalyticAccounts(sourceId: string, targetId: string): Promise<{ success: true }> {
  await requireTab('accounts');
  if (!sourceId || !targetId || sourceId === targetId) throw new Error('Choose two different accounts');
  const db = getSupabaseAdmin();
  const [{ data: src }, { data: dst }] = await Promise.all([db.from(ACCOUNTS).select('NAME').eq('ID', sourceId).single(), db.from(ACCOUNTS).select('NAME').eq('ID', targetId).single()]);
  if (!src || !dst) throw new Error('Account not found');
  const { data: people } = await db.from(PEOPLE).select('ID, ACCOUNTS');
  for (const p of people || []) {
    const split = cleanSplit(p.ACCOUNTS);
    if (!split.some((x) => x.ACCOUNT === src.NAME)) continue;
    await db.from(PEOPLE).update({ ACCOUNTS: joinSplit(split.map((x) => (x.ACCOUNT === src.NAME ? { ...x, ACCOUNT: dst.NAME } : x))), UPDATED_AT: new Date().toISOString() }).eq('ID', p.ID);
  }
  await moveExpenses(db, src.NAME, dst.NAME, 'account');
  const { error } = await db.from(ACCOUNTS).delete().eq('ID', sourceId);
  if (error) throw new Error(error.message);
  return { success: true };
}

// ─────────────────────────────────────────────────────────────
//  Projects (managed in the Accounts tab; a split line can be an account + a project)
// ─────────────────────────────────────────────────────────────
const projectError = (error: any, name: string) =>
  error?.code === '42P01' || /does not exist|schema cache/i.test(String(error?.message || ''))
    ? new Error('The projects table is not created yet (web_ANALYTIC_PROJECTS). Run the SQL for it first.')
    : dupError(error, `Project "${name}"`);

export async function listAnalyticProjects(): Promise<AnalyticProject[]> {
  await requireTab(...ALL_TABS);
  const { data, error } = await getSupabaseAdmin().from(PROJECTS).select('ID, NAME, IS_ACTIVE');
  if (error) return []; // no projects table yet: the module works as before
  return (data || []).map((r: any) => ({ ID: String(r.ID), NAME: String(r.NAME), IS_ACTIVE: r.IS_ACTIVE !== false })).sort((a, b) => byName(a.NAME, b.NAME));
}

export async function saveAnalyticProject(input: { ID?: string; NAME: string; IS_ACTIVE?: boolean }): Promise<AnalyticProject> {
  await requireTab('projects');
  const db = getSupabaseAdmin();
  const NAME = cleanName(input?.NAME, 80);
  if (!NAME) throw new Error('Project name is required');
  const IS_ACTIVE = input?.IS_ACTIVE !== false;

  if (!input?.ID) {
    const { data, error } = await db.from(PROJECTS).insert({ NAME, IS_ACTIVE }).select('ID, NAME, IS_ACTIVE').single();
    if (error) throw projectError(error, NAME);
    return { ID: String(data.ID), NAME: data.NAME, IS_ACTIVE: data.IS_ACTIVE !== false };
  }

  const { data: old, error: oldErr } = await db.from(PROJECTS).select('NAME').eq('ID', input.ID).single();
  if (oldErr) throw projectError(oldErr, NAME);
  const { data, error } = await db.from(PROJECTS).update({ NAME, IS_ACTIVE }).eq('ID', input.ID).select('ID, NAME, IS_ACTIVE').single();
  if (error) throw projectError(error, NAME);

  // Renamed: carry the new name into the people's default splits (saved allocations keep their snapshot)
  if (old.NAME !== NAME) {
    const { data: people } = await db.from(PEOPLE).select('ID, ACCOUNTS');
    for (const p of people || []) {
      const split = cleanSplit(p.ACCOUNTS);
      if (!split.some((x) => x.PROJECT === old.NAME)) continue;
      await db.from(PEOPLE).update({ ACCOUNTS: cleanSplit(split.map((x) => (x.PROJECT === old.NAME ? { ...x, PROJECT: NAME } : x))) }).eq('ID', p.ID);
    }
  }
  return { ID: String(data.ID), NAME: data.NAME, IS_ACTIVE: data.IS_ACTIVE !== false };
}

export async function deleteAnalyticProject(id: string): Promise<{ success: true }> {
  await requireTab('projects');
  const db = getSupabaseAdmin();
  const { data: pr } = await db.from(PROJECTS).select('NAME').eq('ID', id).single();
  if (pr) {
    const { data: people } = await db.from(PEOPLE).select('NAME, ACCOUNTS');
    const users = (people || []).filter((p: any) => cleanSplit(p.ACCOUNTS).some((x) => x.PROJECT === pr.NAME)).map((p: any) => p.NAME);
    if (users.length) throw new Error(`"${pr.NAME}" is used by ${users.slice(0, 3).join(', ')}${users.length > 3 ? ` +${users.length - 3}` : ''}. Remove it from them or make it inactive.`);
  }
  const { error } = await db.from(PROJECTS).delete().eq('ID', id);
  if (error) throw new Error(error.message);
  return { success: true };
}

/** Merges project `sourceId` into project `targetId` (same as accounts: splits and expenses move, the source is deleted). */
export async function mergeAnalyticProjects(sourceId: string, targetId: string): Promise<{ success: true }> {
  await requireTab('projects');
  if (!sourceId || !targetId || sourceId === targetId) throw new Error('Choose two different projects');
  const db = getSupabaseAdmin();
  const [{ data: src }, { data: dst }] = await Promise.all([db.from(PROJECTS).select('NAME').eq('ID', sourceId).single(), db.from(PROJECTS).select('NAME').eq('ID', targetId).single()]);
  if (!src || !dst) throw new Error('Project not found');
  const { data: people } = await db.from(PEOPLE).select('ID, ACCOUNTS');
  for (const p of people || []) {
    const split = cleanSplit(p.ACCOUNTS);
    if (!split.some((x) => x.PROJECT === src.NAME)) continue;
    await db.from(PEOPLE).update({ ACCOUNTS: joinSplit(split.map((x) => (x.PROJECT === src.NAME ? { ...x, PROJECT: dst.NAME } : x))), UPDATED_AT: new Date().toISOString() }).eq('ID', p.ID);
  }
  await moveExpenses(db, src.NAME, dst.NAME, 'project');
  const { error } = await db.from(PROJECTS).delete().eq('ID', sourceId);
  if (error) throw projectError(error, src.NAME);
  return { success: true };
}

// ─────────────────────────────────────────────────────────────
//  People
// ─────────────────────────────────────────────────────────────
const toPerson = (r: any): AnalyticPerson => ({
  ID: String(r.ID),
  NAME: String(r.NAME),
  NOTES: String(r.NOTES || ''),
  ACCOUNTS: cleanSplit(r.ACCOUNTS),
  IS_ACTIVE: r.IS_ACTIVE !== false,
});

export async function listAnalyticPeople(): Promise<AnalyticPerson[]> {
  await requireTab(...ALL_TABS);
  const { data, error } = await getSupabaseAdmin().from(PEOPLE).select('ID, NAME, NOTES, ACCOUNTS, IS_ACTIVE');
  if (error) throw new Error(error.message);
  return (data || []).map(toPerson).sort((a, b) => byName(a.NAME, b.NAME));
}

export async function saveAnalyticPerson(input: { ID?: string; NAME: string; NOTES?: string; ACCOUNTS: unknown; IS_ACTIVE?: boolean }): Promise<AnalyticPerson> {
  await requireTab('people');
  const NAME = cleanName(input?.NAME);
  if (!NAME) throw new Error('Name is required');
  const record = {
    NAME,
    NOTES: String(input?.NOTES || '').trim().slice(0, 300),
    ACCOUNTS: cleanSplit(input?.ACCOUNTS),
    IS_ACTIVE: input?.IS_ACTIVE !== false,
    UPDATED_AT: new Date().toISOString(),
  };
  const fixed = record.ACCOUNTS.reduce((s, a) => s + (a.PCT ?? 0), 0);
  if (fixed > 100.001) throw new Error('The fixed percentages are more than 100%');
  if (record.ACCOUNTS.length && record.ACCOUNTS.every((a) => a.PCT !== null) && Math.abs(fixed - 100) > 0.001)
    throw new Error(`The percentages add up to ${round2(fixed)}%, not 100%`);

  const db = getSupabaseAdmin();
  const old = input?.ID ? (await db.from(PEOPLE).select('NAME').eq('ID', input.ID).single()).data : null;
  const q = input?.ID ? db.from(PEOPLE).update(record).eq('ID', input.ID) : db.from(PEOPLE).insert(record);
  const { data, error } = await q.select('ID, NAME, NOTES, ACCOUNTS, IS_ACTIVE').single();
  if (error) throw dupError(error, `"${NAME}"`);

  // Renamed: the saved allocations of this person (linked by ID) take the new name
  if (old && old.NAME !== NAME) {
    const { data: allocs } = await db.from(ALLOCATIONS).select('ID, PEOPLE, LINES').filter('PEOPLE', 'cs', peopleHas([{ PERSON_ID: String(input.ID) }]));
    for (const a of allocs || []) {
      const people = (Array.isArray(a.PEOPLE) ? a.PEOPLE : []) as any[];
      const oldNames = new Set(people.filter((p) => String(p.PERSON_ID) === String(input.ID)).map((p) => String(p.NAME)));
      await db
        .from(ALLOCATIONS)
        .update({
          PEOPLE: people.map((p) => (String(p.PERSON_ID) === String(input.ID) ? { ...p, NAME } : p)),
          LINES: ((Array.isArray(a.LINES) ? a.LINES : []) as any[]).map((l) => (oldNames.has(String(l.PERSON)) ? { ...l, PERSON: NAME } : l)),
        })
        .eq('ID', a.ID);
    }
  }
  return toPerson(data);
}

export async function deleteAnalyticPerson(id: string): Promise<{ success: true }> {
  await requireTab('people');
  const db = getSupabaseAdmin();
  // Not allowed while the person is in a saved allocation (linked by ID; old allocations by name)
  const { data: person } = await db.from(PEOPLE).select('NAME').eq('ID', id).single();
  const [byId, byNameRes] = await Promise.all([
    db.from(ALLOCATIONS).select('ID', { count: 'exact', head: true }).filter('PEOPLE', 'cs', peopleHas([{ PERSON_ID: String(id) }])),
    person ? db.from(ALLOCATIONS).select('ID', { count: 'exact', head: true }).filter('PEOPLE', 'cs', peopleHas([{ NAME: person.NAME }])) : Promise.resolve({ count: 0, error: null }),
  ]);
  if (byId.error) throw new Error(byId.error.message);
  const used = Math.max(byId.count || 0, byNameRes.count || 0);
  if (used > 0) throw new Error(`${person?.NAME || 'This person'} is in ${used} saved allocation${used === 1 ? '' : 's'} in the archive. Make him inactive instead.`);
  const { error } = await db.from(PEOPLE).delete().eq('ID', id);
  if (error) throw new Error(error.message);
  return { success: true };
}

/** Merges person `sourceId` into person `targetId`: the saved allocations of the source (linked by ID, old ones by name)
 *  move to the target (ID + name in PEOPLE and LINES), then the source is deleted. The target keeps its own default accounts. */
export async function mergeAnalyticPeople(sourceId: string, targetId: string): Promise<{ success: true }> {
  await requireTab('people');
  if (!sourceId || !targetId || sourceId === targetId) throw new Error('Choose two different people');
  const db = getSupabaseAdmin();
  const [{ data: src }, { data: dst }] = await Promise.all([db.from(PEOPLE).select('ID, NAME').eq('ID', sourceId).single(), db.from(PEOPLE).select('ID, NAME').eq('ID', targetId).single()]);
  if (!src || !dst) throw new Error('Person not found');

  const [byId, byNameRes] = await Promise.all([
    db.from(ALLOCATIONS).select('ID, PEOPLE, LINES').filter('PEOPLE', 'cs', peopleHas([{ PERSON_ID: String(sourceId) }])),
    db.from(ALLOCATIONS).select('ID, PEOPLE, LINES').filter('PEOPLE', 'cs', peopleHas([{ NAME: src.NAME }])),
  ]);
  if (byId.error) throw new Error(byId.error.message);
  if (byNameRes.error) throw new Error(byNameRes.error.message);
  const allocs = new Map<string, any>();
  for (const a of [...(byId.data || []), ...(byNameRes.data || [])]) allocs.set(String(a.ID), a);

  const isSource = (p: any) => String(p?.PERSON_ID ?? '') === String(sourceId) || (!p?.PERSON_ID && String(p?.NAME) === src.NAME);
  for (const a of allocs.values()) {
    const people = (Array.isArray(a.PEOPLE) ? a.PEOPLE : []) as any[];
    const oldNames = new Set(people.filter(isSource).map((p) => String(p.NAME)));
    if (!oldNames.size) continue;
    const { error } = await db
      .from(ALLOCATIONS)
      .update({
        PEOPLE: people.map((p) => (isSource(p) ? { ...p, PERSON_ID: String(dst.ID), NAME: dst.NAME } : p)),
        LINES: ((Array.isArray(a.LINES) ? a.LINES : []) as any[]).map((l) => (oldNames.has(String(l.PERSON)) ? { ...l, PERSON: dst.NAME } : l)),
      })
      .eq('ID', a.ID);
    if (error) throw new Error(error.message);
  }

  const { error } = await db.from(PEOPLE).delete().eq('ID', sourceId);
  if (error) throw new Error(error.message);
  return { success: true };
}

// ─────────────────────────────────────────────────────────────
//  Allocations (archive)
// ─────────────────────────────────────────────────────────────
async function userNames(ids: string[]): Promise<Map<string, string>> {
  const uniq = Array.from(new Set(ids.filter(Boolean)));
  if (!uniq.length) return new Map();
  const { data } = await getSupabaseAdmin().from('bhs_USERS').select('ID, NAME').in('ID', uniq);
  return new Map((data || []).map((u: any) => [String(u.ID), String(u.NAME || '')]));
}

const toAllocation = (r: any, names: Map<string, string>): Allocation => ({
  ID: String(r.ID),
  TITLE: String(r.TITLE || ''),
  ALLOC_DATE: String(r.ALLOC_DATE || '').slice(0, 10),
  AMOUNT: Number(r.AMOUNT) || 0,
  NOTES: String(r.NOTES || ''),
  PEOPLE: (Array.isArray(r.PEOPLE) ? r.PEOPLE : []).map((p: any) => ({
    PERSON_ID: toUuid(p.PERSON_ID),
    NAME: String(p.NAME),
    PCT: p.PCT === null || p.PCT === undefined ? null : Number(p.PCT),
    ...(p.AMOUNT !== undefined && p.AMOUNT !== null ? { AMOUNT: Number(p.AMOUNT) || 0 } : {}), // per-person amount (new style)
    SPLIT: cleanSplit(p.SPLIT),
  })),
  LINES: (Array.isArray(r.LINES) ? r.LINES : []).map((l: any) => ({ PERSON: String(l.PERSON), ACCOUNT: String(l.ACCOUNT), ...(l.PROJECT ? { PROJECT: String(l.PROJECT) } : {}), PCT: Number(l.PCT) || 0, AMOUNT: Number(l.AMOUNT) || 0 })),
  CREATED_BY: String(r.CREATED_BY || ''),
  CREATED_BY_NAME: names.get(String(r.CREATED_BY)) || '',
  CREATED_AT: String(r.CREATED_AT || ''),
  UPDATED_AT: r.UPDATED_AT || null,
});

export async function listAllocations(): Promise<Allocation[]> {
  const { user, perms } = await requireTab('archive');
  const db = getSupabaseAdmin();
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db.from(ALLOCATIONS).select('*');
    if (!perms.admin) q = q.eq('CREATED_BY', String(user.id));
    const { data, error } = await q.order('ALLOC_DATE', { ascending: false }).order('CREATED_AT', { ascending: false }).range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const names = await userNames(rows.map((r) => String(r.CREATED_BY)));
  return rows.map((r) => toAllocation(r, names));
}

export async function saveAllocation(input: AllocationInput): Promise<Allocation> {
  const TITLE = cleanName(input?.TITLE, 150);
  if (!TITLE) throw new Error('Title is required');
  const ALLOC_DATE = String(input?.ALLOC_DATE || '').trim();
  if (!DATE_RE.test(ALLOC_DATE)) throw new Error('Date is required');
  const seen = new Set<string>();
  const perPerson = Array.isArray(input?.PEOPLE) && input.PEOPLE.some((p: any) => p?.AMOUNT !== undefined);
  const PEOPLE: AllocationPerson[] = (Array.isArray(input?.PEOPLE) ? input.PEOPLE : [])
    .map((p: any) => ({
      PERSON_ID: toUuid(p?.PERSON_ID),
      NAME: cleanName(p?.NAME),
      PCT: perPerson ? null : p?.PCT === null || p?.PCT === undefined ? null : Math.min(100, Math.max(0, round2(Number(p.PCT)))),
      ...(perPerson ? { AMOUNT: Math.max(0, round2(Number(p?.AMOUNT) || 0)) } : {}),
      SPLIT: cleanSplit(p?.SPLIT),
    }))
    .filter((p) => p.NAME && !seen.has(p.NAME.toLowerCase()) && seen.add(p.NAME.toLowerCase()));
  if (!PEOPLE.length) throw new Error('Choose at least one person');

  // the total is the sum of the people's amounts (old style: the typed total)
  const AMOUNT = perPerson ? round2(PEOPLE.reduce((s, p) => s + (p.AMOUNT || 0), 0)) : round2(Number(input?.AMOUNT));
  if (!(AMOUNT > 0)) throw new Error('Amount must be greater than zero');

  // Recalculated here so the archive always matches the rules
  const calc = computeAllocation(AMOUNT, PEOPLE);
  if (calc.problems.length) throw new Error(calc.problems[0]);

  const record = { TITLE, ALLOC_DATE, AMOUNT, NOTES: String(input?.NOTES || '').trim().slice(0, 1000), PEOPLE, LINES: calc.lines };
  const db = getSupabaseAdmin();

  if (input?.ID) {
    const user = await requireUser();
    if (!isAdminUser(user, ANALYTIC_SYSTEM_ID, 'edit')) throw new UnauthorizedError('Only the admin can edit a saved allocation.');
    const { data, error } = await db
      .from(ALLOCATIONS)
      .update({ ...record, UPDATED_BY: String(user.id), UPDATED_AT: new Date().toISOString() })
      .eq('ID', input.ID)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return toAllocation(data, await userNames([String(data.CREATED_BY)]));
  }

  const { user } = await requireTab('allocate');
  const { data, error } = await db.from(ALLOCATIONS).insert({ ...record, CREATED_BY: String(user.id) }).select('*').single();
  if (error) throw new Error(error.message);
  return toAllocation(data, new Map([[String(user.id), String(user.name || '')]]));
}

export async function deleteAllocation(id: string): Promise<{ success: true }> {
  const user = await requireUser();
  if (!isAdminUser(user, ANALYTIC_SYSTEM_ID, 'delete')) throw new UnauthorizedError('Only the admin can delete a saved allocation.');
  const { error } = await getSupabaseAdmin().from(ALLOCATIONS).delete().eq('ID', id);
  if (error) throw new Error(error.message);
  return { success: true };
}

// ─────────────────────────────────────────────────────────────
//  Expenses: the amounts charged to an account / project, month by month
// ─────────────────────────────────────────────────────────────
const EXP_COLUMNS = 'ID, NAME, KIND, MONTH, AMOUNT';
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const toExpense = (r: any): ExpenseEntry => ({ ID: String(r.ID), NAME: String(r.NAME || ''), KIND: r.KIND === 'account' || r.KIND === 'project' ? r.KIND : '', MONTH: String(r.MONTH || ''), AMOUNT: round2(Number(r.AMOUNT) || 0) });
const expenseError = (error: any) =>
  error?.code === '42P01' || /relation .* does not exist|Could not find the table/i.test(String(error?.message || ''))
    ? new Error('The expenses table is not created yet (web_ANALYTIC_EXPENSES). Run the SQL for it first.')
    : new Error(error?.message || 'Database error');

/** the account / project list: lower-case name → the saved name + its kind */
async function nameIndex() {
  const db = getSupabaseAdmin();
  const [a, p] = await Promise.all([db.from(ACCOUNTS).select('NAME'), db.from(PROJECTS).select('NAME')]);
  const map = new Map<string, { name: string; kind: 'account' | 'project' }>();
  (p.data || []).forEach((r: any) => map.set(nameKey(r.NAME), { name: String(r.NAME), kind: 'project' }));
  (a.data || []).forEach((r: any) => map.set(nameKey(r.NAME), { name: String(r.NAME), kind: 'account' })); // an account wins when both have the name
  return map;
}

export async function listAnalyticExpenses(): Promise<ExpenseEntry[]> {
  await requireTab('expenses');
  const out: ExpenseEntry[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await getSupabaseAdmin().from(EXPENSES).select(EXP_COLUMNS).order('MONTH', { ascending: false }).range(from, from + size - 1);
    if (error) throw expenseError(error);
    out.push(...(data || []).map(toExpense));
    if (!data || data.length < size) break;
  }
  return out;
}

/** Saves the amount of one name in one month (it replaces what was there). */
export async function saveAnalyticExpense(input: { NAME: string; MONTH: string; AMOUNT: number }): Promise<ExpenseEntry> {
  await requireTab('expenses');
  const NAME = cleanName(input?.NAME, 120);
  if (!NAME) throw new Error('Name is required');
  const MONTH = String(input?.MONTH || '');
  if (!MONTH_RE.test(MONTH)) throw new Error('Choose the month');
  const AMOUNT = round2(Number(input?.AMOUNT));
  if (!Number.isFinite(AMOUNT)) throw new Error('Enter the amount');
  const hit = (await nameIndex()).get(nameKey(NAME));
  const { data, error } = await getSupabaseAdmin()
    .from(EXPENSES)
    .upsert({ NAME: hit?.name || NAME, KIND: hit?.kind || '', MONTH, AMOUNT, UPDATED_AT: new Date().toISOString() }, { onConflict: 'NAME,MONTH' })
    .select(EXP_COLUMNS)
    .single();
  if (error) throw expenseError(error);
  return toExpense(data);
}

export async function deleteAnalyticExpense(id: string): Promise<void> {
  await requireTab('expenses');
  const { error } = await getSupabaseAdmin().from(EXPENSES).delete().eq('ID', id);
  if (error) throw expenseError(error);
}

/** Deletes everything saved for one account / project (all its months). Returns how many amounts were deleted. */
export async function deleteAnalyticExpenseItem(names: string[]): Promise<number> {
  await requireTab('expenses');
  const list = Array.from(new Set((Array.isArray(names) ? names : []).map((n) => cleanName(n, 120)).filter(Boolean)));
  if (!list.length) throw new Error('Choose the account or project');
  const { data, error } = await getSupabaseAdmin().from(EXPENSES).delete().in('NAME', list).select('ID');
  if (error) throw expenseError(error);
  return data?.length || 0;
}

/** Deletes a whole month: the amounts of every account and project in it. Returns how many were deleted. */
export async function deleteAnalyticExpenseMonth(month: string): Promise<number> {
  await requireTab('expenses');
  if (!MONTH_RE.test(String(month || ''))) throw new Error('Choose the month');
  const { data, error } = await getSupabaseAdmin().from(EXPENSES).delete().eq('MONTH', month).select('ID');
  if (error) throw expenseError(error);
  return data?.length || 0;
}

/** Excel import: every row = one name in one month; an existing name + month is replaced. Returns how many were saved. */
export async function importAnalyticExpenses(rows: { name: string; month: string; amount: number }[]): Promise<number> {
  await requireTab('expenses');
  if (!Array.isArray(rows) || !rows.length) throw new Error('Nothing to import');
  if (rows.length > 5000) throw new Error('Too many rows at once (max 5000)');
  const index = await nameIndex();
  const merged = new Map<string, { NAME: string; KIND: string; MONTH: string; AMOUNT: number; UPDATED_AT: string }>();
  const now = new Date().toISOString();
  for (const r of rows) {
    const name = cleanName(r?.name, 120);
    const month = String(r?.month || '');
    const amount = round2(Number(r?.amount));
    if (!name || !MONTH_RE.test(month) || !Number.isFinite(amount)) throw new Error('A row has a missing name, month or amount');
    const hit = index.get(nameKey(name));
    const key = `${nameKey(name)}|${month}`;
    const prev = merged.get(key);
    // the same name twice in one month in the file: the amounts are added
    merged.set(key, { NAME: hit?.name || name, KIND: hit?.kind || '', MONTH: month, AMOUNT: round2((prev?.AMOUNT || 0) + amount), UPDATED_AT: now });
  }
  const list = Array.from(merged.values());
  const db = getSupabaseAdmin();
  for (let i = 0; i < list.length; i += 500) {
    const { error } = await db.from(EXPENSES).upsert(list.slice(i, i + 500), { onConflict: 'NAME,MONTH' });
    if (error) throw expenseError(error);
  }
  return list.length;
}
