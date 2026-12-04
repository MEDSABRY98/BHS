import React from "react";
import NoData from '@/app/Components/DataState/NoDataTab';
import { Info } from "lucide-react";
import { MonthGroup } from "../Utils/settlementUtils";
import MonthSettlementCard from "./MonthSettlementCard";

interface CD_SemiSettledMonthsTabProps {
  semiSettledMonthGroups: MonthGroup[];
  getMonthName: (m: number) => string;
  handleSettle: (ids: string[]) => void;
  handleUnsettle: (ids: string[]) => void;
  openConfirm: (options: {
    title: string;
    message: string;
    confirmText: string;
    isDestructive?: boolean;
    onConfirm: () => void;
  }) => void;
}

export default function CD_SemiSettledMonthsTab({
  semiSettledMonthGroups,
  getMonthName,
  handleSettle,
  handleUnsettle,
  openConfirm,
}: CD_SemiSettledMonthsTabProps) {
  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex items-center justify-between mb-8">
        <h3 className="text-2xl font-bold text-gray-900">Semi Settled Months</h3>
      </div>

      {semiSettledMonthGroups.length === 0 ? (
        <NoData message="Months with mixed collection status will appear here for follow-up." />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {semiSettledMonthGroups.map((g) => (
            <MonthSettlementCard
              key={g.key}
              group={g}
              variant="semi"
              getMonthName={getMonthName}
              onSettle={handleSettle}
              onUnsettle={handleUnsettle}
              openConfirm={openConfirm}
            />
          ))}
        </div>
      )}
    </div>
  );
}
