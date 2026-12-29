// Tabs of Customers Analysis: the sidebar and every tab header read their name and icon from here
import { Users, FileSpreadsheet, PieChart, ShieldAlert, Layers, ClipboardCheck, CalendarCheck, FileText, Activity, UserCheck, Hourglass } from 'lucide-react';

export const allTabs = [
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'ages', label: 'Ages', icon: Hourglass },
  { id: 'customers-summaries', label: 'Customers Summaries', icon: FileSpreadsheet },
  { id: 'debit-insights', label: 'Debit Insights', icon: PieChart },
  { id: 'credit-limit', label: 'Customer Terms', icon: ShieldAlert },
  { id: 'customers-group', label: 'Customers Group', icon: Layers },
  { id: 'payment-reconciliation', label: 'Payment Reconciliation', icon: ClipboardCheck },
  { id: 'payment-months', label: 'Payment Months', icon: CalendarCheck },
  { id: 'all-transactions', label: 'All Transactions', icon: FileText },
  { id: 'customers-open-matches', label: 'Open Transactions', icon: Activity },
  { id: 'cities', label: 'Cities', icon: UserCheck },

  { id: 'make-statement', label: 'Make Statement', icon: FileText },
];
