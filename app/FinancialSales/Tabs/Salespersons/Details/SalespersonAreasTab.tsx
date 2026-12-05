'use client';

import DimTable from '../../Shared/DimTable';
import type { EntityTabProps } from '../../Shared/EntityDetailsTypes';

export default function SalespersonAreasTab({ d, showCosts }: EntityTabProps) {
  return <DimTable title="Areas" rows={d.areas} label="Area" showCosts={showCosts} limit={10} />;
}
