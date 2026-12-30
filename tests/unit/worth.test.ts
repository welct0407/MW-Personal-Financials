import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {Account} from '../../apps/pwa/src/records.ts';
import {type FromLoans, partsOf, roundedApart, totalOf} from '../../apps/pwa/src/worth.ts';
import {netWorthOf} from '../../services/api/reads.ts';

let last = 0;
const has = (currency: string, balance: number, more: Partial<Account> = {}) => ({accountId: String(++last), name: 'x', accountType: 'bank', ownerUserId: 'u', currency, archivedAt: null, version: 1, balance, bahtValue: currency === 'THB' ? balance : null, rateOn: null, ...more}) as Account & {balance: number; bahtValue: number | null; rateOn: string | null};
const nothing = {status: 'none'} as const, gone = {status: 'missing'} as const;
const ok = (unsettled: number): FromLoans => ({profit: {status: 'ok', unsettled}, owed: nothing}), none: FromLoans = {profit: nothing, owed: nothing}, missing: FromLoans = {profit: gone, owed: nothing};
const owes = (amount: number, profit: FromLoans['profit'] = nothing): FromLoans => ({profit, owed: {status: 'ok', amount}});

test('the loan profit is part of the exact sum, below zero too, and only when it is known', () => {
  const worth = {total: 100_020, rateOn: null, withoutRate: []};
  // 1,000.20 and 0.40 are 1,000.60. Rounded one by one they would come to 1,000.
  assert.deepEqual([totalOf(worth, ok(40)), totalOf(worth, ok(-200_000)), totalOf(worth, none), totalOf(worth, missing), totalOf(worth, {profit: {status: 'loading'}, owed: nothing})], [100_060, -99_980, 100_020, 100_020, 100_020]);
  assert.deepEqual([totalOf({...worth, total: null}, ok(1)), totalOf({...worth, total: Number.MAX_SAFE_INTEGER}, ok(1)), totalOf({...worth, total: Number.MAX_SAFE_INTEGER}, ok(-1))], [null, null, Number.MAX_SAFE_INTEGER - 1]);
});
test('what the loan business owes counts like the profit, with it and without it', () => {
  const worth = {total: 100_020, rateOn: null, withoutRate: []}, most = {...worth, total: Number.MAX_SAFE_INTEGER};
  assert.deepEqual([totalOf(worth, owes(40)), totalOf(worth, owes(40, {status: 'ok', unsettled: -200_000})), totalOf(worth, owes(40, gone)), totalOf(worth, {profit: {status: 'ok', unsettled: 7}, owed: gone})], [100_060, -99_940, 100_060, 100_027]);
  // Only the sum of all has to be exact, whatever it comes to on the way.
  assert.deepEqual([totalOf(most, owes(1)), totalOf(most, owes(5, {status: 'ok', unsettled: -5})), totalOf(most, {profit: {status: 'ok', unsettled: 5}, owed: gone})], [null, Number.MAX_SAFE_INTEGER, null]);
});
test('every account that counts has a line, and one of unknown value says that it does not count', () => {
  const [bank, yen, dollars, empty, old, gone] = [has('THB', 100_050), has('JPY', 45_300, {bahtValue: 1_064_550, rateOn: '2026-12-20'}), has('USD', 12_000), has('EUR', 0), has('THB', 25, {archivedAt: 'then'}), has('THB', 0, {archivedAt: 'then'})];
  const accounts = [bank, yen, dollars, empty, old, gone], worth = netWorthOf(accounts), parts = partsOf(accounts, worth);
  assert.deepEqual(parts.map(({account, baht}) => [account.accountId, baht]), [[bank.accountId, 100_050], [yen.accountId, 1_064_550], [dollars.accountId, null], [empty.accountId, 0], [old.accountId, 25]]);
  assert.equal(parts.reduce((sum, {baht}) => sum + (baht ?? 0), 0), worth.total);
});
test('it is said when the lines as shown do not add up to the total as shown', () => {
  const apart = (balances: number[], loans: FromLoans = none) => {const accounts = balances.map(balance => has('THB', balance)), worth = netWorthOf(accounts); return roundedApart(partsOf(accounts, worth), loans, totalOf(worth, loans))};
  // 1,000.50 and 2,000.50: the lines say 1,001 and 2,001, the total 3,001.
  assert.deepEqual([apart([100_050, 200_050]), apart([100_050, 200_000]), apart([]), apart([-150, 100])], [true, false, false, false]);
  // The loan profit is a line, too.
  assert.deepEqual([apart([100_050], ok(50)), apart([100_050], ok(100)), apart([100_050], missing), apart([-50, 100], ok(-50))], [true, false, false, true]);
  assert.deepEqual([apart([100_050], owes(50)), apart([100_050], owes(100)), apart([], owes(50, {status: 'ok', unsettled: 50}))], [true, false, true]);
  assert.equal(roundedApart([], ok(50), null), false);
});
