import React from 'react';
import { Table } from '@tanstack/react-table';
import { CustomerAnalysis } from '@/types';
import CustomersTable from './CustomersTable';

interface DefaultViewProps {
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

const DefaultView: React.FC<DefaultViewProps> = ({
  table,
  selectedCustomersForDownload,
  toggleCustomerSelection,
  setSelectedCustomer,
  setSelectedCustomerForMonths,
  setSelectedRatingCustomer,
  setRatingBreakdown,
  filteredData,
}) => {
  return (
    <CustomersTable
      table={table}
      groups={[{ tag: '', rows: table.getRowModel().rows }]}
      totals={filteredData}
      showTerm
          selectedCustomersForDownload={selectedCustomersForDownload}
      toggleCustomerSelection={toggleCustomerSelection}
      setSelectedCustomer={setSelectedCustomer}
      setSelectedCustomerForMonths={setSelectedCustomerForMonths}
      setSelectedRatingCustomer={setSelectedRatingCustomer}
      setRatingBreakdown={setRatingBreakdown}
    />
  );
};

export default DefaultView;
