// Number formatting shared by the tools.

export const money = (n: number): string => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const int = (n: number): string => n.toLocaleString('en-US', { maximumFractionDigits: 3 });
