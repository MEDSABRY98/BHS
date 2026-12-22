'use client';

import EntityDetailsShell from '../../Shared/EntityDetailsShell';
import type { EntityTabDef } from '../../Shared/EntityDetailsTypes';
import CustomerMonthlyTrendTab from './CustomerMonthlyTrendTab';
import CustomerCategoriesTab from './CustomerCategoriesTab';
import CustomerProductsTab from './CustomerProductsTab';
import CustomerSalespersonsTab from './CustomerSalespersonsTab';
import CustomerKeyInsightsTab from './CustomerKeyInsightsTab';

const TABS: EntityTabDef[] = [
  { id: 'monthlytrend', label: 'Monthly Trend', Component: CustomerMonthlyTrendTab },
  { id: 'categories', label: 'Categories', Component: CustomerCategoriesTab },
  { id: 'products', label: 'Products', Component: CustomerProductsTab },
  { id: 'salespersons', label: 'Salespersons', Component: CustomerSalespersonsTab },
  { id: 'keyinsights', label: 'Key Insights', Component: CustomerKeyInsightsTab },
];

export default function CustomerDetailsView({ name, onBack }: { name: string; onBack: () => void }) {
  return <EntityDetailsShell kind="customer" name={name} label="Customer" onBack={onBack} tabs={TABS} />;
}
