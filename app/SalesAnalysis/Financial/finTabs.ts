// The financial tabs inside Sales Analysis, and who may see which tab.
// Permissions stay where they were: the 'financial-categories' module and its tab ids in Admin Control.

import { isAdminRole } from '@/app/Admin/Utils/AdminRole';
import { getAllowedSalesTabIds } from '@/app/SalesAnalysis/Utils/salesTabPermissions';
import { FIN_SALES_SYSTEM_ID, getAllowedFinSalesTabIds, type FinSalesTabId } from '@/app/SalesAnalysis/Financial/Utils/FinSalesTabAccess';

export const FIN_PREFIX = 'fincat-'; // SalesFilters shows the category type and gross profit filters for this prefix

export const isFinTab = (tabId: string) => tabId.startsWith(FIN_PREFIX);
export const finTabOf = (tabId: string) => tabId.slice(FIN_PREFIX.length) as FinSalesTabId;

function hasModule(user: any, ids: string[]): boolean {
  if (!user) return false;
  if (isAdminRole(user) || String(user.role || '').trim() === 'Admin') return true;
  if (ids.some((id) => user.moduleAdmins?.[id])) return true;
  try {
    const systems = JSON.parse(user.role || '{}').systems;
    if (Array.isArray(systems)) return ids.some((id) => systems.includes(id));
  } catch {
    // full access by default, same as the home page
  }
  return true;
}

export function getAllowedAnalysisTabIds(user: any): string[] {
  const sales: string[] = hasModule(user, ['sales', 'sales-analysis']) ? getAllowedSalesTabIds(user) : [];
  const financial = hasModule(user, [FIN_SALES_SYSTEM_ID]) ? getAllowedFinSalesTabIds(user).map((id) => FIN_PREFIX + id) : [];
  return [...sales, ...financial];
}
