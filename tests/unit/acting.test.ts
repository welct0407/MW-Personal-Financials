import assert from 'node:assert/strict';
import {test} from 'node:test';
import {actingAs} from '../../apps/pwa/src/acting.ts';
import {type Data, withLoaded, withRecord} from '../../apps/pwa/src/data.ts';
import type {Changed, Command} from '../../apps/pwa/src/records.ts';

const command: Command = {requestId: 'r1', operation: 'transaction.create', data: {transactionId: 't1'}};
function api(answer: object = {viewing: {userId: 'sam'}}) {
  const calls: [path: string, body?: object][] = [];
  return {calls, call: async <T,>(path: string, sent?: object) => {calls.push(sent ? [path, sent] : [path]); return answer as T}};
}
test('looking at someone else is only reading, always about that person, and there is no way to send anything', async () => {
  const {calls, call} = api(), {read, search, post} = actingAs(call, 'sam', false);
  await read('/api/session');
  await read('/api/transactions?categoryId=c1&month=2026-12');
  // What is searched for is not in the address, and what is sent can only ever be a search.
  await search({search: 'Cafe', amount: '5'});
  assert.deepEqual(calls, [['/api/session?as=sam'], ['/api/transactions?as=sam&categoryId=c1&month=2026-12'], ['/api/transactions/search?as=sam', {search: 'Cafe', amount: '5'}]]);
  assert.equal(post, null);
});
test('with full control every change says for whom, and that cannot be another one', async () => {
  const {calls, call} = api(), {post} = actingAs(call, 'sam', true);
  await post?.(command);
  assert.deepEqual(calls, [['/api/commands?for=sam', command]]);
});
test('an answer about anyone else, or about nobody, is no answer', async () => {
  for (const answer of [{viewing: {userId: 'alex'}, accounts: []}, {accounts: []}, null]) {
    const {read, search} = actingAs(api(answer as object).call, 'sam', true);
    await assert.rejects(read('/api/accounts'), {status: 0, code: 'no_answer'});
    await assert.rejects(search({search: 'a'}), {status: 0, code: 'no_answer'});
  }
});

const user = {userId: 'sam', displayName: 'Sam', email: '', defaultCurrency: 'THB', defaultAccountId: 'a1', language: 'en' as const, isSuper: false, version: 4};
const account = (accountId: string, more: object = {}) => ({accountId, name: accountId, accountType: 'bank' as const, currency: 'THB', ownerUserId: 'sam', archivedAt: null, version: 1, balance: 500, ...more});
const data: Data = {user, people: [], viewers: [], currencies: [], accounts: [account('a1')], categories: [], order: {expense: ['x', 'y'], income: ['z']}, netWorth: {total: 500, rateOn: null, withoutRate: []}};
test('a changed account of someone else does not come among these, and one of these keeps its balance', () => {
  assert.equal(withRecord(data, account('a2', {ownerUserId: 'alex'}) as Changed), data);
  const {balance, ...renamed} = account('a1', {name: 'New', version: 2});
  assert.deepEqual(withRecord(data, renamed as Changed).accounts, [{...renamed, balance}]);
});
test('changed settings of another person come with less than everything, and what is known stays', () => {
  assert.deepEqual(withRecord(data, {userId: 'sam', displayName: 'Sam', defaultCurrency: 'JPY', defaultAccountId: null, version: 5} as Changed).user, {...user, defaultCurrency: 'JPY', defaultAccountId: null, version: 5});
});
test('a new order takes the place of the one of its kind, and a slow answer from before does not bring that back', () => {
  const sorted = withRecord(data, {kind: 'expense', categoryIds: ['y', 'x']} as Changed);
  assert.deepEqual(sorted.order, {expense: ['y', 'x'], income: ['z']});
  assert.deepEqual([withLoaded(sorted, data, true).order.expense, withLoaded(sorted, data, false).order.expense], [['y', 'x'], ['x', 'y']]);
});
test('a slow answer never undoes a later change, but its balances count', () => {
  const later = withRecord(data, account('a1', {name: 'New', version: 2}) as Changed), {accounts: [now]} = withLoaded(later, {...data, accounts: [account('a1', {balance: 900})]}, false);
  assert.deepEqual([now.name, now.version, now.balance], ['New', 2, 900]);
});
