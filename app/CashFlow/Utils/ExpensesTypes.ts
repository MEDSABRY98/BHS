// Cash Flow → Other Expenses (shared by the tab and the server service)

export interface ExpenseItem {
  id: number;
  account: string;
  amount: number;
}

export interface ExpenseMonth {
  id: number;
  month: string; // 'YYYY-MM'
  items: ExpenseItem[];
}

export interface ExpensesData {
  canEdit: boolean;
  months: ExpenseMonth[];
}

export const EXPENSES_TAB_ID = 'expenses';
