'use client';

import DimTable from '../../Shared/DimTable';
import type { DetailsTabProps } from './CategoryDetailsTypes';

export default function CategoryAreasTab({ d, showCosts }: DetailsTabProps) {
  return <DimTable title="Areas" rows={d.areas} label="Area" showCosts={showCosts} limit={10} />;
}
