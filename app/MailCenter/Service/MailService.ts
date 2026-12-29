'use server';

// Mail Center — server actions.
// Tables (RLS on, only reachable through these actions):
//   web_MAIL_SETTINGS   the Zoho connection of the finance mailbox (Server/MailZoho.ts)
//   web_MAIL_TEMPLATES  ready emails (subject, body, attachment settings) shared by everyone with the tab
//   web_MAIL_LOG        every email sent (or failed): each user sees his own, the admin sees all
// Permissions: Admin Control → 'mail-center' (compose / bulk / templates / sent); settings = admin only.

import { getSupabaseAdmin } from '@/app/api/Supabase/SupabaseAdmin';
import { getSessionUser, isAdminUser, UnauthorizedError, type SessionUserRecord } from '@/app/Admin/Utils/Session';
import { resolveCustomerEmailTargets, splitEmails as splitStoredEmails, getAllCustomerEmailsStrict, getLuluEmailsStrict } from '@/app/api/Supabase/Supabase';
import { buildAttachment, customerHasStatement, ledgerFor, type MailFile } from '../Server/Attachments';
import { connectMailbox, disconnectMailbox, getMailConnection, mailClientReady, mailProblem, mailScopes, sendFromMailbox } from '../Server/MailZoho';
import {
  EMAIL_RE,
  MAIL_PERMISSION_TABS,
  MAIL_SYSTEM_ID,
  bodyToHtml,
  buildRebateEmail,
  renderVariables,
  resolveDateMode,
  formatDate,
  uaeToday,
  type AttachmentFormat,
  type AttachmentSpec,
  type StatementScope,
  type MailCustomer,
  type MailDraft,
  type MailLogRow,
  type MailPermissions,
  type MailStatus,
  type ActionResult,
  type MailSupplier,
  type MailTabId,
  type MailTemplate,
  type RebateItem,
  type RebateSection,
  type SupplierRequestItem,
  type TemplateAttachment,
} from '../Utils/MailTypes';

const TEMPLATES = 'web_MAIL_TEMPLATES';
const LOG = 'web_MAIL_LOG';
const MAX_RECIPIENTS = 50;
const MAX_ATTACHMENTS = 10;

// ─────────────────────────────────────────────────────────────
//  Permissions
// ─────────────────────────────────────────────────────────────
async function requireUser(): Promise<SessionUserRecord> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  return user;
}

function rolePerms(user: SessionUserRecord): Record<string, unknown> | null {
  const raw = String(user.role || '').trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function permissionsOf(user: SessionUserRecord): MailPermissions {
  if (isAdminUser(user, MAIL_SYSTEM_ID)) return { tabs: [...MAIL_PERMISSION_TABS, 'settings'], admin: true };
  const perms = rolePerms(user);
  if (!perms) return { tabs: [...MAIL_PERMISSION_TABS], admin: false };
  if (Array.isArray(perms.systems) && !perms.systems.includes(MAIL_SYSTEM_ID)) return { tabs: [], admin: false };
  const list = perms[MAIL_SYSTEM_ID];
  return { tabs: Array.isArray(list) ? MAIL_PERMISSION_TABS.filter((t) => list.includes(t)) : [...MAIL_PERMISSION_TABS], admin: false };
}

/** the user can open that module (attachments come from it); Customers Analysis is granted as 'debit' */
function moduleAllowed(user: SessionUserRecord, systemId: 'customers-analysis' | 'suppliers-analysis' | 'customers-discounts'): boolean {
  const ids = systemId === 'customers-analysis' ? ['debit', 'customers-analysis'] : [systemId];
  if (ids.some((id) => isAdminUser(user, id))) return true;
  const perms = rolePerms(user);
  return !perms || !Array.isArray(perms.systems) || ids.some((id) => (perms.systems as unknown[]).includes(id));
}

async function requireTab(...tabs: MailTabId[]) {
  const user = await requireUser();
  const perms = permissionsOf(user);
  if (!tabs.some((t) => perms.tabs.includes(t))) throw new UnauthorizedError("You don't have permission for this action.");
  return { user, perms };
}

function checkAttachmentAccess(user: SessionUserRecord, spec: AttachmentSpec) {
  if ((spec.kind === 'customer-statement' || spec.kind === 'group-statement') && !moduleAllowed(user, 'customers-analysis'))
    throw new UnauthorizedError("You don't have access to Customers Analysis.");
  if (spec.kind === 'supplier-statement' && !moduleAllowed(user, 'suppliers-analysis'))
    throw new UnauthorizedError("You don't have access to Suppliers Analysis.");
}

export async function getMailPermissions(): Promise<MailPermissions> {
  return permissionsOf(await requireUser());
}

// ─────────────────────────────────────────────────────────────
//  Mailbox (Settings — admin)
// ─────────────────────────────────────────────────────────────
export async function getMailStatus(): Promise<MailStatus> {
  await requireUser();
  const conn = await getMailConnection();
  return { connected: !!conn, from: conn?.fromEmail || null, clientReady: mailClientReady(), scopes: mailScopes(), problem: await mailProblem() };
}

async function connectMailImpl(code: string): Promise<MailStatus> {
  const { user, perms } = await requireTab('settings');
  if (!perms.admin) throw new UnauthorizedError('Only the admin can connect the mailbox.');
  if (!String(code || '').trim()) throw new Error('Paste the code from Zoho first');
  await connectMailbox(String(code), user.name);
  return getMailStatus();
}

async function disconnectMailImpl(): Promise<MailStatus> {
  const { perms } = await requireTab('settings');
  if (!perms.admin) throw new UnauthorizedError('Only the admin can disconnect the mailbox.');
  await disconnectMailbox();
  return getMailStatus();
}

async function asResult<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || 'Something went wrong') };
  }
}

export async function connectMail(code: string): Promise<ActionResult<MailStatus>> {
  return asResult(() => connectMailImpl(code));
}

export async function disconnectMail(): Promise<ActionResult<MailStatus>> {
  return asResult(() => disconnectMailImpl());
}

export async function sendMailDraft(draft: MailDraft): Promise<ActionResult<MailLogRow>> {
  return asResult(() => sendMailDraftImpl(draft));
}

// ─────────────────────────────────────────────────────────────
//  Lists for the pickers
// ─────────────────────────────────────────────────────────────
/** Customers the user may see, with their saved emails and balance. */
export async function listMailCustomers(): Promise<MailCustomer[]> {
  const { user } = await requireTab('compose', 'statements', 'bulk');
  if (!moduleAllowed(user, 'customers-analysis')) return [];
  const rows = await ledgerFor(user);
  const map = new Map<string, MailCustomer>();
  for (const r of rows) {
    const name = String(r.customerName || '').trim();
    if (!name) continue;
    const c = map.get(name) || { name, id: String(r.customerId || '').trim(), tag: String(r.customerTag || '').trim(), emails: [], balance: 0, lulu: false, cc: [] };
    if (!c.id && r.customerId) c.id = String(r.customerId).trim();
    c.balance += (Number(r.debit) || 0) - (Number(r.credit) || 0);
    map.set(name, c);
  }
  let emails: { customerId: string; email: string }[] = [];
  try {
    emails = await getAllCustomerEmailsStrict();
  } catch {
    emails = [];
  }
  const byId = new Map(emails.map((e) => [String(e.customerId).trim().toLowerCase(), e.email]));
  const lulu = await luluMap();
  return Array.from(map.values())
    .map((c) => {
      const l = lulu.get(c.id.toLowerCase()) || lulu.get(c.name.toLowerCase());
      return {
        ...c,
        balance: Math.round(c.balance * 100) / 100,
        lulu: !!l,
        emails: l ? l.to : splitStoredEmails(byId.get(c.id.toLowerCase()) || byId.get(c.name.toLowerCase()) || ''),
        cc: l ? l.cc.filter((e) => !l.to.includes(e)) : [],
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export async function listMailSuppliers(): Promise<MailSupplier[]> {
  const { user } = await requireTab('compose', 'bulk');
  if (!moduleAllowed(user, 'suppliers-analysis')) return [];
  const out: MailSupplier[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await getSupabaseAdmin().from('bhs_SUPPLIERS').select('"SUPPLIER ID", "SUPPLIER NAME"').order('SUPPLIER ID').range(from, from + 999);
    if (error) throw new Error(error.message);
    (data || []).forEach((r: any) => {
      const id = String(r['SUPPLIER ID'] ?? '').trim();
      const name = String(r['SUPPLIER NAME'] ?? '').trim();
      if (id && name) out.push({ id, name });
    });
    if (!data || data.length < 1000) break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

// ─────────────────────────────────────────────────────────────
//  Attachments: download to check before sending
// ─────────────────────────────────────────────────────────────
export async function previewAttachment(spec: AttachmentSpec): Promise<{ filename: string; base64: string; contentType: string }[]> {
  const { user } = await requireTab('compose', 'bulk');
  checkAttachmentAccess(user, spec);
  const built = await buildAttachment(spec, user);
  return built.files.map((f) => ({ filename: f.filename, base64: f.content.toString('base64'), contentType: f.contentType }));
}

// ─────────────────────────────────────────────────────────────
//  Sending
// ─────────────────────────────────────────────────────────────
const cleanList = (list: unknown) =>
  Array.from(new Set((Array.isArray(list) ? list : []).map((e) => String(e || '').trim().toLowerCase()).filter(Boolean)));

function checkEmails(label: string, list: string[]) {
  const bad = list.filter((e) => !EMAIL_RE.test(e));
  if (bad.length) throw new Error(`${label}: "${bad[0]}" is not a valid email`);
}

async function userNames(ids: string[]): Promise<Map<string, string>> {
  const uniq = Array.from(new Set(ids.filter(Boolean)));
  if (!uniq.length) return new Map();
  const { data } = await getSupabaseAdmin().from('bhs_USERS').select('ID, NAME').in('ID', uniq);
  return new Map((data || []).map((u: any) => [String(u.ID), String(u.NAME || '')]));
}

const toLog = (r: any, names: Map<string, string>): MailLogRow => ({
  ID: String(r.ID),
  BATCH_ID: r.BATCH_ID ? String(r.BATCH_ID) : null,
  FROM_EMAIL: String(r.FROM_EMAIL || ''),
  TO_EMAILS: Array.isArray(r.TO_EMAILS) ? r.TO_EMAILS : [],
  CC_EMAILS: Array.isArray(r.CC_EMAILS) ? r.CC_EMAILS : [],
  BCC_EMAILS: Array.isArray(r.BCC_EMAILS) ? r.BCC_EMAILS : [],
  SUBJECT: String(r.SUBJECT || ''),
  BODY: String(r.BODY || ''),
  ATTACHMENTS: Array.isArray(r.ATTACHMENTS) ? r.ATTACHMENTS : [],
  PARTY: r.PARTY ? String(r.PARTY) : null,
  STATUS: r.STATUS === 'sent' ? 'sent' : 'failed',
  ERROR: r.ERROR ? String(r.ERROR) : null,
  SENT_BY: String(r.SENT_BY || ''),
  SENT_BY_NAME: names.get(String(r.SENT_BY)) || '',
  SENT_AT: String(r.SENT_AT || ''),
});

async function writeLog(row: Record<string, unknown>, user: SessionUserRecord): Promise<MailLogRow> {
  const { data, error } = await getSupabaseAdmin().from(LOG).insert(row).select('*').single();
  if (error) throw new Error(`The email was handled but the log could not be saved: ${error.message}`);
  return toLog(data, new Map([[String(user.id), user.name]]));
}

/** builds every attachment, fills the variables, sends one email and logs it */
async function sendOne(
  user: SessionUserRecord,
  input: { to: string[]; cc: string[]; bcc: string[]; subject: string; body: string; attachments: AttachmentSpec[]; batchId?: string | null; html?: string; party?: string },
): Promise<MailLogRow> {
  const conn = await getMailConnection();
  const from = conn?.fromEmail || '';
  let subject = input.subject;
  let body = input.body;
  let party: string | null = input.party || null;
  const names: { name: string; spec: AttachmentSpec }[] = [];

  try {
    if (!conn) throw new Error('The mailbox is not connected yet — Mail Center → Settings');
    const files: MailFile[] = [];
    let vars: Record<string, string> = { Today: formatDate(uaeToday()), AsOfDate: formatDate(uaeToday()) };
    for (const spec of input.attachments) {
      checkAttachmentAccess(user, spec);
      const built = await buildAttachment(spec, user);
      if (!party) {
        party = built.party;
        vars = { ...vars, ...built.vars }; // the first attachment fills {Name} / {Balance} / {AsOfDate}
      }
      built.files.forEach((f) => {
        files.push(f);
        names.push({ name: f.filename, spec });
      });
    }
    subject = renderVariables(subject, vars);
    body = renderVariables(body, vars);
    await sendFromMailbox({ to: input.to, cc: input.cc, bcc: input.bcc, subject, html: input.html ?? bodyToHtml(body), attachments: files });
    return writeLog(
      { BATCH_ID: input.batchId || null, FROM_EMAIL: from, TO_EMAILS: input.to, CC_EMAILS: input.cc, BCC_EMAILS: input.bcc, SUBJECT: subject, BODY: body, ATTACHMENTS: names, PARTY: party, STATUS: 'sent', ERROR: null, SENT_BY: String(user.id) },
      user,
    );
  } catch (e: any) {
    const message = String(e?.message || 'Could not send').slice(0, 1000);
    try {
      await writeLog(
        { BATCH_ID: input.batchId || null, FROM_EMAIL: from, TO_EMAILS: input.to, CC_EMAILS: input.cc, BCC_EMAILS: input.bcc, SUBJECT: subject, BODY: body, ATTACHMENTS: names, PARTY: party, STATUS: 'failed', ERROR: message, SENT_BY: String(user.id) },
        user,
      );
    } catch {
      // the log table may not exist yet
    }
    throw new Error(message);
  }
}

/** Compose: one email. */
async function sendMailDraftImpl(draft: MailDraft): Promise<MailLogRow> {
  const { user } = await requireTab('compose');
  const to = cleanList(draft?.to);
  const cc = cleanList(draft?.cc).filter((e) => !to.includes(e));
  const bcc = cleanList(draft?.bcc).filter((e) => !to.includes(e) && !cc.includes(e));
  if (!to.length) throw new Error('Add at least one email in To');
  if (to.length + cc.length + bcc.length > MAX_RECIPIENTS) throw new Error(`Up to ${MAX_RECIPIENTS} emails in one message`);
  checkEmails('To', to);
  checkEmails('CC', cc);
  checkEmails('BCC', bcc);
  const subject = String(draft?.subject || '').trim().slice(0, 250);
  if (!subject) throw new Error('Write the subject');
  const attachments = (Array.isArray(draft?.attachments) ? draft.attachments : []).slice(0, MAX_ATTACHMENTS);
  return sendOne(user, { to, cc, bcc, subject, body: String(draft?.body || '').slice(0, 20000), attachments });
}

/** Customer Statement tab: one customer, to his saved emails, with his statement. */
export async function sendCustomerStatement(input: {
  customerName: string;
  customerId?: string | null;
  /** a tag: one email to all its customers, with the group statement */
  tag?: string | null;
  format: AttachmentFormat;
  scope: StatementScope;
  dateTo: string | null;
  /** a saved template: its subject and text are used instead of the default email */
  templateId?: string | null;
  /** group (tag) email: also one statement per customer of the group, after the group statement */
  perCustomer?: boolean;
}): Promise<ActionResult<MailLogRow>> {
  return asResult(async () => {
    const { user } = await requireTab('statements');
    const format: AttachmentFormat = ['pdf', 'excel', 'both'].includes(input?.format) ? input.format : 'pdf';
    const scope: StatementScope = input?.scope === 'all' ? 'all' : 'open';
    const dateTo = /^\d{4}-\d{2}-\d{2}$/.test(String(input?.dateTo || '')) ? String(input.dateTo) : null;
    const templateId = String(input?.templateId || '').trim();
    if (!templateId) throw new Error('Choose a template first');
    const { data, error } = await getSupabaseAdmin().from(TEMPLATES).select('SUBJECT, BODY').eq('ID', templateId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('The template was not found — it may have been deleted');
    const subject = String(data.SUBJECT || 'Statement of Account – {Name}');
    const body = String(data.BODY ?? '');
    return bulkOne(user, {
      batchId: null,
      customerName: String(input?.customerName || ''),
      customerId: input?.customerId || null,
      tag: String(input?.tag || '').trim() || null,
      subject,
      body,
      attachment: { kind: String(input?.tag || '').trim() ? 'group-statement' : 'customer-statement', format, scope, dateMode: 'none' },
      dateTo,
      perCustomer: input?.perCustomer !== false,
    });
  });
}

/** Lulu customers (debit_EMILS_LULU): TO and CC per customer, keyed by lower-case customer id */
async function luluMap(): Promise<Map<string, { to: string[]; cc: string[] }>> {
  const out = new Map<string, { to: string[]; cc: string[] }>();
  let rows: { customerId: unknown; to: unknown; cc: unknown }[] = [];
  try {
    rows = await getLuluEmailsStrict();
  } catch {
    return out;
  }
  for (const r of rows) {
    const key = String(r.customerId ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key) continue;
    const e = out.get(key) || { to: [], cc: [] };
    e.to = cleanList([...e.to, ...splitStoredEmails(r.to)]);
    e.cc = cleanList([...e.cc, ...splitStoredEmails(r.cc)]);
    if (e.to.length || e.cc.length) out.set(key, e);
  }
  return out;
}

async function bulkOne(
  user: SessionUserRecord,
  input: { batchId: string | null; customerName: string; customerId?: string | null; tag?: string | null; subject: string; body: string; attachment: TemplateAttachment | null; dateTo: string | null; cc?: string[]; perCustomer?: boolean },
): Promise<MailLogRow> {
  const tag = String(input?.tag || '').trim();
  const name = tag || String(input?.customerName || '').trim();
  if (!name) throw new Error('Customer is missing');
  let to: string[] = [];
  let luluCc: string[] = [];
  const members: { name: string; id: string }[] = [];
  if (tag) {
    // every customer of the tag (only the ones this user may see)
    const tagRows = (await ledgerFor(user)).filter((r) => String(r.customerTag || '').trim() === tag);
    const seen = new Set<string>();
    for (const r of tagRows) {
      const n = String(r.customerName || '').trim();
      if (n && !seen.has(n)) {
        seen.add(n);
        members.push({ name: n, id: String(r.customerId || '').trim() });
      }
    }
    const ids: string[] = Array.from(new Set<string>(tagRows.map((r) => String(r.customerId || '').trim()).filter(Boolean)));
    for (const id of ids) to.push(...cleanList((await resolveCustomerEmailTargets(id)).emails));
    to = cleanList(to);
  } else {
    // Lulu customers: their TO / CC from debit_EMILS_LULU
    const lulu = await luluMap();
    const l = lulu.get(String(input.customerId || '').trim().toLowerCase()) || lulu.get(name.toLowerCase().replace(/\s+/g, ' '));
    if (l) {
      to = cleanList(l.to);
      luluCc = cleanList(l.cc);
    }
    if (!to.length && input.customerId) to = cleanList((await resolveCustomerEmailTargets(String(input.customerId))).emails);
    if (!to.length) to = cleanList((await resolveCustomerEmailTargets(name)).emails);
  }
  if (!to.length) {
    const message = `${name}: no email saved`;
    try {
      await writeLog({ BATCH_ID: input.batchId, FROM_EMAIL: '', TO_EMAILS: [], CC_EMAILS: [], BCC_EMAILS: [], SUBJECT: input.subject, BODY: '', ATTACHMENTS: [], PARTY: name, STATUS: 'failed', ERROR: message, SENT_BY: String(user.id) }, user);
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  checkEmails(name, to);
  const cc = cleanList([...luluCc, ...cleanList(input.cc)]).filter((e) => !to.includes(e));
  checkEmails('CC', cc);
  // a customer of the group with nothing open must not stop the whole group email: it just gets no file of its own
  let fileMembers = members;
  if (tag && input.attachment && input.perCustomer) {
    fileMembers = [];
    for (const m of members) if (await customerHasStatement(user, m.name, input.attachment.scope, input.dateTo)) fileMembers.push(m);
  }
  const attachments: AttachmentSpec[] = !input.attachment
    ? []
    : tag
      ? [
          { kind: 'group-statement', tag, format: input.attachment.format, scope: input.attachment.scope, dateTo: input.dateTo },
          ...(input.perCustomer ? fileMembers.map((m): AttachmentSpec => ({ kind: 'customer-statement', customerName: m.name, customerId: m.id || null, format: input.attachment!.format, scope: input.attachment!.scope, dateTo: input.dateTo })) : []),
        ]
      : [{ kind: 'customer-statement', customerName: name, customerId: input.customerId || null, format: input.attachment.format, scope: input.attachment.scope, dateTo: input.dateTo }];
  return sendOne(user, { to, cc, bcc: [], subject: String(input.subject || '').trim().slice(0, 250) || 'Statement of Account', body: String(input.body || ''), attachments, batchId: input.batchId });
}

// ─────────────────────────────────────────────────────────────
//  Tax Rebate Requests (Customers Discounts: pending past months)
// ─────────────────────────────────────────────────────────────
async function fetchAllRows(table: string, columns: string, order: string, filter?: (q: any) => any): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    let q = getSupabaseAdmin().from(table).select(columns);
    if (filter) q = filter(q);
    const { data, error } = await q.order(order, { ascending: true }).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const normKey = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

// kept for one minute: a bulk send asks for the same list once per customer
let rebateCache: { at: number; items: RebateItem[] } | null = null;

/** customers with a discount and Pending months before the current month, split like the Customer Statement tab */
async function rebateItems(): Promise<RebateItem[]> {
  if (rebateCache && Date.now() - rebateCache.at < 60_000) return rebateCache.items;
  const [cy, cm] = uaeToday().split('-').map(Number);
  const isPast = (m: number, y: number) => y < cy || (y === cy && m < cm);

  const [discounts, pendingRows, custRows] = await Promise.all([
    fetchAllRows('web_CUSTOMERS_DISCOUNTS', 'CUSTOMER_ID', 'ID'),
    fetchAllRows('web_CUSTOMERS_DISCOUNTS_SETTLEMENTS', 'CUSTOMER_ID, MONTH, YEAR', 'ID', (q) => q.eq('STATUS', 'Pending')),
    fetchAllRows('bhs_CUSTOMERS', '"CUSTOMER ID", "CUSTOMER MAIN NAME", "CUSTOMER TAG"', 'CUSTOMER ID'),
  ]);
  const withDiscount = new Set(discounts.map((d: any) => String(d.CUSTOMER_ID || '').trim()).filter(Boolean));
  const info = new Map<string, { name: string; tag: string }>();
  custRows.forEach((r: any) => {
    const id = String(r['CUSTOMER ID'] ?? '').trim();
    if (id) info.set(id, { name: String(r['CUSTOMER MAIN NAME'] ?? '').trim(), tag: String(r['CUSTOMER TAG'] ?? '').trim() });
  });

  const periods = new Map<string, { month: number; year: number }[]>();
  pendingRows.forEach((r: any) => {
    const id = String(r.CUSTOMER_ID || '').trim();
    const month = Number(r.MONTH);
    const year = Number(r.YEAR);
    if (!id || !withDiscount.has(id) || !month || !year || !isPast(month, year)) return;
    const list = periods.get(id) || [];
    if (!list.some((p) => p.month === month && p.year === year)) list.push({ month, year });
    periods.set(id, list);
  });

  let emails: { customerId: string; email: string }[] = [];
  try {
    emails = await getAllCustomerEmailsStrict();
  } catch {
    emails = [];
  }
  const emailById = new Map(emails.map((e) => [normKey(e.customerId), e.email]));
  const lulu = await luluMap();

  const sectionOf = (id: string): RebateSection => ({
    customerId: id,
    customerName: info.get(id)?.name || id,
    periods: (periods.get(id) || []).slice().sort((a, b) => a.year - b.year || a.month - b.month),
  });
  const emailsOf = (id: string) => splitStoredEmails(emailById.get(normKey(id)) || emailById.get(normKey(info.get(id)?.name)) || '');

  const items: RebateItem[] = [];
  const byTag = new Map<string, string[]>();
  for (const id of periods.keys()) {
    const tag = info.get(id)?.tag || '';
    const l = lulu.get(normKey(id)) || lulu.get(normKey(info.get(id)?.name));
    const isLulu = !!l || tag.toUpperCase().includes('LULU');
    if (tag && !isLulu) {
      byTag.set(tag, [...(byTag.get(tag) || []), id]);
      continue;
    }
    const to = l ? l.to : emailsOf(id);
    items.push({
      key: `c:${id}`,
      name: info.get(id)?.name || id,
      sub: id,
      emails: to,
      cc: l ? l.cc.filter((e) => !l.to.includes(e)) : [],
      lulu: isLulu,
      tag: null,
      sections: [sectionOf(id)],
    });
  }
  byTag.forEach((ids, tag) => {
    const sections = ids.map(sectionOf).sort((a, b) => a.customerName.localeCompare(b.customerName, 'en', { sensitivity: 'base' }));
    items.push({
      key: `t:${tag}`,
      name: tag,
      sub: `${ids.length} customer${ids.length === 1 ? '' : 's'}`,
      emails: cleanList(ids.flatMap(emailsOf)),
      cc: [],
      lulu: false,
      tag,
      sections,
    });
  });
  items.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  rebateCache = { at: Date.now(), items };
  return items;
}

export async function listRebateItems(): Promise<RebateItem[]> {
  const { user } = await requireTab('rebates');
  if (!moduleAllowed(user, 'customers-discounts')) return [];
  return rebateItems();
}

/** one customer (or one group): the email that asks for the invoices of the pending months */
export async function sendRebateRequest(input: { key: string }): Promise<ActionResult<MailLogRow>> {
  return asResult(async () => {
    const { user } = await requireTab('rebates');
    if (!moduleAllowed(user, 'customers-discounts')) throw new UnauthorizedError("You don't have access to Customers Discounts.");
    const item = (await rebateItems()).find((i) => i.key === String(input?.key || ''));
    if (!item) throw new Error('No pending months for this customer any more — refresh the list');
    if (!item.emails.length) throw new Error(`${item.name}: no email saved`);
    checkEmails(item.name, item.emails);
    checkEmails('CC', item.cc);
    const mail = buildRebateEmail(item);
    return sendOne(user, { to: item.emails, cc: item.cc, bcc: [], subject: mail.subject, body: mail.text, html: mail.html, party: item.name, attachments: [] });
  });
}

// ─────────────────────────────────────────────────────────────
//  Supplier Statement requests (bhs_SUPPLIERS."SUPPLIER EMAIL": one or more emails per supplier)
// ─────────────────────────────────────────────────────────────
async function supplierRequestItems(): Promise<SupplierRequestItem[]> {
  const rows = await fetchAllRows('bhs_SUPPLIERS', '*', 'SUPPLIER ID');
  return rows
    .map((r: any): SupplierRequestItem => {
      const id = String(r['SUPPLIER ID'] ?? '').trim();
      return { key: id, id, name: String(r['SUPPLIER NAME'] ?? '').trim(), emails: cleanList(splitStoredEmails(String(r['SUPPLIER EMAIL'] ?? ''))) };
    })
    .filter((s) => s.id && s.name)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export async function listSupplierRequestItems(): Promise<SupplierRequestItem[]> {
  const { user } = await requireTab('supplier-requests');
  if (!moduleAllowed(user, 'suppliers-analysis')) return [];
  return supplierRequestItems();
}

// the people copied (CC) on every supplier statement request: one shared list, kept in web_MAIL_SETTINGS
const SUPPLIER_CC_KEY = 'SUPPLIER_REQUEST_CC';

async function supplierCc(): Promise<string[]> {
  const { data, error } = await getSupabaseAdmin().from('web_MAIL_SETTINGS').select('VALUE').eq('KEY', SUPPLIER_CC_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  return cleanList(splitStoredEmails(String(data?.VALUE ?? '')));
}

export async function getSupplierCc(): Promise<ActionResult<string[]>> {
  return asResult(async () => {
    await requireTab('supplier-requests');
    return supplierCc();
  });
}

export async function saveSupplierCc(emails: string[]): Promise<ActionResult<string[]>> {
  return asResult(async () => {
    await requireTab('supplier-requests');
    const list = cleanList(emails);
    checkEmails('CC', list);
    if (list.length >= MAX_RECIPIENTS) throw new Error(`Up to ${MAX_RECIPIENTS - 1} CC emails`);
    const { error } = await getSupabaseAdmin().from('web_MAIL_SETTINGS').upsert({ KEY: SUPPLIER_CC_KEY, VALUE: list.join(', ') }, { onConflict: 'KEY' });
    if (error) throw new Error(error.message);
    return list;
  });
}

/** one supplier: the email that asks him for his statement of account */
export async function sendSupplierRequest(input: { id: string; templateId?: string | null }): Promise<ActionResult<MailLogRow>> {
  return asResult(async () => {
    const { user } = await requireTab('supplier-requests');
    if (!moduleAllowed(user, 'suppliers-analysis')) throw new UnauthorizedError("You don't have access to Suppliers Analysis.");
    const id = String(input?.id || '').trim();
    const item = (await supplierRequestItems()).find((s) => s.id === id);
    if (!item) throw new Error('This supplier was not found — refresh the list');
    if (!item.emails.length) throw new Error(`${item.name}: no email saved`);
    checkEmails(item.name, item.emails);
    const to = item.emails.map((e) => e.toLowerCase());
    const cc = (await supplierCc()).filter((e) => !to.includes(e.toLowerCase()));
    // the template chosen in the Templates tab: subject, body, and its supplier statement attachment if it has one
    const templateId = String(input?.templateId || '').trim();
    if (!templateId) throw new Error('Choose a template first');
    const { data, error } = await getSupabaseAdmin().from(TEMPLATES).select('SUBJECT, BODY, ATTACHMENT').eq('ID', templateId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('The template was not found — it may have been deleted');
    const att = data.ATTACHMENT && data.ATTACHMENT.kind === 'supplier-statement' ? (data.ATTACHMENT as TemplateAttachment) : null;
    if (att) {
      const spec: AttachmentSpec = { kind: 'supplier-statement', supplierId: item.id, supplierName: item.name, format: att.format, scope: att.scope, dateTo: resolveDateMode(att.dateMode) };
      // the attachment fills {Name} / {Balance} / {AsOfDate}
      return sendOne(user, { to: item.emails, cc, bcc: [], subject: String(data.SUBJECT || ''), body: String(data.BODY ?? ''), attachments: [spec] });
    }
    const vars = { Name: item.name };
    return sendOne(user, { to: item.emails, cc, bcc: [], subject: renderVariables(String(data.SUBJECT || ''), vars), body: renderVariables(String(data.BODY ?? ''), vars), party: item.name, attachments: [] });
  });
}

// ─────────────────────────────────────────────────────────────
//  Sent (log)
// ─────────────────────────────────────────────────────────────
export async function listMailLog(): Promise<MailLogRow[]> {
  const { user, perms } = await requireTab('sent');
  const rows: any[] = [];
  for (let from = 0; from < 5000; from += 1000) {
    let q = getSupabaseAdmin().from(LOG).select('*');
    if (!perms.admin) q = q.eq('SENT_BY', String(user.id));
    const { data, error } = await q.order('SENT_AT', { ascending: false }).range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const names = await userNames(rows.map((r) => String(r.SENT_BY)));
  return rows.map((r) => toLog(r, names));
}

// ─────────────────────────────────────────────────────────────
//  Templates
// ─────────────────────────────────────────────────────────────
const toTemplate = (r: any, names: Map<string, string>): MailTemplate => ({
  ID: String(r.ID),
  NAME: String(r.NAME || ''),
  SUBJECT: String(r.SUBJECT || ''),
  BODY: String(r.BODY || ''),
  ATTACHMENT: r.ATTACHMENT && r.ATTACHMENT.kind ? (r.ATTACHMENT as TemplateAttachment) : null,
  CREATED_BY: String(r.CREATED_BY || ''),
  CREATED_BY_NAME: names.get(String(r.CREATED_BY)) || '',
  CREATED_AT: String(r.CREATED_AT || ''),
  UPDATED_AT: r.UPDATED_AT || null,
});

export async function listMailTemplates(): Promise<MailTemplate[]> {
  await requireTab('compose', 'bulk', 'templates', 'statements', 'supplier-requests');
  const { data, error } = await getSupabaseAdmin().from(TEMPLATES).select('*').order('NAME', { ascending: true });
  if (error) throw new Error(error.message);
  const names = await userNames((data || []).map((r: any) => String(r.CREATED_BY)));
  return (data || []).map((r: any) => toTemplate(r, names));
}

function cleanTemplateAttachment(a: any): TemplateAttachment | null {
  if (!a || !['customer-statement', 'group-statement', 'supplier-statement'].includes(a.kind)) return null;
  return {
    kind: a.kind,
    format: ['pdf', 'excel', 'both'].includes(a.format) ? a.format : 'pdf',
    scope: a.scope === 'open' ? 'open' : 'all',
    dateMode: ['today', 'month-end', 'last-month-end', 'none'].includes(a.dateMode) ? a.dateMode : 'today',
  };
}

export async function saveMailTemplate(input: { ID?: string; NAME: string; SUBJECT: string; BODY: string; ATTACHMENT: TemplateAttachment | null }): Promise<MailTemplate> {
  const { user } = await requireTab('templates');
  const NAME = String(input?.NAME || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!NAME) throw new Error('Name is required');
  const SUBJECT = String(input?.SUBJECT || '').trim().slice(0, 250);
  if (!SUBJECT) throw new Error('Subject is required');
  const record = { NAME, SUBJECT, BODY: String(input?.BODY || '').slice(0, 20000), ATTACHMENT: cleanTemplateAttachment(input?.ATTACHMENT) };
  const db = getSupabaseAdmin();
  const q = input?.ID
    ? db.from(TEMPLATES).update({ ...record, UPDATED_AT: new Date().toISOString() }).eq('ID', input.ID)
    : db.from(TEMPLATES).insert({ ...record, CREATED_BY: String(user.id) });
  const { data, error } = await q.select('*').single();
  if (error) throw new Error(error.code === '23505' ? `A template named "${NAME}" already exists` : error.message);
  return toTemplate(data, await userNames([String(data.CREATED_BY)]));
}

export async function deleteMailTemplate(id: string): Promise<{ success: true }> {
  await requireTab('templates');
  const { error } = await getSupabaseAdmin().from(TEMPLATES).delete().eq('ID', id);
  if (error) throw new Error(error.message);
  return { success: true };
}
