'use client';

import DimTable from '../../Shared/DimTable';
import type { DetailsTabProps } from './CategoryDetailsTypes';

export default function CategorySalesRepsTab({ d, showCosts }: DetailsTabProps) {
  return <DimTable title="Sales Reps" rows={d.reps} label="Sales Rep" showCosts={showCosts} limit={10} />;
}
