'use client';

import DimTable from '../../Shared/DimTable';
import type { EntityTabProps } from '../../Shared/EntityDetailsTypes';

export default function CustomerSalespersonsTab({ d, showCosts }: EntityTabProps) {
  return <DimTable title="Salespersons" rows={d.reps} label="Salesperson" showCosts={showCosts} limit={10} />;
}
