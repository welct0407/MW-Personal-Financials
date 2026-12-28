import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {Account} from '../../apps/pwa/src/records.ts';
import {type LoanProfit, partsOf, roundedApart, totalOf} from '../../apps/pwa/src/worth.ts';
import {netWorthOf} from '../../services/api/reads.ts';

let last = 0;
const has = (currency: string, balance: number, more: Partial<Account> = {}) => ({accountId: String(++last), name: 'x', accountType: 'bank', ownerUserId: 'u', currency, archivedAt: null, version: 1, balance, bahtValue: currency === 'THB' ? balance : null, rateOn: null, ...more}) as Account & {balance: number; bahtValue: number | null; rateOn: string | null};
const ok = (unsettled: number): LoanProfit => ({status: 'ok', unsettled}), none: LoanProfit = {status: 'none'}, missing: LoanProfit = {status: 'missing'};

test('the loan profit is part of the exact sum, below zero too, and only when it is known', () => {
  const worth = {total: 100_020, rateOn: null, withoutRate: []};
  // 1,000.20 and 0.40 are 1,000.60. Rounded one by one they would come to 1,000.
  assert.deepEqual([totalOf(worth, ok(40)), totalOf(worth, ok(-200_000)), totalOf(worth, none), totalOf(worth, missing), totalOf(worth, {status: 'loading'})], [100_060, -99_980, 100_020, 100_020, 100_020]);
  assert.deepEqual([totalOf({...worth, total: null}, ok(1)), totalOf({...worth, total: Number.MAX_SAFE_INTEGER}, ok(1)), totalOf({...worth, total: Number.MAX_SAFE_INTEGER}, ok(-1))], [null, null, Number.MAX_SAFE_INTEGER - 1]);
});
test('every account that counts has a line, and one of unknown value says that it does not count', () => {
  const [bank, yen, dollars, empty, old, gone] = [has('THB', 100_050), has('JPY', 45_300, {bahtValue: 1_064_550, rateOn: '2026-12-20'}), has('USD', 12_000), has('EUR', 0), has('THB', 25, {archivedAt: 'then'}), has('THB', 0, {archivedAt: 'then'})];
  const accounts = [bank, yen, dollars, empty, old, gone], worth = netWorthOf(accounts), parts = partsOf(accounts, worth);
  assert.deepEqual(parts.map(({account, baht}) => [account.accountId, baht]), [[bank.accountId, 100_050], [yen.accountId, 1_064_550], [dollars.accountId, null], [empty.accountId, 0], [old.accountId, 25]]);
  assert.equal(parts.reduce((sum, {baht}) => sum + (baht ?? 0), 0), worth.total);
});
test('it is said when the lines as shown do not add up to the total as shown', () => {
  const apart = (balances: number[], profit: LoanProfit = none) => {const accounts = balances.map(balance => has('THB', balance)), worth = netWorthOf(accounts); return roundedApart(partsOf(accounts, worth), profit, totalOf(worth, profit))};
  // 1,000.50 and 2,000.50: the lines say 1,001 and 2,001, the total 3,001.
  assert.deepEqual([apart([100_050, 200_050]), apart([100_050, 200_000]), apart([]), apart([-150, 100])], [true, false, false, false]);
  // The loan profit is a line, too.
  assert.deepEqual([apart([100_050], ok(50)), apart([100_050], ok(100)), apart([100_050], missing), apart([-50, 100], ok(-50))], [true, false, false, true]);
  assert.equal(roundedApart([], ok(50), null), false);
});
