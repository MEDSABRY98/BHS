// Dates and keys shared by the converters that read Odoo statements.
// A date is read as year / month / day without any Date object, so no time zone can move it by a day.

export type Ymd = { y: number; m: number; d: number };

const pad = (n: number) => n.toString().padStart(2, '0');

// Excel serial day → year / month / day by arithmetic only (Howard Hinnant's algorithm): no Date object, so no time zone.
export function serialToYMD(serial: number): Ymd {
  const z = Math.round(serial) - 25569 + 719468;
  const era = Math.floor((z >= 0 ? z : z - 146096) / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  return { y: y + (m <= 2 ? 1 : 0), m, d };
}

/** a date cell: Excel serial number, or text like 01/04/2026 or 2026-04-01 */
export function parseDateValue(v: any): Ymd | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return serialToYMD(v);
  if (typeof v === 'string') {
    const s = v.trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return { y: +m[1], m: +m[2], d: +m[3] };
    m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (m) return { y: +m[3], m: +m[2], d: +m[1] };
    return null;
  }
  if (v instanceof Date && !isNaN(v.getTime())) return { y: v.getUTCFullYear(), m: v.getUTCMonth() + 1, d: v.getUTCDate() };
  return null;
}

export const toIso = (y: Ymd | null): string | null => (y ? `${y.y}-${pad(y.m)}-${pad(y.d)}` : null);
export const sortKey = (y: Ymd | null): number => (y ? y.y * 10000 + y.m * 100 + y.d : 0);

/** same customer / supplier and invoice number → same key */
export const normKey = (name: any, inv: any): string => `${name == null ? '' : String(name).trim()}||${inv == null ? '' : String(inv).trim()}`;

