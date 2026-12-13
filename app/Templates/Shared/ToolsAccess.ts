'use server';

// Which items the current user can open (Admin Control → Templates: the sub-tabs are the item ids).
// The admin and the module's admins have every tool; a user with no saved permissions has every tool too.

import { getSessionUser, isAdminUser, UnauthorizedError } from '@/app/Admin/Utils/session';
import { TOOLS, TOOLS_SYSTEM_ID } from '../ToolsRegistry';

export async function getAllowedTools(): Promise<string[]> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError('Your session has expired. Please log in again.');
  const all = TOOLS.map((t) => t.id);
  if (isAdminUser(user, TOOLS_SYSTEM_ID)) return all;

  const raw = String(user.role || '').trim();
  let perms: Record<string, unknown> = {};
  if (raw) {
    try {
      perms = JSON.parse(raw);
    } catch {
      perms = {};
    }
  }
  if (Array.isArray(perms.systems) && !perms.systems.includes(TOOLS_SYSTEM_ID)) return [];
  const list = perms[TOOLS_SYSTEM_ID];
  return Array.isArray(list) ? all.filter((id) => list.includes(id)) : all;
}
