'use server';

// ════════════════════════════════════════════════════════════════
//  Salesperson Analysis — server side
//  • listSalespersons: who can be picked (admins / full data access: everyone;
//    other users: only themselves)
//  • getSalespersonData: the salesperson's sales lines + his share of the
//    customers' ledger (same rules as everywhere else: sales invoice → sub
//    customer's SALES_REP, payments follow MATCHING, the rest split equally)
// ════════════════════════════════════════════════════════════════

import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/session';
import { hasFullDebitAccess } from '@/app/CustomersAnalysis/Service/debit_scope';
import { getManagedReps } from '@/app/Admin/Utils/AreaManagers';
import type { Period, SalespersonData, SalespersonOption } from '../Utils/Types';
import { loadCustomers, loadUsers } from './DailyReportData';
import { BuildSalespersonData, LoadSalespersonInputs, ResolveSalespersonId } from './SalespersonData';

const norm = (v: unknown) => String(v ?? '').trim().toUpperCase();
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

async function requireUser(): Promise<SessionUserRecord> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  if (!hasModuleAccess(user)) throw new UnauthorizedError("You don't have access to Salesperson Analysis.");
  return user;
}

/** Admin Control → 'salesperson-analysis' must be enabled for the user (admins always). */
function hasModuleAccess(user: SessionUserRecord): boolean {
  if (isAdminUser(user, 'salesperson-analysis')) return true;
  try {
    const roleStr = String(user.role || '').trim();
    if (!roleStr || roleStr === 'Admin') return true;
    const perms = JSON.parse(roleStr);
    if (Array.isArray(perms.systems)) return perms.systems.includes('salesperson-analysis');
  } catch {
    // no permissions JSON: open (same default as the other modules)
  }
  return true;
}

/** Same rule as the Sales module: admins always; FULL DATA ACCESS alone does not unlock costs. */
function canSeeCosts(user: SessionUserRecord): boolean {
  if (isAdminUser(user, 'salesperson-analysis')) return true;
  try {
    const roleStr = String(user.role || '').trim();
    if (!roleStr || roleStr === 'Admin') return true;
    const perms = JSON.parse(roleStr);
    if (perms['sales-actions'] !== undefined) {
      return Array.isArray(perms['sales-actions']) && perms['sales-actions'].includes('view-costs');
    }
  } catch {
    // default: visible
  }
  return true;
}

/** Salespersons that can be picked by the logged-in user. */
export async function ListSalespersons(): Promise<{ canChoose: boolean; salespersons: SalespersonOption[] }> {
  const user = await requireUser();
  const [{ idByKey, nameById }, customers] = await Promise.all([loadUsers(), loadCustomers()]);

  if (!hasFullDebitAccess(user, 'salesperson-analysis')) {
    const id = idByKey.get(norm(user.id)) || norm(user.id);
    const me = { id, name: nameById.get(id) || user.name };
    // area manager: himself + the salespersons he supervises
    const managed = await getManagedReps(String(user.id));
    if (!managed.ids.length) return { canChoose: false, salespersons: [me] };
    const team = new Map<string, SalespersonOption>([[me.id, me]]);
    for (const rid of managed.ids) {
      const rep = idByKey.get(rid) || rid;
      if (!team.has(rep)) team.set(rep, { id: rep, name: nameById.get(rep) || rid });
    }
    return { canChoose: true, salespersons: Array.from(team.values()).sort((a, b) => a.name.localeCompare(b.name)) };
  }

  const options = new Map<string, SalespersonOption>();
  customers.forEach((c) => {
    if (!c.rep) return;
    const id = idByKey.get(c.rep) || c.rep;
    if (!options.has(id)) options.set(id, { id, name: nameById.get(id) || c.repName || c.rep });
  });
  return {
    canChoose: true,
    salespersons: Array.from(options.values()).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Everything the module needs for one salesperson and one period. */
export async function GetSalespersonData(input: { salespersonId: string; period: Period }): Promise<SalespersonData> {
  const user = await requireUser();
  const { start, end } = input.period || ({} as Period);
  if (!ISO_DAY.test(String(start)) || !ISO_DAY.test(String(end)) || start > end) {
    throw new Error('Invalid period');
  }

  const inputs = await LoadSalespersonInputs();
  const ownId = ResolveSalespersonId(inputs, user.id);
  const targetId = ResolveSalespersonId(inputs, input.salespersonId);
  if (!hasFullDebitAccess(user, 'salesperson-analysis') && targetId !== ownId) {
    const managed = await getManagedReps(String(user.id));
    const allowed = managed.ids.map((rid) => ResolveSalespersonId(inputs, rid));
    if (!allowed.includes(targetId)) throw new UnauthorizedError("You can only see your own analysis.");
  }
  return BuildSalespersonData({ salespersonId: input.salespersonId, period: { start, end }, showCosts: canSeeCosts(user), inputs });
}

/** Merge the data of several salespersons (their customers are different, so the lists just add up). */
function mergeParts(parts: SalespersonData[]): SalespersonData {
  if (parts.length === 1) return parts[0];
  const lastPay: Record<string, string> = {};
  parts.forEach((p) => (Object.entries(p.lastPaymentByCustomer || {}) as [string, string][]).forEach(([k, v]) => { if (!lastPay[k] || v > lastPay[k]) lastPay[k] = v; }));
  const tags: Record<string, string[]> = {};
  parts.forEach((p) => (Object.entries(p.tagsByCustomer || {}) as [string, string[]][]).forEach(([k, v]) => { tags[k] = Array.from(new Set([...(tags[k] || []), ...v])); }));
  return {
    ...parts[0],
    salesperson: { id: parts.map((p) => p.salesperson.id).join(','), name: parts.map((p) => p.salesperson.name).join(', ') },
    sales: parts.flatMap((p) => p.sales),
    customers: Object.assign({}, ...parts.map((p) => p.customers)),
    products: Object.assign({}, ...parts.map((p) => p.products)),
    ledger: parts.flatMap((p) => p.ledger.map((r) => ({ ...r, id: `${p.salesperson.id}:${r.id}` }))),
    lastPaymentByCustomer: lastPay,
    tagsByCustomer: tags,
    customerMeta: Object.assign({}, ...parts.map((p) => p.customerMeta || {})),
  };
}

/** Same as GetSalespersonData, for one or more salespersons together (the Filters popup lets you tick several). */
export async function GetSalespersonsData(input: { salespersonIds: string[]; period: Period }): Promise<SalespersonData> {
  const user = await requireUser();
  const { start, end } = input.period || ({} as Period);
  if (!ISO_DAY.test(String(start)) || !ISO_DAY.test(String(end)) || start > end) {
    throw new Error('Invalid period');
  }
  const ids = Array.from(new Set((input.salespersonIds || []).map((x) => String(x ?? '').trim()).filter(Boolean)));
  if (!ids.length) throw new Error('Pick a salesperson');

  const inputs = await LoadSalespersonInputs();
  if (!hasFullDebitAccess(user, 'salesperson-analysis')) {
    const ownId = ResolveSalespersonId(inputs, user.id);
    const managed = await getManagedReps(String(user.id));
    const allowed = new Set([ownId, ...managed.ids.map((rid) => ResolveSalespersonId(inputs, rid))]);
    if (ids.some((id) => !allowed.has(ResolveSalespersonId(inputs, id)))) throw new UnauthorizedError("You can only see your own analysis.");
  }
  const showCosts = canSeeCosts(user);
  const parts = await Promise.all(ids.map((id) => BuildSalespersonData({ salespersonId: id, period: { start, end }, showCosts, inputs })));
  return mergeParts(parts);
}
