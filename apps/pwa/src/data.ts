import {type Account, type Category, type Changed, type Currency, isWork, type NetWorth, type Order, type Person, type Rate, type User, type Viewer} from './records.ts';

/* What is known of one person's money, and how it takes in what comes later. */

export type Data = {user: User; people: Person[]; viewers: Viewer[]; currencies: Currency[]; accounts: Account[]; categories: Category[]; order: Order; netWorth: NetWorth};

/** Keeps the newer of two versions of each record, so a slow answer never undoes a later change. Records are never deleted. */
export const newer = <T extends {version: number}>(known: T, next: T): T => next.version >= known.version ? next : known;
export function merge<T extends {version: number}>(known: T[], next: T[], id: (item: T) => string): T[] {
  const all = new Map(known.map(item => [id(item), item]));
  for (const item of next) all.set(id(item), newer(all.get(id(item)) ?? item, item));
  return [...all.values()];
}
const accountId = (item: Account) => item.accountId, categoryId = (item: Category) => item.categoryId;
export const rateId = (item: Rate) => item.rateId;
/** The answer to a change has no balance, so the known one stays until the list is loaded again. */
export function withRecord(data: Data, record: Changed): Data {
  if ('categoryIds' in record) return {...data, order: {...data.order, [record.kind]: record.categoryIds}};
  if ('transactionId' in record || 'rateId' in record || 'budgetId' in record || 'works' in record || isWork(record)) return data;
  // Only the person's own accounts are in this list.
  if ('accountId' in record) return record.ownerUserId !== data.user.userId ? data : {...data, accounts: merge(data.accounts, [{...data.accounts.find(item => item.accountId === record.accountId), ...record}], accountId)};
  if ('categoryId' in record) return {...data, categories: merge(data.categories, [record], categoryId)};
  // Of someone else there is less than everything.
  return {...data, user: newer(data.user, {...data.user, ...record})};
}
/** Takes in everything that was loaded. Balances have no version: the ones that were loaded last count. */
export function withLoaded(known: Data | null, loaded: Data, /** An order has no version. One that was set here since this was asked for is the later one. */ keepOrder: boolean): Data {
  if (!known) return loaded;
  const counted = (item: Account): Account => {const now = loaded.accounts.find(each => each.accountId === item.accountId); return now ? {...item, balance: now.balance, bahtValue: now.bahtValue, rateOn: now.rateOn, lastUsedAt: now.lastUsedAt, hasOpening: now.hasOpening, cost: now.cost} : item};
  return {...loaded, order: keepOrder ? known.order : loaded.order, user: newer(known.user, loaded.user), accounts: merge(known.accounts, loaded.accounts, accountId).map(counted), categories: merge(known.categories, loaded.categories, categoryId)};
}
