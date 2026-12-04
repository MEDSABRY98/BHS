'use client';

import DimTable from '../../Shared/DimTable';
import type { DetailsTabProps } from './CategoryDetailsTypes';

export default function CategoryProductsTab({ d, showCosts }: DetailsTabProps) {
  return <DimTable title="Products (ABC analysis)" rows={d.products} label="Product" showCosts={showCosts} limit={40} withAbc />;
}
