'use client';

// Edit / Delete rights of the logged-in user in one module (Admin → Module Admins).
// The real admin has both; a module admin only the ticks the admin gave him; everybody else none.
// Every edit / delete button of a saved record is shown only when this says so, so a button never shows for someone it would not work for.

import { useEffect, useState } from 'react';
import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import { useLiveCurrentUser } from '@/app/Components/Auth/AppSessionProvider';

export function useModuleRights(moduleId: string): { canEdit: boolean; canDelete: boolean } {
  const live = useLiveCurrentUser();
  const [stored, setStored] = useState<any>(null);
  useEffect(() => {
    try {
      setStored(JSON.parse(localStorage.getItem('currentUser') || 'null'));
    } catch {
      setStored(null);
    }
  }, []);
  const user = live ?? stored;
  return {
    canEdit: isAdminRole(user, moduleId, 'edit'),
    canDelete: isAdminRole(user, moduleId, 'delete'),
  };
}
