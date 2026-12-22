'use client';

import DimTable from '../../Shared/DimTable';
import type { DetailsTabProps } from './CategoryDetailsTypes';

export default function CategoryCustomersTab({ d, showCosts }: DetailsTabProps) {
  return <DimTable title="Customers" rows={d.customers} label="Customer" showCosts={showCosts} pageSize={50} />;
}
