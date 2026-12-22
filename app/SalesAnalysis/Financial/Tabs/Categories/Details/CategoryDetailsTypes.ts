import type { Cat, DimRow, MonthAgg } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';

export type DetailsMonth = MonthAgg & { gp: number; gpPct: number; mom: number | null };

/** Everything the sub-tabs of one category show, built once in CategoryDetailsView. */
export type CategoryDetailsData = {
  products: DimRow[];
  customers: DimRow[];
  areas: DimRow[];
  reps: DimRow[];
  months: DetailsMonth[];
};

export type DetailsTabProps = { cat: Cat; d: CategoryDetailsData; showCosts: boolean };
