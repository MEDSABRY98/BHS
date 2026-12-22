'use client';

import DimTable from '../../Shared/DimTable';
import type { EntityTabProps } from '../../Shared/EntityDetailsTypes';

export default function CustomerCategoriesTab({ d, showCosts }: EntityTabProps) {
  return <DimTable title="Categories" rows={d.categories} label="Category" showCosts={showCosts} />;
}
