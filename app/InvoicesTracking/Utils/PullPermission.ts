// Invoices Tracking: who may pull invoices from the Sales module (Create Orders → "Pull from Sales").
// Shared by the browser (show / hide the button) and the server (sales_pull_service).
// Granted in Admin → user permissions → Invoices Tracking → Actions → "Pull Invoices from Sales".
// The admin and the Module Admins of Invoices Tracking always have it (checked by the callers).

export const INVOICES_TRACKING_SYSTEM = 'lpo-management';
export const PULL_SALES_ACTION = 'pull-sales';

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
