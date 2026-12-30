import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {Transaction} from '../../apps/pwa/src/records.ts';
import {dayTotal, extended, inDays, type Loaded, refreshed, shown} from '../../apps/pwa/src/ledger.ts';

const make = (id: string, day: number, more: Partial<Transaction> = {}) => ({transactionId: id, occurredOn: `2026-01-${String(day).padStart(2, '0')}`, createdAt: '2026-02-01T00:00:00.000Z', version: 1, voidedAt: null, isEstimate: false, entries: [{lineNo: 1, accountId: 'x', amount: -1}], ...more}) as Transaction;
const ids = (loaded: Loaded, filter = {}) => shown(loaded, filter).map(item => `${item.transactionId}${item.version}`).join(' ');
const page = (transactions: Transaction[], nextCursor: string | null = null) => ({transactions, nextCursor});
const changed = (...records: Transaction[]) => records.map((record, at) => ({record, at: at + 1}));

test('a change appears in its place, moves or goes, without loading anything', () => {
  const loaded = refreshed(null, page([make('c', 9), make('b', 5), make('a', 1)]), 0, {});
  assert.equal(ids({...loaded, changed: changed(make('d', 7))}), 'c1 d1 b1 a1');
  assert.equal(ids({...loaded, changed: changed(make('a', 20, {version: 2}))}), 'a2 c1 b1');
  assert.equal(ids({...loaded, changed: changed(make('b', 5, {version: 2, voidedAt: 'now'}))}), 'c1 a1');
  // The same day: the one entered last comes first.
  assert.equal(ids({...loaded, changed: changed(make('0', 5, {createdAt: '2026-02-02T00:00:00.000Z'}))}), 'c1 01 b1 a1');
});
test('the days come one after the other, the latest first, and what is of one day keeps its order', () => {
  const days = (...items: Transaction[]) => inDays(items).map(([day, inDay]) => `${day.slice(-2)}: ${inDay.map(({transactionId}) => transactionId).join(' ')}`);
  assert.deepEqual(days(make('a', 5), make('b', 12), make('c', 5), make('d', 9), make('e', 12)), ['12: b e', '09: d', '05: a c']);
  assert.deepEqual(days(), []);
});
test('a day comes to what came in less what went out, in baht, and says nothing where that is not known', () => {
  const of = (kind: Transaction['kind'], bahtAmount: number | null, more: Partial<Transaction> = {}) => make(`${kind}${bahtAmount}`, 5, {kind, bahtAmount, ...more});
  assert.equal(dayTotal([of('income', 100_000), of('expense', 30_000), of('refund', 5_000), of('transfer', null), of('opening', null), of('adjustment', null)]), 75_000);
  assert.deepEqual([dayTotal([of('expense', 30_000)]), dayTotal([of('expense', 5_000), of('refund', 5_000)])], [-30_000, 0]);
  assert.deepEqual([dayTotal([]), dayTotal([of('transfer', null)]), dayTotal([of('expense', 5_000), of('income', null)]), dayTotal([of('income', null), of('expense', 5_000)]), dayTotal([of('expense', 5_000, {voidedAt: 'now'})])], [null, null, null, null, null]);
});
test('each list keeps only what belongs in it', () => {
  const loaded = {rows: [], next: null, changed: changed(make('a', 1, {voidedAt: 'now'}), make('b', 2, {isEstimate: true}), make('c', 3, {entries: [{lineNo: 1, accountId: 'y', amount: 1}]}))};
  // One that an earlier version marked as an estimate is like any other.
  assert.deepEqual([ids(loaded), ids(loaded, {show: 'deleted'}), ids(loaded, {accountId: 'y'})], ['c1 b1', 'a1', 'c1']);
});
test('a period has its first and its last day, with an account or the deleted ones too, and a change of the day moves in and out of it', () => {
  const all = [make('a', 1), make('b', 5), make('c', 9, {voidedAt: 'now'}), make('d', 9), make('e', 10)], loaded = {rows: [], next: null, changed: changed(...all)};
  assert.deepEqual([{from: '2026-01-05', to: '2026-01-09'}, {from: '2026-01-09'}, {to: '2026-01-05'}, {from: '2026-01-05', to: '2026-01-09', show: 'deleted'} as const, {from: '2026-01-05', to: '2026-01-09', accountId: 'y'}].map(filter => ids(loaded, filter)), ['d1 b1', 'e1 d1', 'b1 a1', 'c1', '']);
  assert.equal(ids({...loaded, changed: changed(...all, make('a', 7, {version: 2}), make('b', 20, {version: 2}))}, {from: '2026-01-05', to: '2026-01-09'}), 'd1 a2');
});
test('the entries behind the figure of a category in a month are all that are in it, and nothing else', () => {
  const wanted = {categoryId: 'food', month: '2026-01'}, all = [make('a', 1, {kind: 'expense', categoryId: 'food'}), make('b', 31, {kind: 'refund', categoryId: 'food'}), make('c', 5, {kind: 'expense', categoryId: 'pets'}), make('d', 5, {kind: 'transfer', categoryId: null}),
    make('e', 5, {kind: 'expense', categoryId: 'food', voidedAt: 'now'}), make('f', 1, {kind: 'expense', categoryId: 'food', occurredOn: '2026-02-01'}), make('g', 1, {kind: 'expense', categoryId: 'food', occurredOn: '2025-12-31'})];
  assert.equal(ids({rows: [], next: null, changed: changed(...all)}, wanted), 'b1 a1');
  // Moved to another month or category, one that was there is gone.
  const loaded = refreshed(null, page([make('b', 31, {kind: 'refund', categoryId: 'food'}), make('a', 1, {kind: 'expense', categoryId: 'food'})]), 0, wanted);
  assert.equal(ids({...loaded, changed: changed(make('a', 1, {kind: 'expense', categoryId: 'food', version: 2, occurredOn: '2026-02-01'}), make('b', 31, {kind: 'refund', categoryId: 'pets', version: 2}))}, wanted), '');
});
test('a change below what was loaded waits for its page', () => {
  const loaded = {...refreshed(null, page([make('c', 9), make('b', 5)], 'more'), 0, {}), changed: changed(make('a', 1), make('d', 7))};
  assert.equal(ids(loaded), 'c1 d1 b1');
  assert.equal(ids(extended(loaded, page([make('a', 1), make('0', 1)]))), 'c1 d1 b1 a1 01');
});
test('an older answer never undoes a change', () => {
  const before = {rows: [make('a', 1)], next: null, changed: changed(make('a', 1, {version: 2, voidedAt: 'now'}), make('b', 2))};
  // Asked for before both changes, it still has the old row and lacks the new one.
  assert.equal(ids(refreshed(before, page([make('a', 1)]), 0, {})), 'b1');
  assert.equal(ids(extended(before, page([make('a', 1)]))), 'b1');
  // Asked for after both, it is right: b was deleted elsewhere.
  assert.equal(ids(refreshed(before, page([make('a', 1, {version: 3})]), 2, {})), 'a3');
});
test('loading the first page again keeps the pages below it', () => {
  const both = extended(refreshed(null, page([make('d', 9), make('c', 7)], 'one'), 0, {}), page([make('b', 5), make('a', 1)], 'two'));
  const again = refreshed(both, page([make('e', 10), make('d', 9)], 'zero'), 0, {});
  assert.deepEqual([ids(again), again.next], ['e1 d1 c1 b1 a1', 'two']);
  // c is gone within the part that the page covers.
  const without = refreshed(both, page([make('d', 9), make('b', 5)], 'zero'), 0, {});
  assert.deepEqual([ids(without), without.next], ['d1 b1 a1', 'two']);
  assert.equal(ids(refreshed(both, page([make('d', 9)]), 0, {})), 'd1');
});
