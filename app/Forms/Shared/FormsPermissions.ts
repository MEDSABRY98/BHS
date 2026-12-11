// Server-side helper: which forms a user can open.
// Admin Control → the system that governs the form: 'forms' for most (its sub-tabs are the form ids, e.g. 'vehicle-expenses',
// and '<form id>-archive' for the archive), or the module the form lives in (e.g. 'suppliers-analysis' for Supplier Payment).
// Admin (ROLE = Admin) and the module's admins always have every form and every archive.

import { isAdminUser, type SessionUserRecord } from '@/app/Admin/Utils/session';
import { FORMS, archiveTabId, formSystemId } from './FormsRegistry';

/** the sub-tab list of the user in this system, or null = full access (no permissions set) */
function listOf(user: SessionUserRecord, systemId: string): unknown[] | null | false {
  const raw = String(user.role || '').trim();
  if (!raw) return null;
  let perms: Record<string, unknown>;
  try {
    perms = JSON.parse(raw);
  } catch {
    return null;
  }
  if (Array.isArray(perms.systems) && !perms.systems.includes(systemId)) return false;
  const list = perms[systemId];
  return Array.isArray(list) ? list : null;
}

function allowed(user: SessionUserRecord, formId: string, tabId: string): boolean {
  const system = formSystemId(formId);
  if (isAdminUser(user, system)) return true;
  const list = listOf(user, system);
  if (list === false) return false;
  return list ? list.includes(tabId) : true;
}

export function formsOf(user: SessionUserRecord): string[] {
  return FORMS.map((f) => f.id).filter((id) => allowed(user, id, id));
}

/** can the user see the saved forms (archive) of this form */
export function canSeeArchive(user: SessionUserRecord, formId: string): boolean {
  return allowed(user, formId, archiveTabId(formId));
}
