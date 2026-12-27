import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {Transaction} from '../../apps/pwa/src/records.ts';
import {backTo, confirming, extended, type Kept, type Loaded, refreshed, shown, withKept} from '../../apps/pwa/src/ledger.ts';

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
test('each list keeps only what belongs in it', () => {
  const loaded = {rows: [], next: null, changed: changed(make('a', 1, {voidedAt: 'now'}), make('b', 2, {isEstimate: true}), make('c', 3, {entries: [{lineNo: 1, accountId: 'y', amount: 1}]}))};
  assert.deepEqual([ids(loaded), ids(loaded, {show: 'deleted'}), ids(loaded, {show: 'estimates'}), ids(loaded, {accountId: 'y'})], ['c1 b1', 'a1', 'b1', 'c1']);
});
test('the entries behind the figure of a category in a month are its expenses and refunds, and nothing else', () => {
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
test('an estimate that was dealt with keeps its place, whatever became of it', () => {
  const [a, b, c] = [make('a', 1), make('b', 5), make('c', 9)], kept = (place: Transaction, record: Transaction): [string, Kept] => [place.transactionId, {place, record, estimate: null, undo: null}];
  const listed = withKept([c, a], new Map([kept(b, make('b', 20, {version: 3})), kept(c, make('c', 9, {version: 2}))]));
  assert.deepEqual(listed.map(({place, record}) => [place.transactionId, record.version]), [['c', 2], ['b', 3], ['a', 1]]);
});
test('Undo says again what the estimate said, and nothing about who or when', () => {
  const details = {occurredOn: '2026-01-05', note: 'x', isEstimate: true}, bought = make('a', 5, {...details, kind: 'expense', categoryId: 'food', merchant: 'Shop', originalCurrency: 'JPY', originalAmount: 1_000, bahtAmount: 23_550, entries: [{lineNo: 1, accountId: 'card', amount: -23_550}]});
  assert.deepEqual(backTo(bought, 4), {operation: 'transaction.update', expectedVersion: 4, data: {transactionId: 'a', ...details, accountId: 'card', accountAmount: 23_550, categoryId: 'food', originalCurrency: 'JPY', originalAmount: 1_000, bahtAmount: 23_550, merchant: 'Shop'}});
  // Only an expense has a merchant.
  assert.equal('merchant' in backTo({...bought, kind: 'income', merchant: null}, 4).data, false);
  const sent = make('b', 5, {...details, kind: 'transfer', entries: [{lineNo: 1, accountId: 'yen', amount: -1_000}, {lineNo: 2, accountId: 'bank', amount: 23_550}]});
  assert.deepEqual(backTo(sent, 2).data, {transactionId: 'b', ...details, accountId: 'yen', accountAmount: 1_000, toAccountId: 'bank', toAmount: 23_550});
  assert.deepEqual([confirming(bought), confirming(bought, false).data], [{operation: 'transaction.confirm', data: {transactionId: 'a', confirmed: true}, expectedVersion: 1}, {transactionId: 'a', confirmed: false}]);
});
