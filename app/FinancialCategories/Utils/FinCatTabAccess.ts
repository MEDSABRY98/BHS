export const FIN_CAT_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'categories', label: 'Categories' },
  { id: 'profitability', label: 'Profitability' },
  { id: 'products', label: 'Products' },
  { id: 'salespersons', label: 'Salespersons' },
  { id: 'customers', label: 'Customers' },
  { id: 'trends', label: 'Trends' },
  { id: 'leakage', label: 'Free Goods & Returns' },
  { id: 'expenses', label: 'Expenses' },
] as const;

export type FinCatTabId = (typeof FIN_CAT_TABS)[number]['id'];
export const ALL_FIN_CAT_TAB_IDS: FinCatTabId[] = FIN_CAT_TABS.map(t => t.id);

type UserLike = { role?: string; userAdmin?: string; moduleAdmins?: Record<string, unknown> } | null | undefined;
export const FIN_CAT_SYSTEM_ID = 'financial-categories';

export function getAllowedFinCatTabIds(user: UserLike): FinCatTabId[] {
  if (!user) return ALL_FIN_CAT_TAB_IDS;
  if (String(user.userAdmin || '').trim().toLowerCase() === 'admin') return ALL_FIN_CAT_TAB_IDS;
  if (String(user.role || '').trim() === 'Admin') return ALL_FIN_CAT_TAB_IDS;
  if (user.moduleAdmins?.[FIN_CAT_SYSTEM_ID]) return ALL_FIN_CAT_TAB_IDS;
  try {
    const roleStr = user.role || '';
    if (!roleStr) return ALL_FIN_CAT_TAB_IDS;
    const perms = JSON.parse(roleStr);
    const list = perms[FIN_CAT_SYSTEM_ID];
    if (Array.isArray(list)) return ALL_FIN_CAT_TAB_IDS.filter(id => list.includes(id));
  } catch { /* full access by default */ }
  return ALL_FIN_CAT_TAB_IDS;
}
