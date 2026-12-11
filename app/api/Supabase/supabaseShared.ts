// ════════════════════════════════════════════════════════════════
//  Pure helpers and types shared by the server and the browser.
//  No database client here: browser screens import from this file so they
//  never load supabase.ts (which creates a direct Supabase client).
//  supabase.ts re-exports everything below, so server imports keep working.
// ════════════════════════════════════════════════════════════════

/** Parse DB flags stored as boolean, text ("true"/"TRUE"/"t"), or null. */
export function parseBoolFlag(value: unknown): boolean {
  if (value === true || value === 1) return true;
  if (value === false || value === 0 || value == null) return false;
  const normalized = String(value).trim().toLowerCase();
  return normalized === 'true' || normalized === 't' || normalized === 'yes' || normalized === '1';
}

/** Serialize a flag for bhs_USERS.FULL_DATA_ACCESS (text column). */
export function toTextBoolFlag(value: unknown): 'true' | 'false' {
  return parseBoolFlag(value) ? 'true' : 'false';
}

export type SessionUserLike = {
  name?: string;
  userAdmin?: string;
  salesDataAccess?: unknown;
  /** @deprecated legacy localStorage key */
  isSalesManager?: unknown;
};

/** Full data visibility — Sales, Customers Analysis, Payment Analysis (ROLE = Admin, or FULL_DATA_ACCESS flag). */
export function hasSalesDataAccess(user: SessionUserLike | null | undefined): boolean {
  if (!user) return false;
  if (String(user.userAdmin || '').trim().toLowerCase() === 'admin') return true;
  return parseBoolFlag(user.salesDataAccess ?? user.isSalesManager);
}

export type BhsUserAccessRow = {
  NAME?: string | null;
  ROLE?: string | null;
  FULL_DATA_ACCESS?: unknown;
  /** old column name (before the rename) */
  SALES_DATA_ACCESS?: unknown;
};

/** Server-side check against a bhs_USERS row. */
export function hasSalesDataAccessFromDb(user: BhsUserAccessRow | null | undefined): boolean {
  if (!user) return false;
  if (String(user.ROLE || '').trim().toLowerCase() === 'admin') return true;
  return parseBoolFlag(user.FULL_DATA_ACCESS ?? user.SALES_DATA_ACCESS);
}

export interface SalesInvoice {
  invoiceDate: string;
  invoiceNumber: string;
  customerId: string;
  customerMainName: string;
  customerName: string;
  area: string;
  market: string;
  merchandiser: string;
  salesRep: string;
  productId: string;
  barcode: string;
  product: string;
  productTag: string;
  customerTag: string;
  customerClass: string;
  productCost: number;
  productPrice: number;
  amount: number;
  qty: number;
}

/** Split "a@x.com, b@y.com; c@z.com" into clean unique addresses. */
export function splitEmails(value: unknown): string[] {
  return Array.from(
    new Set(
      String(value ?? '')
        .split(/[,;\n]+/)
        .map((e) => e.trim())
        .filter(Boolean),
    ),
  );
}

// --- CUSTOMER EMAIL LOOKUP ---

export function normalizeCustomerKey(value: unknown): string {
  return String(value || '').toLowerCase().trim().replace(/\s+/g, ' ');
}

export type CustomerIdNameRow = {
  id: string;
  name: string;
};

export function buildCustomerEmailMap(
  emails: { customerId?: string; email?: string }[],
  customers: CustomerIdNameRow[] = []
): Map<string, string> {
  const emailMap = new Map<string, string>();
  const idByName = new Map<string, string>();
  const nameById = new Map<string, string>();

  for (const customer of customers) {
    const id = normalizeCustomerKey(customer.id);
    const name = normalizeCustomerKey(customer.name);
    if (id && name) {
      idByName.set(name, id);
      nameById.set(id, name);
    }
  }

  for (const item of emails) {
    if (!item?.customerId || !item.email) continue;

    const key = normalizeCustomerKey(item.customerId);
    emailMap.set(key, item.email);

    const resolvedId = idByName.get(key);
    if (resolvedId) emailMap.set(resolvedId, item.email);

    const resolvedName = nameById.get(key);
    if (resolvedName) emailMap.set(resolvedName, item.email);
  }

  return emailMap;
}

export function getCustomerEmail(
  emailMap: Map<string, string>,
  customerId: string,
  customerName?: string
): string {
  return (
    emailMap.get(normalizeCustomerKey(customerId)) ||
    (customerName ? emailMap.get(normalizeCustomerKey(customerName)) : '') ||
    ''
  );
}

export function hasCustomerEmail(
  emailMap: Map<string, string>,
  customerId: string,
  customerName?: string
): boolean {
  return !!getCustomerEmail(emailMap, customerId, customerName);
}
