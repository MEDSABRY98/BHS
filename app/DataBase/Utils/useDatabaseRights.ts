'use client';

// Edit / Delete rights in the Database module (Admin → Module Admins → Database).
// Same rule the server uses: delete also covers edit. Only the real admin or a Database module admin has them.

import { useModuleRights } from '@/app/Components/Auth/useModuleRights';

export function useDatabaseRights(): { canEdit: boolean; canDelete: boolean; isLoaded: boolean } {
  const r = useModuleRights('database');
  return { canEdit: r.canEdit || r.canDelete, canDelete: r.canDelete, isLoaded: true };
}
