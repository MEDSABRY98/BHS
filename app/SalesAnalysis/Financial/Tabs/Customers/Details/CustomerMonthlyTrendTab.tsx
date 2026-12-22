'use client';

import MonthlyTrendPanel from '../../Shared/MonthlyTrendPanel';
import type { EntityTabProps } from '../../Shared/EntityDetailsTypes';

export default function CustomerMonthlyTrendTab({ d, showCosts }: EntityTabProps) {
  return <MonthlyTrendPanel months={d.months} showCosts={showCosts} />;
}
