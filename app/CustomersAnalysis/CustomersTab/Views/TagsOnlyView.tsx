import React, { useMemo } from 'react';
import { Table } from '@tanstack/react-table';
import { CustomerAnalysis } from '@/types';
import CustomersTable from './CustomersTable';

interface TagsOnlyViewProps {
  table: Table<CustomerAnalysis>;
  selectedCustomersForDownload: Set<string>;
  toggleCustomerSelection: (name: string) => void;
  setSelectedCustomer: (name: string) => void;
  setSelectedCustomerForMonths: (name: string) => void;
  setSelectedCollectionStats: (stats: any) => void;
  setSelectedRatingCustomer: (customer: CustomerAnalysis) => void;
  setRatingBreakdown: (breakdown: any) => void;

  mode?: string;
  customerAnalysis: CustomerAnalysis[];
  filteredData: CustomerAnalysis[];
  isDateFilterActive: boolean;
}

const TagsOnlyView: React.FC<TagsOnlyViewProps> = ({
  table,
  selectedCustomersForDownload,
  toggleCustomerSelection,
  setSelectedCustomer,
  setSelectedCustomerForMonths,
  setSelectedRatingCustomer,
  setRatingBreakdown,
  filteredData,
}) => {
  const tagged = useMemo(() => filteredData.filter((c) => c.customerTags && c.customerTags.size > 0), [filteredData]);
  const groupedRows = useMemo(() => {
    const taggedRows = table.getRowModel().rows.filter(row => row.original.customerTags && row.original.customerTags.size > 0);
    const groups: Record<string, typeof taggedRows> = {};

    taggedRows.forEach(row => {
      const tags = Array.from(row.original.customerTags || []);
      tags.forEach(tag => {
        if (!groups[tag]) groups[tag] = [];
        groups[tag].push(row);
      });
    });

    const sortedTags = Object.keys(groups).sort();

    const result: { tag: string; rows: typeof taggedRows }[] = [];
    sortedTags.forEach(tag => {
      const rows = groups[tag];
      rows.sort((a, b) => {
        const cityA = (Array.from(a.original.cities || [])[0] as string) || '';
        const cityB = (Array.from(b.original.cities || [])[0] as string) || '';
        if (cityA !== cityB) return cityA.localeCompare(cityB);

        const nameA = a.original.customerName || '';
        const nameB = b.original.customerName || '';
        if (nameA !== nameB) return nameA.localeCompare(nameB);

        return (b.original.netDebt || 0) - (a.original.netDebt || 0);
      });
      result.push({ tag, rows });
    });

    return result;
  }, [table.getRowModel().rows]);
  return (
    <CustomersTable
      table={table}
      groups={groupedRows}
      totals={tagged}
          selectedCustomersForDownload={selectedCustomersForDownload}
      toggleCustomerSelection={toggleCustomerSelection}
      setSelectedCustomer={setSelectedCustomer}
      setSelectedCustomerForMonths={setSelectedCustomerForMonths}
      setSelectedRatingCustomer={setSelectedRatingCustomer}
      setRatingBreakdown={setRatingBreakdown}
    />
  );
};

export default TagsOnlyView;
