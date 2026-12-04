'use client';

import DimTable from '../../Shared/DimTable';
import type { EntityTabProps } from '../../Shared/EntityDetailsTypes';

export default function SalespersonCustomersTab({ d, showCosts }: EntityTabProps) {
  return <DimTable title="Customers" rows={d.customers} label="Customer" showCosts={showCosts} pageSize={50} />;
}
