'use client';

import MonthlyTrendPanel from '../../Shared/MonthlyTrendPanel';
import type { EntityTabProps } from '../../Shared/EntityDetailsTypes';

export default function SalespersonMonthlyTrendTab({ d, showCosts }: EntityTabProps) {
  return <MonthlyTrendPanel months={d.months} showCosts={showCosts} />;
}
