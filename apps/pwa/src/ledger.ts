import {monthOf} from './months.ts';
import type {Transaction, TransactionPage} from './records.ts';

/* The list of transactions as it is known here: the pages that were loaded, with the changes made since. */

/**
 * A category and a month go together: what was spent or paid in it. `from` and `to` are the first and the last day of any other
 * list. A search is not among them: only the API knows what one finds.
 */
export type Filter = {accountId?: string; show?: 'deleted'; from?: string; to?: string; categoryId?: string; month?: string};
/** `changed` are records saved or found changed after the pages were asked for, numbered in the order they came. */
export type Loaded = {rows: Transaction[]; next: string | null; changed: {record: Transaction; at: number}[]};

/** Whether a list that is narrowed down this way has it. */
export const belongs = ({voidedAt, entries, categoryId: category, occurredOn}: Transaction, {accountId, show, from, to, categoryId, month}: Filter): boolean =>
  (voidedAt !== null) === (show === 'deleted') && (!accountId || entries.some(entry => entry.accountId === accountId))
  && (!categoryId || category === categoryId) && (!month || monthOf(occurredOn) === month) && (!from || occurredOn >= from) && (!to || occurredOn <= to);
/** By the day on which the money moved, or another one that they have, the latest first. Those of one day keep the order they had. */
export function inDays(transactions: readonly Transaction[], dayOf = ({occurredOn}: Transaction) => occurredOn): [day: string, inDay: Transaction[]][] {
  const days = new Map<string, Transaction[]>();
  for (const item of transactions) {const day = dayOf(item), known = days.get(day); if (known) known.push(item); else days.set(day, [item])}
  return [...days].sort(([a], [b]) => b.localeCompare(a));
}
/**
 * What came in on a day less what went out, in baht. Money that only moved, as in a transfer, is neither. Null where there is
 * nothing to add up, or where nobody knows what something is worth.
 */
export function dayTotal(inDay: readonly Transaction[]): number | null {
  const counted = inDay.filter(({kind, voidedAt}) => !voidedAt && (kind === 'expense' || kind === 'refund' || kind === 'income'));
  return counted.length ? counted.reduce<number | null>((sum, {kind, bahtAmount}) => sum === null || bahtAmount === null ? null : sum + (kind === 'expense' ? -bahtAmount : bahtAmount), 0) : null;
}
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
/** One that is gone, whatever page it is on. */
export const without = ({rows, next, changed}: Loaded, transactionId: string): Loaded => ({rows: rows.filter(record => record.transactionId !== transactionId), next, changed: changed.filter(({record}) => record.transactionId !== transactionId)});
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
