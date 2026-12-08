// Mail Center — shared (client + server safe) types and helpers.
// Emails go out from the connected Zoho mailbox (finance), attachments are made on the server
// from the modules (customer / supplier statement), every email is kept in web_MAIL_LOG.

export const MAIL_SYSTEM_ID = 'mail-center';

export type MailTabId = 'compose' | 'statements' | 'rebates' | 'supplier-requests' | 'bulk' | 'templates' | 'sent' | 'settings';
/** tabs given in Admin Control; 'settings' (the mailbox) is admin only; 'bulk' is not shown any more */
export const MAIL_PERMISSION_TABS: MailTabId[] = ['compose', 'statements', 'rebates', 'supplier-requests', 'templates', 'sent'];

export interface MailPermissions {
  tabs: MailTabId[];
  admin: boolean; // sees everyone's sent emails, connects the mailbox
}

/** Server actions return errors as values: production builds hide the message of a thrown error. */
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };
export function unwrap<T>(r: ActionResult<T>): T {
  if (!r || !r.ok) throw new Error((r as any)?.error || 'Something went wrong');
  return r.data;
}

export interface MailStatus {
  connected: boolean;
  from: string | null;
  clientReady: boolean; // ZOHO client id / secret are set on the server
  scopes: string;
  problem: string | null; // why sending is blocked
}

export type AttachmentFormat = 'pdf' | 'excel' | 'both';
export type StatementScope = 'all' | 'open';
export type AttachmentKind = 'customer-statement' | 'group-statement' | 'supplier-statement';

export const ATTACHMENT_KINDS: { id: AttachmentKind; label: string }[] = [
  { id: 'customer-statement', label: 'Customer Statement' },
  { id: 'group-statement', label: 'Group Statement (Tag)' },
  { id: 'supplier-statement', label: 'Supplier Statement' },
];
export const FORMATS: { id: AttachmentFormat; label: string }[] = [
  { id: 'pdf', label: 'PDF' },
  { id: 'excel', label: 'Excel' },
  { id: 'both', label: 'PDF + Excel' },
];
export const SCOPES: { id: StatementScope; label: string }[] = [
  { id: 'all', label: 'All Transactions' },
  { id: 'open', label: 'Open Only' },
];

/** one attachment of an email: what to make, the file is made on the server when sending */
export type AttachmentSpec =
  | { kind: 'customer-statement'; customerName: string; customerId?: string | null; format: AttachmentFormat; scope: StatementScope; dateTo: string | null }
  /** every customer of a tag in one statement (Customer column, by date then number; landscape when 2+ customers) */
  | { kind: 'group-statement'; tag: string; format: AttachmentFormat; scope: StatementScope; dateTo: string | null }
  | { kind: 'supplier-statement'; supplierId: string; supplierName: string; format: AttachmentFormat; scope: StatementScope; dateTo: string | null };

/** "till" date of a template: today, the end of this month or of last month */
export type DateMode = 'today' | 'month-end' | 'last-month-end' | 'none';
export const DATE_MODES: { id: DateMode; label: string }[] = [
  { id: 'today', label: 'Up to today' },
  { id: 'month-end', label: 'Up to the end of this month' },
  { id: 'last-month-end', label: 'Up to the end of last month' },
  { id: 'none', label: 'No date limit' },
];

export interface TemplateAttachment {
  kind: AttachmentKind;
  format: AttachmentFormat;
  scope: StatementScope;
  dateMode: DateMode;
}

export interface MailTemplate {
  ID: string;
  NAME: string;
  SUBJECT: string;
  BODY: string;
  ATTACHMENT: TemplateAttachment | null;
  CREATED_BY: string;
  CREATED_BY_NAME?: string;
  CREATED_AT: string;
  UPDATED_AT?: string | null;
}

export interface MailDraft {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string; // plain text, new lines kept
  attachments: AttachmentSpec[];
  templateId?: string | null;
}

export interface MailLogRow {
  ID: string;
  BATCH_ID: string | null;
  FROM_EMAIL: string;
  TO_EMAILS: string[];
  CC_EMAILS: string[];
  BCC_EMAILS: string[];
  SUBJECT: string;
  BODY: string;
  ATTACHMENTS: { name: string; spec: AttachmentSpec }[];
  PARTY: string | null; // customer / supplier name
  STATUS: 'sent' | 'failed';
  ERROR: string | null;
  SENT_BY: string;
  SENT_BY_NAME?: string;
  SENT_AT: string;
}

export interface MailCustomer {
  name: string;
  id: string;
  tag: string;
  emails: string[];
  balance: number;
  lulu: boolean; // emails come from the Lulu list (TO + CC)
  cc: string[]; // Lulu CC
}

/** Tax Rebate Requests: customers with discounts whose past months are still Pending (Customers Discounts) */
export interface RebateSection {
  customerId: string;
  customerName: string;
  periods: { month: number; year: number }[];
}
export interface RebateItem {
  key: string;
  name: string;
  sub: string;
  emails: string[];
  cc: string[];
  lulu: boolean;
  tag: string | null; // a group: one email to the tag with every customer's months
  sections: RebateSection[];
}

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** the "request the outstanding Tax Rebate invoices" email (same wording as the EML draft of Customers Discounts) */
export function buildRebateEmail(item: Pick<RebateItem, 'name' | 'tag' | 'sections'>): { subject: string; text: string; html: string } {
  const subject = 'Request for Outstanding Tax Rebate Invoices - Al Marai Al Arabia Trading Sole Proprietorship L.L.C';
  const who = item.tag ? `customers under tag ${item.tag}` : item.name;
  const intro = item.tag
    ? `We are writing to kindly request the outstanding Tax Rebate Invoices (Discounts) for customers under tag ${item.tag} for the following pending periods:`
    : `We are writing to kindly request the outstanding Tax Rebate Invoices (Discounts) for the following pending periods for ${item.name}:`;
  const label = (p: { month: number; year: number }) => `${MONTH_NAMES[p.month - 1]} ${p.year}`;
  const text = [
    'Dear Team,',
    '',
    'We hope this email finds you well.',
    '',
    intro,
    '',
    ...item.sections.flatMap((s) => [s.customerName, ...s.periods.map((p) => `  - ${label(p)}`), '']),
    'Please share the pending Tax Rebate Invoices at your earliest convenience so we can reconcile and update our accounts.',
    '',
    'Best regards,',
    'Accounts Department',
    'Al Marai Al Arabia Trading Sole Proprietorship L.L.C',
  ].join('\n');
  void who;
  const introHtml = item.tag
    ? `We are writing to kindly request the outstanding <strong>Tax Rebate Invoices</strong> (Discounts) for customers under tag <strong>${escHtml(item.tag)}</strong> for the following pending periods:`
    : `We are writing to kindly request the outstanding <strong>Tax Rebate Invoices</strong> (Discounts) for the following pending periods for <strong>${escHtml(item.name)}</strong>:`;
  const sections = item.sections
    .map(
      (s) =>
        `<p style="margin: 16px 0 6px;"><strong>${escHtml(s.customerName)}</strong></p><ul style="font-size: 15px; color: #dc2626; font-weight: bold; margin: 0 0 0 10px; padding-left: 20px; list-style-type: square;">${s.periods
          .map((p) => `<li style="margin-bottom: 4px;">${label(p)}</li>`)
          .join('')}</ul>`,
    )
    .join('');
  const html = `<div dir="auto" style="font-family: Arial, sans-serif; font-size: 14px; color: #333; line-height: 1.6;"><p>Dear Team,</p><p>We hope this email finds you well.</p><p>${introHtml}</p>${sections}<p>Please share the pending Tax Rebate Invoices at your earliest convenience so we can reconcile and update our accounts.</p><p>Best regards,<br><br>Accounts Department<br>Al Marai Al Arabia Trading Sole Proprietorship L.L.C</p></div>`;
  return { subject, text, html };
}

/** Supplier Statement requests: every supplier (bhs_SUPPLIERS) with the emails saved on it; the email asks him for our account statement */
export interface SupplierRequestItem {
  key: string; // the supplier id
  id: string;
  name: string;
  emails: string[];
}

/** the "please send us your statement of account" email to a supplier */
export function buildSupplierRequestEmail(name: string, asOf: string): { subject: string; text: string; html: string } {
  const subject = 'Request for Statement of Account - Al Marai Al Arabia Trading Sole Proprietorship L.L.C';
  const date = formatDate(asOf);
  const text = [
    'Dear Team,',
    '',
    'We hope this email finds you well.',
    '',
    `Kindly provide us with your statement of account for our account with you as of ${date}, so we can reconcile it with our records.`,
    '',
    'Thank you for your cooperation.',
    '',
    'Best regards,',
    'Accounts Department',
    'Al Marai Al Arabia Trading Sole Proprietorship L.L.C',
  ].join('\n');
  void name;
  const html = `<div dir="auto" style="font-family: Arial, sans-serif; font-size: 14px; color: #333; line-height: 1.6;"><p>Dear Team,</p><p>We hope this email finds you well.</p><p>Kindly provide us with your <strong>statement of account</strong> for our account with you as of <strong>${date}</strong>, so we can reconcile it with our records.</p><p>Thank you for your cooperation.</p><p>Best regards,<br><br>Accounts Department<br>Al Marai Al Arabia Trading Sole Proprietorship L.L.C</p></div>`;
  return { subject, text, html };
}

export interface MailSupplier {
  id: string;
  name: string;
}

// ── helpers ─────────────────────────────────────────────────────────────
export const VARIABLES = ['{Name}', '{Balance}', '{AsOfDate}', '{Today}'];

export const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
export const splitEmails = (v: string) =>
  Array.from(new Set(String(v || '').split(/[,;\s]+/).map((e) => e.trim()).filter(Boolean)));

export const formatAmount = (n: number | null | undefined) =>
  (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function uaeToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** 2026-10-27 → 27/10/2026 */
export function formatDate(iso: string | null | undefined): string {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : String(iso || '');
}

/** the "till" date of a template */
export function resolveDateMode(mode: DateMode, today = uaeToday()): string | null {
  if (mode === 'none') return null;
  if (mode === 'today') return today;
  const [y, m] = today.split('-').map(Number);
  const end = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10); // mm 1-12
  return mode === 'month-end' ? end(y, m) : end(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1);
}

/** fills {Name}, {Balance}, {AsOfDate}, {Today} */
export function renderVariables(text: string, vars: Record<string, string>): string {
  return String(text || '').replace(/\{(Name|Balance|AsOfDate|Today)\}/g, (all, k) => (vars[k] !== undefined ? vars[k] : all));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** the typed body (plain text) as the email HTML; **bold** is kept */
export function bodyToHtml(text: string): string {
  const html = esc(String(text || ''))
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\r?\n/g, '<br>');
  return `<div dir="auto" style="font-family: Arial, sans-serif; font-size: 14px; color: #333; line-height: 1.6;">${html}</div>`;
}

export function describeAttachment(a: AttachmentSpec): string {
  const what = a.kind === 'customer-statement' ? a.customerName : a.kind === 'group-statement' ? `Tag ${a.tag}` : a.supplierName;
  const fmt = FORMATS.find((f) => f.id === a.format)?.label || a.format;
  const sc = SCOPES.find((s) => s.id === a.scope)?.label || a.scope;
  return `${what} · ${fmt} · ${sc}${a.dateTo ? ` · up to ${formatDate(a.dateTo)}` : ''}`;
}

export const kindLabel = (k: AttachmentKind) => ATTACHMENT_KINDS.find((x) => x.id === k)?.label || k;

/** customers grouped by tag (for the tag pickers) */
export function tagsOf(customers: MailCustomer[]): { tag: string; customers: MailCustomer[]; emails: string[]; balance: number }[] {
  const map = new Map<string, MailCustomer[]>();
  customers.forEach((c) => c.tag && map.set(c.tag, [...(map.get(c.tag) || []), c]));
  return Array.from(map.entries())
    .map(([tag, list]) => ({
      tag,
      customers: list,
      emails: Array.from(new Set(list.flatMap((c) => c.emails.map((e) => e.toLowerCase())))),
      balance: Math.round(list.reduce((s, c) => s + c.balance, 0) * 100) / 100,
    }))
    .sort((a, b) => a.tag.localeCompare(b.tag, 'en', { sensitivity: 'base' }));
}

export const DEFAULT_BODY = `Dear Team,

We hope this message finds you well.

Please find attached your statement of account.

**Your balance as of {AsOfDate} is: {Balance} AED**

Kindly provide us with your statement of account for reconciliation.

Best regards,
Finance Department
Al Marai Al Arabia Trading Sole Proprietorship L.L.C`;
