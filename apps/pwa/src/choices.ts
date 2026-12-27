import type {Account, Category, Merchant, Order} from './records.ts';

/* What a form starts with and what it offers. */

export const NO_ORDER: Order = {expense: [], income: []};
/** The categories as this person sorted them. Those they have not placed come after that, in the order everybody starts with. */
export function inOrder<T extends Pick<Category, 'categoryId' | 'kind' | 'sortOrder'>>(categories: readonly T[], order: Order, compareNames: (a: T, b: T) => number): T[] {
  const place = ({kind, categoryId}: T) => {const at = order[kind].indexOf(categoryId); return at < 0 ? order[kind].length : at};
  return [...categories].sort((a, b) => place(a) - place(b) || a.sortOrder - b.sortOrder || compareNames(a, b));
}
/** How many categories stand on the form itself. One more is shown rather than hidden behind "More". */
export const CHIPS = 5;
export const splits = (count: number): boolean => count > CHIPS + 1;

/** The account that a new entry starts with: the one it was opened from, the default, or the first, which was used last. */
export const startAccount = (open: readonly Pick<Account, 'accountId'>[], from: string | undefined, preferred: string | null): string =>
  [from, preferred].find(id => id && open.some(({accountId}) => accountId === id)) ?? open[0]?.accountId ?? '';

/* ---------- Merchants: names that the person wrote before ---------- */

const key = (name: string) => name.normalize('NFC').toLowerCase();
export const sameName = (a: string, b: string): boolean => key(a) === key(b);
/** The list with what was typed since, the latest last. That is all a device without a connection knows of them. */
export function withTyped(list: readonly Merchant[], typed: readonly {name: string; categoryId: string; on: string}[]): Merchant[] {
  const all = new Map(list.map(item => [key(item.name), item]));
  for (const {name, categoryId, on} of typed) {
    const known = all.get(key(name)), before = known?.categories.find(item => item.categoryId === categoryId)?.count ?? 0;
    all.set(key(name), {name, lastOn: known && known.lastOn > on ? known.lastOn : on, count: (known?.count ?? 0) + 1, categories: [...known?.categories.filter(item => item.categoryId !== categoryId) ?? [], {categoryId, count: before + 1}]});
  }
  return [...all.values()];
}
const OFTEN = 6, FOUND = 20;
/** Those written most often in the last year, for one category or for all of them. */
export function oftenUsed(list: readonly Merchant[], categoryId?: string): string[] {
  const count = (item: Merchant) => categoryId === undefined ? item.count : item.categories.find(each => each.categoryId === categoryId)?.count ?? 0;
  return list.filter(item => count(item) > 0).sort((a, b) => count(b) - count(a) || b.lastOn.localeCompare(a.lastOn) || a.name.localeCompare(b.name)).slice(0, OFTEN).map(({name}) => name);
}
/** Those with the text anywhere in their name, the ones that begin with it first. */
export function matching(list: readonly Merchant[], text: string): string[] {
  const wanted = key(text), starts = ({name}: Merchant) => Number(key(name).startsWith(wanted));
  return list.filter(({name}) => key(name).includes(wanted)).sort((a, b) => starts(b) - starts(a) || b.count - a.count || a.name.localeCompare(b.name)).slice(0, FOUND).map(({name}) => name);
}
