import assert from 'node:assert/strict';
import {test} from 'node:test';
import {shownUnits} from '../../apps/pwa/src/amount.ts';
import {netWorthOf} from '../../services/api/reads.ts';

let last = 0;
/** An account as the API reads it. Baht is its own value. */
const has = (currency: string, balance: number, bahtValue: number | null = balance, rateOn: string | null = null) => ({accountId: String(++last), currency, balance, bahtValue, rateOn});

test('what the accounts come to is one exact sum, rounded once', () => {
  const dollars = has('USD', 12_000, null), accounts = [has('THB', 100_050), has('THB', 200_050), has('THB', -50_000), has('JPY', 45_300, 1_064_550, '2026-12-20'), dollars, has('EUR', 0, null)];
  assert.deepEqual(netWorthOf(accounts), {total: 1_314_650, rateOn: '2026-12-20', withoutRate: [dollars.accountId]});
  // The rows say 1,001 and 2,001; together it is 3,001.00.
  assert.deepEqual([shownUnits(100_050, 'THB'), shownUnits(200_050, 'THB'), shownUnits(netWorthOf(accounts.slice(0, 2)).total ?? 0, 'THB')], [100_100, 200_100, 300_100]);
  const {total} = netWorthOf([has('THB', 100), has('THB', -150)]);
  assert.deepEqual([total, shownUnits(total ?? 0, 'THB')], [-50, -100]);
  assert.deepEqual(netWorthOf([]), {total: 0, rateOn: null, withoutRate: []});
});
test('the oldest rate that counts is named, not that of an account with nothing in it or of unknown value', () => {
  const huge = has('KRW', 999_999_999_999, null, '2001-01-01');
  assert.deepEqual(netWorthOf([has('USD', 1, 36, '2026-12-28'), has('JPY', -10, -235, '2026-12-05'), has('EUR', 0, 0, '2020-01-01'), huge]), {total: -199, rateOn: '2026-12-05', withoutRate: [huge.accountId]});
});
test('a sum that the app cannot hold exactly is none', () => {
  const most = Number.MAX_SAFE_INTEGER;
  assert.equal(netWorthOf([has('THB', most), has('THB', 1)]).total, null);
  assert.equal(netWorthOf([has('THB', -most), has('THB', -1)]).total, null);
  // On the way it may be larger.
  assert.equal(netWorthOf([has('THB', most), has('THB', most), has('THB', -most)]).total, most);
});
