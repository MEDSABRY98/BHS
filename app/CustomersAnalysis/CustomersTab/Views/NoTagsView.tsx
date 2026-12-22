import React, { useMemo } from 'react';
import { Table } from '@tanstack/react-table';
import { CustomerAnalysis } from '@/types';
import CustomersTable from './CustomersTable';

interface NoTagsViewProps {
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

const NoTagsView: React.FC<NoTagsViewProps> = ({
  table,
  selectedCustomersForDownload,
  toggleCustomerSelection,
  setSelectedCustomer,
  setSelectedCustomerForMonths,
  setSelectedRatingCustomer,
  setRatingBreakdown,
  filteredData,
}) => {
  const untagged = useMemo(() => filteredData.filter((c) => !c.customerTags || c.customerTags.size === 0), [filteredData]);
  const rows = table.getRowModel().rows.filter((row) => !row.original.customerTags || row.original.customerTags.size === 0);
  return (
    <CustomersTable
      table={table}
      groups={[{ tag: '', rows }]}
      totals={untagged}
          selectedCustomersForDownload={selectedCustomersForDownload}
      toggleCustomerSelection={toggleCustomerSelection}
      setSelectedCustomer={setSelectedCustomer}
      setSelectedCustomerForMonths={setSelectedCustomerForMonths}
      setSelectedRatingCustomer={setSelectedRatingCustomer}
      setRatingBreakdown={setRatingBreakdown}
    />
  );
};

export default NoTagsView;
