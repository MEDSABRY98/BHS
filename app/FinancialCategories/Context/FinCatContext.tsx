'use client';

import { createContext, useContext, useMemo, ReactNode } from 'react';
import { useSalesModuleFilters } from '@/app/SalesAnalysis/Model/SalesFilters';
import { useSalesDataContext } from '@/app/SalesAnalysis/Context/SalesDataContext';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import { getFinCatBase } from '@/app/FinancialCategories/Service/FinancialCategoriesService';
import { Cat, CatBase, enrichCats } from '@/app/FinancialCategories/Utils/FinCatCalculations';

interface Ctx {
  userId: string;
  showCosts: boolean;
  filters: any;
  dataVersion: number;
  cats: Cat[];
  loading: boolean;
  error: string | null;
  reload: () => void;
}

const FinCatContext = createContext<Ctx | null>(null);

export function FinCatProvider({ userId, showCosts, children }: { userId: string; showCosts: boolean; children: ReactNode }) {
  const { commonFilters: filters } = useSalesModuleFilters();
  const { dataVersion } = useSalesDataContext();
  const { data, isInitialLoading, error, reload } = useSalesTabFetch({
    tabKey: 'fincat-base', userId, filters, dataVersion,
    fetcher: () => getFinCatBase(userId, filters),
    initialData: null as CatBase[] | null,
  });
  const cats = useMemo(() => enrichCats(data ?? [], showCosts), [data, showCosts]);
  const value = useMemo<Ctx>(() => ({
    userId, showCosts, filters, dataVersion, cats, loading: isInitialLoading, error: error ?? null, reload: () => void reload(),
  }), [userId, showCosts, filters, dataVersion, cats, isInitialLoading, error, reload]);
  return <FinCatContext.Provider value={value}>{children}</FinCatContext.Provider>;
}

export function useFinCat(): Ctx {
  const c = useContext(FinCatContext);
  if (!c) throw new Error('useFinCat must be used inside FinCatProvider');
  return c;
}
