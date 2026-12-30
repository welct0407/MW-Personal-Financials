import {BUDGETS} from './features.ts';
import type {Label} from './language.tsx';
import {words} from './wording.ts';

export type TabId = 'overview' | 'transactions' | 'income' | 'more';
export type ScreenId = TabId | 'category' | 'budgets' | 'budget' | 'accounts' | 'account' | 'net-worth' | 'settings' | 'categories' | 'rates';
/**
 * Every screen. `back` is where Back leads; without one it is the tab the screen was opened from. `section` is the row of
 * the sidebar it belongs to; without one it is that tab.
 */
export const screens: Record<ScreenId, {label: Label; back?: ScreenId; section?: ScreenId}> = {
  overview: {label: ['Overview', 'ภาพรวม']},
  'net-worth': {label: words.netWorth, back: 'overview'},
  category: {label: words.category, back: 'overview'},
  transactions: {label: ['Transactions', 'รายการ']},
  income: {label: words.income},
  more: {label: words.more},
  budgets: {label: ['Budgets', 'งบประมาณ'], section: 'budgets'},
  budget: {label: words.budget, back: 'budgets', section: 'budgets'},
  accounts: {label: ['Accounts', 'บัญชี'], section: 'accounts'},
  account: {label: words.account, back: 'accounts', section: 'accounts'},
  settings: {label: ['Settings', 'การตั้งค่า'], section: 'settings'},
  categories: {label: ['Categories', 'หมวดหมู่'], section: 'categories'},
  rates: {label: words.rates, back: 'settings', section: 'settings'},
};
/** Solid shapes drawn for this app, for the tabs and the sidebar. */
export const solid: Partial<Record<ScreenId, string>> = {
  overview: 'M5.5 12H8a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM10.75 4h2.5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM16 8.5h2.5a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H16a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z',
  transactions: 'M6 4.5a1.4 1.4 0 0 1 2.8 0V14h2a.8.8 0 0 1 .6 1.3l-3.4 4.2a.8.8 0 0 1-1.2 0l-3.4-4.2A.8.8 0 0 1 4 14h2zM15.2 19.5a1.4 1.4 0 0 0 2.8 0V10h2a.8.8 0 0 0 .6-1.3l-3.4-4.2a.8.8 0 0 0-1.2 0l-3.4 4.2a.8.8 0 0 0 .6 1.3h2z',
  // Notes, and what is on them.
  income: 'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8zM5.6 10.8a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM18.4 10.8a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z',
  budgets: 'M10.5 5.1a8 8 0 1 0 8.4 8.4h-7.4a1 1 0 0 1-1-1zM13 3.1a8.2 8.2 0 0 1 7.9 7.9H14a1 1 0 0 1-1-1z',
  accounts: 'M5 5.5h14A2.5 2.5 0 0 1 21.5 8v1.2h-19V8A2.5 2.5 0 0 1 5 5.5zM2.5 11.2h19V16a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 16zM14.8 14a.8.8 0 0 0 0 1.6h2.9a.8.8 0 0 0 0-1.6z',
  categories: 'M5.2 3h7.3a2.4 2.4 0 0 1 1.7.7l6.6 6.6a2.4 2.4 0 0 1 0 3.4l-7.1 7.1a2.4 2.4 0 0 1-3.4 0l-6.6-6.6a2.4 2.4 0 0 1-.7-1.7V5.2A2.2 2.2 0 0 1 5.2 3zM8 6.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z',
  more: 'M5 9.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM12 9.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM19 9.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z',
};
export const tabs: readonly TabId[] = ['overview', 'transactions', 'income', 'more'];
/** Beside a wide screen there is room for what is under More on a phone. */
export const sidebar: readonly ScreenId[] = ['overview', 'transactions', 'income', ...(BUDGETS ? ['budgets'] as const : []), 'accounts', 'categories', 'settings'];
/** Where the tabs end in the sidebar. */
export const APART = sidebar[tabs.length - 1];

/** `view`: of the other person. `month` is YYYY-MM as it stands in the address, so it can be anything. */
export type Place = {hash: string; view: boolean; id: ScreenId; tab: TabId; accountId?: string; categoryId?: string; month?: string};
/** The address of a screen: in one's own app, or in the view of the other person. */
export const addressIn = (view: boolean) => (to: string): string => `#${view ? 'view/' : ''}${to}`;
const isTab = (id: ScreenId): id is TabId => (tabs as readonly string[]).includes(id);
/** Where an address leads. Budgets also open from Overview, and then keep that tab. No address says whose the view is. */
export function placeFromHash(hash: string, from?: TabId): Place {
  const parts = hash.slice(1).split('/'), view = parts[0] === 'view', [name, item, last] = view ? parts.slice(1) : parts;
  const found: ScreenId = Object.hasOwn(screens, name ?? '') ? name as ScreenId : 'overview', id = item ? found : found === 'account' ? 'accounts' : found === 'budget' ? 'budgets' : found === 'category' ? 'overview' : found;
  const {section} = screens[id], tab = isTab(id) ? id : id === 'net-worth' || id === 'category' ? 'overview' : section === 'budgets' && from === 'overview' ? from : 'more';
  return {hash, view, id, tab, ...(id === 'account' && {accountId: item}), ...((id === 'budget' || id === 'category') && {categoryId: item, month: last}), ...((id === 'overview' || id === 'budgets' || id === 'income') && item && {month: item})};
}
/** Where the address of a screen that is gone leads: the list of estimates was part of the transactions, and Manage of the settings. Without budgets a month and its categories are on Overview. */
export const insteadOf = ({hash, view, id}: Place): string | null => !BUDGETS && (id === 'budgets' || id === 'budget') ? addressIn(view)('overview') : /^#(?:view\/)?estimates(?:\/|$)/.test(hash) ? addressIn(view)('transactions') : hash === '#manage' ? '#settings' : null;
