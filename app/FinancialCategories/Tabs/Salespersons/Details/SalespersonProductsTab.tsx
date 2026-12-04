'use client';

import DimTable from '../../Shared/DimTable';
import type { EntityTabProps } from '../../Shared/EntityDetailsTypes';

export default function SalespersonProductsTab({ d, showCosts }: EntityTabProps) {
  return <DimTable title="Products (ABC analysis)" rows={d.products} label="Product" showCosts={showCosts} withAbc pageSize={50} />;
}
