'use client';

import { createContext, useContext, useMemo, ReactNode } from 'react';
import { useSalesModuleFilters } from '@/app/SalesAnalysis/Model/SalesFilters';
import { useSalesDataContext } from '@/app/SalesAnalysis/Context/SalesDataContext';
import { useSalesTabFetch } from '@/app/SalesAnalysis/Hooks/useSalesTabFetch';
import { getFinSalesBase } from '@/app/SalesAnalysis/Financial/Service/FinancialSalesService';
import { Cat, CatBase, enrichCats } from '@/app/SalesAnalysis/Financial/Utils/FinSalesCalculations';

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

const FinSalesContext = createContext<Ctx | null>(null);

export function FinSalesProvider({ userId, showCosts, children }: { userId: string; showCosts: boolean; children: ReactNode }) {
  const { commonFilters: filters } = useSalesModuleFilters();
  const { dataVersion } = useSalesDataContext();
  const { data, isInitialLoading, error, reload } = useSalesTabFetch({
    tabKey: 'fincat-base', userId, filters, dataVersion,
    fetcher: () => getFinSalesBase(userId, filters),
    initialData: null as CatBase[] | null,
  });
  const cats = useMemo(() => enrichCats(data ?? [], showCosts), [data, showCosts]);
  const value = useMemo<Ctx>(() => ({
    userId, showCosts, filters, dataVersion, cats, loading: isInitialLoading, error: error ?? null, reload: () => void reload(),
  }), [userId, showCosts, filters, dataVersion, cats, isInitialLoading, error, reload]);
  return <FinSalesContext.Provider value={value}>{children}</FinSalesContext.Provider>;
}

export function useFinSales(): Ctx {
  const c = useContext(FinSalesContext);
  if (!c) throw new Error('useFinSales must be used inside FinSalesProvider');
  return c;
}
