/** The four first-version screens. Each shows its empty state until its feature is built. */
export const screens = [
  {id: 'overview', label: 'Overview', empty: 'Your net worth and this month’s spending will appear here.', icon: 'M4 19h16M7 15v-4M12 15V7M17 15v-6'},
  {id: 'transactions', label: 'Transactions', empty: 'Income, expenses and transfers will appear here.', icon: 'M7 4v14M4 15l3 3 3-3M17 20V6M14 9l3-3 3 3'},
  {id: 'budgets', label: 'Budgets', empty: 'Monthly budgets by category will appear here.', icon: 'M12 4a8 8 0 1 0 8 8h-8zM16 4.5A8 8 0 0 1 19.5 8H16z'},
  {id: 'accounts', label: 'Accounts', empty: 'Bank accounts, cash and cards will appear here.', icon: 'M4 7h16v11H4zM4 11h16M15 15h2'},
] as const;
export type ScreenId = (typeof screens)[number]['id'];
export const screenFromHash = (hash: string): ScreenId => screens.find(screen => `#${screen.id}` === hash)?.id ?? 'overview';
