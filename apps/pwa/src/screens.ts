import type {Label} from './language.tsx';

type Screen = {id: string; label: Label; empty?: Label; icon: string};
/** The four tabs. One without a feature yet shows its empty text. The icons are solid shapes drawn for this app. */
export const tabs: readonly Screen[] = [
  {id: 'overview', label: ['Overview', 'ภาพรวม'], empty: ['Your net worth and this month’s spending will appear here.', 'มูลค่าทรัพย์สินสุทธิและรายจ่ายเดือนนี้จะแสดงที่นี่'],
    icon: 'M5.5 12H8a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM10.75 4h2.5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM16 8.5h2.5a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H16a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z'},
  {id: 'transactions', label: ['Transactions', 'รายการ'], empty: ['Income, expenses and transfers will appear here.', 'รายรับ รายจ่าย และการโอนจะแสดงที่นี่'],
    icon: 'M6 4.5a1.4 1.4 0 0 1 2.8 0V14h2a.8.8 0 0 1 .6 1.3l-3.4 4.2a.8.8 0 0 1-1.2 0l-3.4-4.2A.8.8 0 0 1 4 14h2zM15.2 19.5a1.4 1.4 0 0 0 2.8 0V10h2a.8.8 0 0 0 .6-1.3l-3.4-4.2a.8.8 0 0 0-1.2 0l-3.4 4.2a.8.8 0 0 0 .6 1.3h2z'},
  {id: 'budgets', label: ['Budgets', 'งบประมาณ'], empty: ['Monthly budgets by category will appear here.', 'งบประมาณรายเดือนตามหมวดหมู่จะแสดงที่นี่'],
    icon: 'M10.5 5.1a8 8 0 1 0 8.4 8.4h-7.4a1 1 0 0 1-1-1zM13 3.1a8.2 8.2 0 0 1 7.9 7.9H14a1 1 0 0 1-1-1z'},
  {id: 'accounts', label: ['Accounts', 'บัญชี'],
    icon: 'M5 5.5h14A2.5 2.5 0 0 1 21.5 8v1.2h-19V8A2.5 2.5 0 0 1 5 5.5zM2.5 11.2h19V16a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 16zM14.8 14a.8.8 0 0 0 0 1.6h2.9a.8.8 0 0 0 0-1.6z'},
];
/** Screens opened from another one, with Back. Settings goes back to the tab it was opened from. */
export const pushed: Record<PushedId, {label: Label; back: string | null}> = {
  settings: {label: ['Settings', 'การตั้งค่า'], back: null},
  categories: {label: ['Categories', 'หมวดหมู่'], back: 'settings'},
};
export type PushedId = 'settings' | 'categories';

const isPushed = (id: string): id is PushedId => Object.hasOwn(pushed, id);
export type Place = {tab: string; pushed: PushedId | null};
/** Where an address leads. A pushed screen keeps the tab it was opened from. */
export function placeFromHash(hash: string, tab = tabs[0].id): Place {
  const id = hash.slice(1);
  return isPushed(id) ? {tab, pushed: id} : {tab: tabs.find(item => item.id === id)?.id ?? tabs[0].id, pushed: null};
}
