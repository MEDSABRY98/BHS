/**
 * Helpers for uploading big Excel files in small batches.
 *
 * Sending the whole file in ONE server call fails on large files: the host rejects big requests
 * (Vercel: ~4.5 MB) and kills long requests (function time limit). Next.js then only shows
 * "An unexpected response was received from the server". So the browser validates the file once
 * and sends it in small batches.
 */

export const UPLOAD_BATCH_SIZE = 1500;

export function chunkRows<T>(rows: T[], size: number = UPLOAD_BATCH_SIZE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

/**
 * Replaces customer/supplier NAMES with their IDs (same rules the server used before) and
 * returns the entries that do not exist. Rows are changed in place.
 *   idKey   e.g. 'CUSTOMER ID'      nameKey e.g. 'CUSTOMER NAME'
 */
export function resolveReferences(
  rows: any[],
  idKey: string,
  nameKey: string,
  known: { id: string; name: string }[],
): string[] {
  const idMap = new Map<string, string>(); // lower(id) -> id
  const nameMap = new Map<string, string>(); // lower(name) -> id
  for (const k of known) {
    const id = String(k.id ?? '').trim();
    const name = String(k.name ?? '').trim();
    if (!id) continue;
    idMap.set(id.toLowerCase(), id);
    if (name) nameMap.set(name.toLowerCase(), id);
  }

  const invalid = new Set<string>();
  for (const row of rows) {
    const id = row[idKey]?.toString().trim();
    const name = row[nameKey]?.toString().trim();
    if (name) {
      const lower = name.toLowerCase();
      const matched = idMap.get(lower) ?? nameMap.get(lower);
      if (matched) {
        row[idKey] = matched;
        delete row[nameKey];
      } else {
        invalid.add(name);
      }
    } else if (id) {
      const lower = id.toLowerCase();
      const matched = idMap.get(lower) ?? nameMap.get(lower);
      if (matched) row[idKey] = matched;
      else invalid.add(id);
    }
    // the NAME column is only used to find the ID: it must never reach the database table
    // (an empty NAME cell used to stay in the row and the insert failed: "Could not find the 'CUSTOMER NAME' column")
    delete row[nameKey];
  }
  return Array.from(invalid);
}

// ------------------------------------------------------------------------------------------------
// Upload the difference only: every stored row carries a fingerprint (ROW_HASH) of its data.
// ------------------------------------------------------------------------------------------------

// not part of the row's data: numbers and stamps given by the system, and the name used only to find the ID
const NOT_HASHED = new Set(['ID', 'id', 'CUSTOMER NAME', 'CREATED_AT', 'ROW_HASH']);

/** the same data always gives the same text: keys in one order, empty values alike, float noise removed */
function canonicalRow(row: Record<string, any>): string {
  return JSON.stringify(
    Object.keys(row)
      .filter((key) => !NOT_HASHED.has(key))
      .sort()
      .map((key) => {
        const v = row[key];
        if (v === null || v === undefined || v === '') return [key, ''];
        return [key, typeof v === 'number' ? String(Number(v.toFixed(6))) : String(v)];
      }),
  );
}

// Plain JavaScript on purpose: crypto.subtle does not exist when the site is opened over http (a network IP).
function hash53(text: string, seed: number): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

export function rowHash(row: Record<string, any>): string {
  const text = canonicalRow(row);
  return hash53(text, 1) + hash53(text, 2);
}

/**
 * Compares the file with the table. Identical rows are counted, so two equal lines in the file need two in the table.
 * Rows stored without a fingerprint (uploaded before it existed) match nothing and are replaced.
 */
export function diffByHash<T extends { ROW_HASH: string }>(fileRows: T[], stored: { id: string; hash: string | null }[]) {
  const byHash = new Map<string, string[]>();
  for (const s of stored) {
    const key = s.hash || '';
    const ids = byHash.get(key);
    if (ids) ids.push(s.id);
    else byHash.set(key, [s.id]);
  }
  const toInsert: T[] = [];
  let unchanged = 0;
  for (const row of fileRows) {
    if (byHash.get(row.ROW_HASH)?.pop() !== undefined) unchanged++;
    else toInsert.push(row);
  }
  return { toInsert, toDelete: Array.from(byHash.values()).flat(), unchanged };
}
