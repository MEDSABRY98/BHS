// Invoices Tracking: extra rights given per user in Admin → Admin Control → Invoices Tracking → Actions.
// Pure helpers, shared by the browser and the server. Both rights are off unless the admin gives them;
// the admin and the Module Admins of Invoices Tracking always have them (checked by the callers).
//  - "Pull Invoices from Sales": Create Orders → Pull from Sales button (sales_pull_service).
//  - "View All Orders": sees the orders of every user, not only his own (secureDbGateway → scopeLpo).
//    Read only: changing / deleting stays limited to his own orders.

export const INVOICES_TRACKING_SYSTEM = 'lpo-management';
export const PULL_SALES_ACTION = 'pull-sales';
export const VIEW_ALL_ORDERS_ACTION = 'view-all-orders';

/** true when the user's permissions JSON (AUTHORITY) gives him "Pull from Sales". Off unless given. */
export function hasPullSalesPermission(roleJson: unknown): boolean {
  let perms: any;
  try {
    perms = JSON.parse(String(roleJson ?? '').trim() || '{}');
  } catch {
    return false;
  }
  if (!perms || typeof perms !== 'object') return false;
  if (Array.isArray(perms.systems) && !perms.systems.includes(INVOICES_TRACKING_SYSTEM)) return false;
  const tabs = perms[INVOICES_TRACKING_SYSTEM];
  if (Array.isArray(tabs) && !tabs.includes('lpo-create-orders')) return false;
  const actions = perms[`${INVOICES_TRACKING_SYSTEM}-actions`];
  return Array.isArray(actions) && actions.includes(PULL_SALES_ACTION);
}

/** true when the user's permissions JSON (AUTHORITY) gives him "View All Orders". Off unless given. */
export function hasViewAllOrdersPermission(roleJson: unknown): boolean {
  let perms: any;
  try {
    perms = JSON.parse(String(roleJson ?? '').trim() || '{}');
  } catch {
    return false;
  }
  if (!perms || typeof perms !== 'object') return false;
  if (Array.isArray(perms.systems) && !perms.systems.includes(INVOICES_TRACKING_SYSTEM)) return false;
  const actions = perms[`${INVOICES_TRACKING_SYSTEM}-actions`];
  return Array.isArray(actions) && actions.includes(VIEW_ALL_ORDERS_ACTION);
}
