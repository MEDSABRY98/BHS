'use client';

import MonthlyTrendPanel from '../../Shared/MonthlyTrendPanel';
import type { DetailsTabProps } from './CategoryDetailsTypes';

export default function MonthlyTrendTab({ d, showCosts }: DetailsTabProps) {
  return <MonthlyTrendPanel months={d.months} showCosts={showCosts} />;
}
