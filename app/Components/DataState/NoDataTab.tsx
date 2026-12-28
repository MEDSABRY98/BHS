'use client';

import './DataState.css';

// One message for every empty screen in the app. The callers' own title / message are not shown,
// so all modules and tabs read the same.
interface NoDataProps {
  title?: string;
  message?: string;
  isTable?: boolean;
  colSpan?: number;
}

export default function NoData({ isTable = false, colSpan = 1 }: NoDataProps) {
  const content = (
    <div className="data-state-simple data-state-fade-in">
      <div className="data-state-title">NO DATA</div>
      <div className="data-state-message">Nothing to show yet, or no filter applied.</div>
    </div>
  );

  if (isTable) {
    return (
      <tr className="data-state-table-row">
        <td colSpan={colSpan}>{content}</td>
      </tr>
    );
  }

  return content;
}
