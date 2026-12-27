import {monthOf} from './months.ts';
import type {Change, Transaction, TransactionPage} from './records.ts';

/* The list of transactions as it is known here: the pages that were loaded, with the changes made since. */

/** A category and a month go together. They are about spending, so they leave out what the budgets of that month leave out. */
export type Filter = {accountId?: string; show?: 'deleted' | 'estimates'; categoryId?: string; month?: string};
/** `changed` are records saved or found changed after the pages were asked for, numbered in the order they came. */
export type Loaded = {rows: Transaction[]; next: string | null; changed: {record: Transaction; at: number}[]};

const belongs = ({voidedAt, isEstimate, entries, kind, categoryId: category, occurredOn}: Transaction, {accountId, show, categoryId, month}: Filter): boolean =>
  (voidedAt !== null) === (show === 'deleted') && (show !== 'estimates' || isEstimate) && (!accountId || entries.some(entry => entry.accountId === accountId))
  && (!categoryId || (category === categoryId && (kind === 'expense' || kind === 'refund'))) && (!month || monthOf(occurredOn) === month);
/** The order of the API: by day, then by when it was entered, the newest first. */
function compare(a: Transaction, b: Transaction): number {
  for (const [one, other] of [[a.occurredOn, b.occurredOn], [a.createdAt, b.createdAt], [a.transactionId, b.transactionId]]) if (one !== other) return one < other ? 1 : -1;
  return 0;
}
function latest(...lists: Transaction[][]): Transaction[] {
  const all = new Map<string, Transaction>();
  for (const record of lists.flat()) if (record.version >= (all.get(record.transactionId)?.version ?? 0)) all.set(record.transactionId, record);
  return [...all.values()];
}
/** What to show. A changed one further down than what was loaded waits for its page. */
export function shown({rows, next, changed}: Loaded, filter: Filter): Transaction[] {
  const last = next === null ? undefined : rows.at(-1);
  return latest(rows, changed.map(({record}) => record)).filter(record => belongs(record, filter) && (!last || compare(record, last) <= 0)).sort(compare);
}
export const extended = ({rows, changed}: Loaded, page: TransactionPage): Loaded => ({rows: latest(rows, page.transactions).sort(compare), next: page.nextCursor, changed});
/**
 * The first page, loaded again. It decides about its own part of the list; what was loaded below that stays. Changes that
 * came after it was asked for (numbered above `since`) are not in it yet.
 */
export function refreshed(known: Loaded | null, page: TransactionPage, since: number, filter: Filter): Loaded {
  const last = page.transactions.at(-1), below = known && last && page.nextCursor !== null
    ? shown({...known, changed: known.changed.filter(({at}) => at <= since)}, filter).filter(record => compare(record, last) > 0 && !page.transactions.some(item => item.transactionId === record.transactionId)) : [];
  return {rows: [...page.transactions, ...below], next: known && below.length ? known.next : page.nextCursor, changed: known?.changed.filter(({at}) => at > since) ?? []};
}

/**
 * An estimate that was opened or confirmed since the list of estimates came up. It keeps the place it had, whatever became
 * of it, so nothing moves while someone goes down a statement. `estimate` is how it was as an estimate, and `undo` takes
 * back what was done to it here; neither is there for what happened elsewhere.
 */
export type Kept = {place: Transaction; record: Transaction; estimate: Transaction | null; undo: Change | null};
export function withKept(items: readonly Transaction[], kept: ReadonlyMap<string, Kept>): Kept[] {
  const others = items.filter(item => !kept.has(item.transactionId)).map(record => ({place: record, record, estimate: null, undo: null}));
  return [...others, ...kept.values()].sort((a, b) => compare(a.place, b.place));
}
/** The change that makes a transaction say again what `before` said. */
export function backTo({transactionId, kind, occurredOn, merchant, note, entries: [line, second], isEstimate, categoryId, originalCurrency, originalAmount, bahtAmount}: Transaction, version: number): Change {
  return {operation: 'transaction.update', expectedVersion: version, data: {transactionId, occurredOn, accountId: line.accountId, note, accountAmount: Math.abs(line.amount), isEstimate,
    ...(kind === 'transfer' ? {toAccountId: second.accountId, toAmount: second.amount} : {categoryId, originalCurrency, originalAmount, bahtAmount}), ...(kind === 'expense' && {merchant})}};
}
export const confirming = ({transactionId, version}: Transaction, confirmed = true): Change => ({operation: 'transaction.confirm', data: {transactionId, confirmed}, expectedVersion: version});
