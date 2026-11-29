// Cash Flow — the tabs (ids are what Admin Control → Cash Flow → tabs stores)
import { CalendarClock, Wallet } from 'lucide-react';
import type { CashFlowTab } from '../Context/CashFlowContext';

// the permission id stays 'expected-cash' so the saved permissions / module admins keep working
export const CASH_FLOW_SYSTEM_ID = 'expected-cash';

export const CASH_FLOW_TABS: { id: CashFlowTab; label: string; icon: typeof Wallet }[] = [
  { id: 'collections', label: 'Expected Collections', icon: CalendarClock },
  { id: 'payments', label: 'Expected Payments', icon: Wallet },
];
