import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mock, test} from 'node:test';
import {marksOf, writeWeight} from '../../apps/pwa/src/amount.ts';
import {averageOf, dealOf, isBehind, percentOf, priceFor, shareOf, totalFor} from '../../apps/pwa/src/gold.ts';
import type {Account, Rate, Transaction} from '../../apps/pwa/src/records.ts';
import {averageCost} from '../../services/api/gold.ts';
import {goldTraders, priceIn} from '../../services/api/gold-price.ts';

const marks = marksOf(new Intl.NumberFormat('en-US').formatToParts(12_345.6)), comma = marksOf(new Intl.NumberFormat('de-DE').formatToParts(12_345.6));
/** Weights in thousandths of a baht of gold, below zero for a sale, and money in satang. */
const after = (...movements: [weight: number, money: number][]) => {const {weight, cost, profits} = averageCost(movements.map(([weight, money], at) => ({id: String(at), weight, money}))); return [weight, cost, ...profits.values()]};

test('a purchase adds what was paid, and a sale takes its share of the cost away', () => {
  assert.deepEqual(after(), [0, 0]);
  assert.deepEqual(after([2_000, 10_000_000], [1_000, 5_600_000]), [3_000, 15_600_000]);
  assert.deepEqual(after([2_000, 10_000_000], [1_000, 5_600_000], [-1_000, 5_760_000]), [2_000, 10_400_000, 560_000]);
  // The average does not move with a sale, whatever it brought, but with the next purchase.
  assert.deepEqual(after([1_000, 5_000_000], [-500, 1_000_000], [500, 4_000_000], [-500, 3_250_000]), [500, 3_250_000, -1_500_000, 0]);
  // What was a gift cost nothing.
  assert.deepEqual(after([1_000, 0], [-250, 1_500_000]), [750, 0, 1_500_000]);
});
test('a share is rounded to satang once, half up, and all that is sold leaves no cost', () => {
  assert.deepEqual(after([3_000, 1_000], [-1_000, 0], [-1_000, 0], [-1_000, 0]), [0, 0, -333, -334, -333]);
  assert.deepEqual(after([2_000, 1], [-1_000, 0]), [1_000, 0, -1]);
  // Larger than a number can hold exactly on the way.
  assert.deepEqual(after([999_999_999_999, 999_999_999_999], [-333_333_333_333, 333_333_333_333]), [666_666_666_666, 666_666_666_666, 0]);
  // The sheet says the same before it is saved as the API does after it.
  let seed = 7;
  const next = (most: number) => {seed = seed * 48_271 % 2_147_483_647; return 1 + seed % most};
  for (let round = 0; round < 2_000; round++) {
    const weight = next(90_000), cost = next(900_000_000), sold = next(weight), [left, rest, profit] = after([weight, cost], [-sold, 0]);
    assert.deepEqual([left, rest, profit], [weight - sold, cost - shareOf({weight, cost}, sold), 0 - shareOf({weight, cost}, sold)]);
    if (sold === weight) assert.equal(rest, 0);
  }
});
test('averages, totals in whole baht and percent', () => {
  assert.deepEqual([averageOf({weight: 3_000, cost: 15_600_000}), averageOf({weight: 250, cost: 1_445_000}), averageOf({weight: 1_000, cost: 0}), averageOf({weight: 0, cost: 0})], [5_200_000, 5_780_000, 0, null]);
  assert.deepEqual([totalFor(1_000, 5_780_000), totalFor(250, 5_780_000), totalFor(333, 5_780_000), totalFor(1, 5_780_000)], [5_780_000, 1_445_000, 1_924_700, 5_800]);
  assert.deepEqual([percentOf(1_680_000, 15_600_000), percentOf(-1, 1_000), percentOf(5, 0)], [10.8, 0.1, null]);
});
test('a weight has no zeros at its end, and always says that it is gold', () => {
  assert.deepEqual([1_000, 250, 1_500, 3_000, 0, 1, 1_234_050, 10].map(units => writeWeight(units, marks)), ['1', '0.25', '1.5', '3', '0', '0.001', '1,234.05', '0.01']);
  assert.equal(writeWeight(1_500, comma), '1,5');
  const words = readFileSync(new URL('../../apps/pwa/src/wording.ts', import.meta.url), 'utf8');
  for (const label of [String.raw`goldWeight: ['{weight}\u00a0baht\u00a0gold', '{weight}\u00a0บาท\u2060ทอง']`, "goldSpoken: ['{weight} baht of gold', 'ทองคำ {weight} บาท']", "notEnoughGold: ['Not enough gold on that day.', 'ทองไม่พอในวันนั้น']"]) assert.ok(words.includes(label), label);
  // Nothing that is shown has the code.
  assert.doesNotMatch(words, /GLD/);
});
test('a transaction is told for gold by its accounts', () => {
  const accounts = [{accountId: 'gold', currency: 'GLD'}, {accountId: 'bank', currency: 'THB'}] as Account[], of = (kind: string, entries: [string, number][], bahtAmount: number | null = null) =>
    dealOf({kind, bahtAmount, entries: entries.map(([accountId, amount], at) => ({lineNo: at + 1, accountId, amount}))} as Transaction, id => accounts.find(({accountId}) => accountId === id));
  assert.deepEqual(of('transfer', [['bank', -500], ['gold', 10]]), {mode: 'buy', goldId: 'gold', weight: 10, money: 500, moneyId: 'bank'});
  assert.deepEqual(of('transfer', [['gold', -10], ['bank', 600]]), {mode: 'sell', goldId: 'gold', weight: 10, money: 600, moneyId: 'bank'});
  assert.deepEqual(of('opening', [['gold', 10]], 500), {mode: 'own', goldId: 'gold', weight: 10, money: 500, moneyId: null});
  for (const entry of [of('opening', [['bank', 10]]), of('expense', [['bank', -10]], 10), of('transfer', [['bank', -10], ['elsewhere', 10]]), of('transfer', [['elsewhere', 10]])]) assert.equal(entry, null);
});
test('the price that is filled in is what the shops ask, or what they pay, of a day that is not long ago', () => {
  const rate = (rateOn: string, bahtAmount: number, sellingAmount: number | null = null) => ({currency: 'GLD', rateOn, bahtAmount, sellingAmount, removedAt: null}) as Rate, rates = [rate('2026-12-30', 5_700_000, 5_720_000), rate('2027-01-01', 5_760_000)];
  const at = (day: string, mode: 'buy' | 'sell') => priceFor(rates, day, mode)?.amount ?? null;
  assert.deepEqual([at('2026-12-31', 'buy'), at('2026-12-31', 'sell'), at('2027-01-01', 'buy'), at('2027-01-08', 'sell'), at('2027-01-09', 'sell'), at('2026-12-29', 'buy')], [5_720_000, 5_700_000, 5_760_000, 5_760_000, null, null]);
  const account = (more: Partial<Account>) => [{currency: 'GLD', balance: 1_500, bahtValue: 8_640_000, rateOn: '2027-01-01', ...more} as Account];
  assert.deepEqual([{}, {bahtValue: 8_600_000}, {rateOn: '2026-12-30'}, {bahtValue: null, rateOn: null}, {balance: 0, bahtValue: null, rateOn: null}, {rateOn: '2027-01-02'}].map(more => isBehind(account(more), rates[1])), [false, true, true, true, false, false]);
});

/* ---------- What the association answers ---------- */

const NOON = Date.parse('2027-01-01T05:00:00Z'), answer = {goldPriceID: 89_500, asTime: '2027-01-01T09:01:00', seq: 1, bL_BuyPrice: 57_600, bL_SellPrice: 57_800, oM965_BuyPrice: 56_440.68, oM965_SellPrice: 58_600, goldSpot: 3_578, bahtPerUSD: 34.11};
test('the latest price is that of a bar, of its day in Bangkok', () => {
  assert.deepEqual(priceIn(answer, NOON), {on: '2027-01-01', buying: 5_760_000, selling: 5_780_000});
  assert.deepEqual(priceIn({...answer, bL_SellPrice: 57_600, asTime: '2026-12-18T17:22:05.123'}, NOON), {on: '2026-12-18', buying: 5_760_000, selling: 5_760_000});
  assert.equal(priceIn({...answer, bL_BuyPrice: 10_000}, NOON)?.buying, 1_000_000);
  // It is the next day there already.
  assert.equal(priceIn({...answer, asTime: '2027-01-02T00:05:00'}, Date.parse('2027-01-01T17:10:00Z'))?.on, '2027-01-02');
});
test('anything odd about the answer leaves no price', () => {
  const wrong = [null, undefined, [], 'x', 1, {}, ...[{asTime: undefined}, {asTime: '2027-01-02T00:05:00'}, {asTime: '2026-12-17T09:00:00'}, {asTime: '2027-01-01'}, {asTime: '2027-02-30T09:00:00'}, {asTime: '2027-01-01T09:01:00Z'}, {asTime: 1}, {bL_BuyPrice: '57600'}, {bL_BuyPrice: 0}, {bL_BuyPrice: -1}, {bL_BuyPrice: null}, {bL_BuyPrice: 9_999}, {bL_BuyPrice: 9_999.99, bL_SellPrice: 12_000}, {bL_BuyPrice: Number.NaN}, {bL_BuyPrice: 1e12, bL_SellPrice: 1e12}, {bL_SellPrice: 57_599}, {bL_SellPrice: undefined}, {bL_SellPrice: Number.POSITIVE_INFINITY}].map(more => ({...answer, ...more}))];
  for (const item of wrong) assert.equal(priceIn(item, NOON), null, JSON.stringify(item));
});
test('the association is told nothing at all, and has four seconds', async () => {
  const timeout = mock.method(AbortSignal, 'timeout'), sent = mock.method(globalThis, 'fetch', async () => Response.json(answer));
  try {
    assert.deepEqual(await goldTraders(), answer);
    const [[address, options], ...more] = sent.mock.calls.map(({arguments: given}) => given as unknown as [string, {redirect: string}]);
    assert.deepEqual([address, Object.keys(options).sort(), options.redirect, more.length], ['https://www.goldtraders.or.th/api/GoldPrices/Latest', ['redirect', 'signal'], 'error', 0]);
    assert.deepEqual(timeout.mock.calls[0].arguments, [4_000]);
  } finally { mock.restoreAll(); }
});
