'use client';

import EntityDetailsShell from '../../Shared/EntityDetailsShell';
import type { EntityTabDef } from '../../Shared/EntityDetailsTypes';
import SalespersonMonthlyTrendTab from './SalespersonMonthlyTrendTab';
import SalespersonCategoriesTab from './SalespersonCategoriesTab';
import SalespersonProductsTab from './SalespersonProductsTab';
import SalespersonCustomersTab from './SalespersonCustomersTab';
import SalespersonAreasTab from './SalespersonAreasTab';
import SalespersonKeyInsightsTab from './SalespersonKeyInsightsTab';

const TABS: EntityTabDef[] = [
  { id: 'monthlytrend', label: 'Monthly Trend', Component: SalespersonMonthlyTrendTab },
  { id: 'categories', label: 'Categories', Component: SalespersonCategoriesTab },
  { id: 'products', label: 'Products', Component: SalespersonProductsTab },
  { id: 'customers', label: 'Customers', Component: SalespersonCustomersTab },
  { id: 'areas', label: 'Areas', Component: SalespersonAreasTab },
  { id: 'keyinsights', label: 'Key Insights', Component: SalespersonKeyInsightsTab },
];

export default function SalespersonDetailsView({ name, onBack }: { name: string; onBack: () => void }) {
  return <EntityDetailsShell kind="salesperson" name={name} label="Salesperson" onBack={onBack} tabs={TABS} />;
}
