import type {Label} from './language.tsx';
import {words} from './wording.ts';

type Screen = {id: string; label: Label; icon: string};
/** The four tabs. The icons are solid shapes drawn for this app. */
export const tabs: readonly Screen[] = [
  {id: 'overview', label: ['Overview', 'ภาพรวม'],
    icon: 'M5.5 12H8a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM10.75 4h2.5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM16 8.5h2.5a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H16a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z'},
  {id: 'transactions', label: ['Transactions', 'รายการ'],
    icon: 'M6 4.5a1.4 1.4 0 0 1 2.8 0V14h2a.8.8 0 0 1 .6 1.3l-3.4 4.2a.8.8 0 0 1-1.2 0l-3.4-4.2A.8.8 0 0 1 4 14h2zM15.2 19.5a1.4 1.4 0 0 0 2.8 0V10h2a.8.8 0 0 0 .6-1.3l-3.4-4.2a.8.8 0 0 0-1.2 0l-3.4 4.2a.8.8 0 0 0 .6 1.3h2z'},
  {id: 'budgets', label: ['Budgets', 'งบประมาณ'],
    icon: 'M10.5 5.1a8 8 0 1 0 8.4 8.4h-7.4a1 1 0 0 1-1-1zM13 3.1a8.2 8.2 0 0 1 7.9 7.9H14a1 1 0 0 1-1-1z'},
  {id: 'accounts', label: ['Accounts', 'บัญชี'],
    icon: 'M5 5.5h14A2.5 2.5 0 0 1 21.5 8v1.2h-19V8A2.5 2.5 0 0 1 5 5.5zM2.5 11.2h19V16a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 16zM14.8 14a.8.8 0 0 0 0 1.6h2.9a.8.8 0 0 0 0-1.6z'},
];
/** Screens opened from another one, with Back. Those without an address there go back to the tab they were opened from. */
export const pushed: Record<PushedId, {label: Label; back: string | null}> = {
  settings: {label: ['Settings', 'การตั้งค่า'], back: null},
  categories: {label: ['Categories', 'หมวดหมู่'], back: 'settings'},
  account: {label: words.account, back: 'accounts'},
  manage: {label: words.accounts, back: 'settings'},
  rates: {label: words.rates, back: 'settings'},
  estimates: {label: words.estimates, back: null},
  budget: {label: words.budget, back: 'budgets'},
};
export type PushedId = 'settings' | 'categories' | 'account' | 'manage' | 'rates' | 'estimates' | 'budget';
/** The view of another person: which of its screens, and in which of their accounts, or which category and month. */
export type ViewPlace = {screen: 'overview' | 'accounts' | 'transactions' | 'account' | 'budgets' | 'budget'; accountId?: string; categoryId?: string; month?: string};
export type Place = {hash: string; tab: string; pushed: PushedId | null; accountId?: string; categoryId?: string; /** YYYY-MM as it stands in the address, so it can be anything. */ month?: string; view?: ViewPlace};

const isPushed = (id: string): id is PushedId => Object.hasOwn(pushed, id);
const isTab = (id: string) => tabs.some(item => item.id === id);
/** Where an address leads. A pushed screen keeps the tab it was opened from. No address says whose accounts are viewed. */
export function placeFromHash(hash: string, from?: string): Place {
  const [id, next, last, end] = hash.slice(1).split('/'), tab = from ?? tabs[0].id;
  if (id === 'view') return {hash, tab, pushed: 'settings', view: viewPlace(next, last, end)};
  if (id === 'account') return next ? {hash, tab: 'accounts', pushed: 'account', accountId: next} : {hash, tab: 'accounts', pushed: null};
  if (id === 'budget') return next ? {hash, tab: 'budgets', pushed: 'budget', categoryId: next, month: last} : {hash, tab: 'budgets', pushed: null};
  if (id === 'budgets') return {hash, tab: 'budgets', pushed: null, month: next};
  return isPushed(id) ? {hash, tab: id === 'estimates' && from !== 'overview' ? 'transactions' : tab, pushed: id} : {hash, tab: isTab(id) ? id : tabs[0].id, pushed: null};
}
function viewPlace(screen?: string, item?: string, month?: string): ViewPlace {
  if (screen === 'account' && item) return {screen, accountId: item};
  if (screen === 'budget' && item) return {screen, categoryId: item, month};
  if (screen === 'budgets') return {screen, month: item};
  return {screen: screen === 'accounts' || screen === 'transactions' ? screen : 'overview'};
}
