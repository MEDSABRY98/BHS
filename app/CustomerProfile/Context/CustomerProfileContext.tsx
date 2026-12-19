'use client';

// Selected customer + period + loaded data. Provides the SAME context the Salesperson Analysis tabs read,
// so Sales / Debit / Collections / Collection Quality show the customer without any change.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SalespersonDataContext } from '@/app/SalespersonAnalysis/Context/SalespersonDataContext';
import { DefaultPeriod } from '@/app/SalespersonAnalysis/Utils/SalespersonAggregations';
import type { AgingMode, Period, SalespersonData, SalespersonOption } from '@/app/SalespersonAnalysis/Utils/Types';
import { GetCustomerProfileData, ListCustomerProfiles } from '../Service/CustomerProfileService';

export function CustomerProfileProvider({ children }: { children: React.ReactNode }) {
  const [customers, setCustomers] = useState<SalespersonOption[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedId = selectedIds[0] || '';
  const setSelectedId = useCallback((id: string) => setSelectedIds(id ? [id] : []), []);
  const [period, setPeriod] = useState<Period>(DefaultPeriod);
  const [agingMode, setAgingMode] = useState<AgingMode>('days');
  const [data, setData] = useState<SalespersonData | null>(null);
  const [minDays, setMinDays] = useState(0);
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const noop = useCallback(() => {}, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await ListCustomerProfiles();
        if (!cancelled) setCustomers(list);
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Failed to load the customers');
      } finally {
        if (!cancelled) setListLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(
    async (silent: boolean) => {
      if (!selectedId) return;
      const id = ++requestId.current;
      if (silent) setIsRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await GetCustomerProfileData({ customer: selectedId, period });
        if (id === requestId.current) setData(res);
      } catch (e: any) {
        if (id === requestId.current) setError(e?.message || 'Failed to load the customer data');
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedId, period],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const value = useMemo(
    () => ({
      salespersons: customers,
      canChoose: true,
      listLoading,
      selectedId,
      setSelectedId,
      selectedIds,
      setSelectedIds,
      period,
      setPeriod,
      agingMode,
      setAgingMode,
      data,
      tagOptions: [] as string[],
      classOptions: [] as string[],
      tagFilter: '',
      setTagFilter: noop as (v: string) => void,
      classFilter: '',
      setClassFilter: noop as (v: string) => void,
      minDays,
      setMinDays,
      loading,
      isRefreshing,
      error,
      refresh: () => load(true),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [customers, listLoading, selectedId, selectedIds, period, agingMode, data, minDays, loading, isRefreshing, error, load],
  );

  return <SalespersonDataContext.Provider value={value}>{children}</SalespersonDataContext.Provider>;
}
