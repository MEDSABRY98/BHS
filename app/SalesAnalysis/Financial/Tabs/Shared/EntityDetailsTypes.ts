import type { ComponentType } from 'react';
import type { DimRow, MonthAgg } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';

export type EntityKind = 'salesperson' | 'customer';

export type DetailsMonth = MonthAgg & { gp: number; gpPct: number; mom: number | null };

/** Everything the sub-tabs of one salesperson / customer show (built once in EntityDetailsShell). */
export type EntityDetailsData = {
  categories: DimRow[];
  products: DimRow[];
  customers: DimRow[];
  areas: DimRow[];
  reps: DimRow[];
  months: DetailsMonth[];
};

export type EntityTabProps = { name: string; d: EntityDetailsData; showCosts: boolean };
export type EntityTabDef = { id: string; label: string; Component: ComponentType<EntityTabProps> };
