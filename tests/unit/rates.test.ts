import assert from 'node:assert/strict';
import {test} from 'node:test';
import {convert} from '../../apps/pwa/src/amount.ts';
import {byCurrency, byRates, daysBetween, farFrom, isOld, type Known, likely, rateOf, rateOfDay, suggest, usualAmount} from '../../apps/pwa/src/rates.ts';
import type {Rate, RateHint} from '../../apps/pwa/src/records.ts';

let last = 0;
const rate = (currency: string, rateOn: string, currencyAmount: number, bahtAmount: number, more: Partial<Rate> = {}): Rate => ({rateId: String(++last), currency, rateOn, currencyAmount, bahtAmount, source: null, removedAt: null, version: 1, ...more});
const pair = (fromAmount: number, toAmount: number, occurredOn: string, isReal = true): RateHint => ({fromAmount, toAmount, occurredOn, isReal});
// 1,000 JPY = 235 THB and 100 USD = 3,625 THB.
const rates = [rate('JPY', '2026-12-01', 1_000, 23_500), rate('USD', '2026-12-01', 10_000, 362_500)];
const amount = (units: number, from: string, to: string, more: Partial<Known> = {}) => {const known = likely({from, to, day: '2026-12-05', rates, ...more}); return known && suggest(units, to, known)};
const chosen = (more: Partial<Known>) => {const known = likely({from: 'JPY', to: 'THB', day: '2026-12-15', rates, ...more}); return known && [known.source, known.on]};

test('a suggestion is rounded once, baht to whole baht and anything else to its smallest unit', () => {
  assert.deepEqual([amount(1_280, 'JPY', 'THB'), amount(999, 'JPY', 'THB'), amount(100_000, 'THB', 'JPY'), amount(5_000, 'USD', 'JPY'), amount(5_000, 'USD', 'THB'), amount(45_300, 'JPY', 'THB')], [30_100, 23_500, 4_255, 7_713, 181_300, 1_064_600]);
  // 100 JPY is 23.50 and goes up. 49.497 goes down: by way of 49.50 it would have become 50.
  assert.deepEqual([amount(100, 'JPY', 'THB'), amount(1_000, 'JPY', 'THB', {rates: [rate('JPY', '2026-12-01', 1_000_000, 4_949_700)]})], [2_400, 4_900]);
  // Less than half a baht is no amount to suggest, and nor is one that cannot be saved.
  assert.deepEqual([amount(2, 'JPY', 'THB'), amount(3, 'JPY', 'THB'), amount(999_999_999_999, 'JPY', 'THB'), amount(1, 'THB', 'JPY')], [null, 100, null, null]);
});
test('between two foreign currencies the baht in the middle is not rounded, however large the amounts are', () => {
  // 10 JPY is 2.35 baht, so 6.48 cents. By way of 2 baht it would be 5.52.
  assert.deepEqual([amount(10, 'JPY', 'USD'), amount(1_000, 'JPY', 'USD')], [6, 648]);
  const large = [rate('JPY', '2026-12-01', 999_999_999_999, 999_999_999_900), rate('USD', '2026-12-01', 999_999_999_997, 999_999_999_800)];
  assert.equal(amount(900_000_000_001, 'JPY', 'USD', {rates: large}), Number((2n * 900_000_000_001n * 999_999_999_900n * 999_999_999_997n + 999_999_999_999n * 999_999_999_800n) / (2n * 999_999_999_999n * 999_999_999_800n)));
  assert.equal(convert(7_050, 100, 100, 100), 7_100);
});
test('the rate of a day is the last one up to it that was not removed', () => {
  const list = [rate('JPY', '2026-12-01', 100, 100), rate('JPY', '2026-12-20', 100, 200), rate('JPY', '2026-12-10', 100, 300, {removedAt: '2026-12-11T00:00:00Z'}), rate('USD', '2026-12-14', 100, 400)];
  assert.deepEqual(['2026-11-30', '2026-12-01', '2026-12-15', '2026-12-20', '2026-12-25'].map(day => rateOf(list, 'JPY', day)?.bahtAmount), [undefined, 100, 100, 200, 200]);
  assert.equal(rateOf(list, 'EUR', '2026-12-25'), undefined);
});
test('two rates are as fresh as the older one, and both are needed', () => {
  const list = [rate('JPY', '2026-12-01', 1_000, 23_500), rate('USD', '2026-12-10', 10_000, 362_500)], of = (from: string, to: string, day = '2026-12-15') => {const found = byRates(list, from, to, day); return found && [found.on, ...found.rates.map(item => item.currency)]};
  assert.deepEqual([of('USD', 'JPY'), of('USD', 'THB'), of('THB', 'JPY')], [['2026-12-01', 'USD', 'JPY'], ['2026-12-10', 'USD'], ['2026-12-01', 'JPY']]);
  assert.deepEqual([of('USD', 'JPY', '2026-12-09'), of('USD', 'EUR'), of('USD', 'USD')], [null, null, null]);
});
test('a rate of up to 7 days before wins over an own exchange, however new that is', () => {
  const own = pair(1_000, 25_000, '2026-12-08');
  assert.deepEqual([chosen({day: '2026-12-08', own}), chosen({day: '2026-12-09', own})], [['rate', '2026-12-01'], ['exchange', '2026-12-08']]);
  assert.deepEqual([isOld('2026-12-01', '2026-12-08'), isOld('2026-12-01', '2026-12-09'), daysBetween('2026-02-27', '2026-03-02')], [false, true, 3]);
  // Of a cross both have to be that fresh.
  const mixed = [rate('JPY', '2026-12-01', 1_000, 23_500), rate('USD', '2026-12-09', 10_000, 362_500)], cross = {from: 'USD', to: 'JPY', rates: mixed, own: pair(100, 154, '2026-12-05')};
  assert.deepEqual([chosen({...cross, day: '2026-12-09'}), chosen({...cross, rates: [...mixed, rate('JPY', '2026-12-02', 1_000, 23_600)], day: '2026-12-09'})], [['exchange', '2026-12-05'], ['rate', '2026-12-02']]);
});
test('beside an old rate the newer one wins, and on the same day the real exchange', () => {
  const day = '2026-12-25', own = (on: string) => chosen({day, own: pair(1_000, 25_000, on)});
  assert.deepEqual([own('2026-12-22'), own('2026-12-01'), own('2026-11-20')], [['exchange', '2026-12-22'], ['exchange', '2026-12-01'], ['rate', '2026-12-01']]);
  assert.deepEqual([chosen({rates: [], own: pair(1_000, 25_000, '2026-12-02')}), chosen({rates: []}), chosen({day: '2026-11-30', own: null})], [['exchange', '2026-12-02'], null, null]);
});
test('an estimate or a mere valuation helps only where there is no rate', () => {
  const own = pair(1_000, 99_900, '2026-12-14', false);
  assert.deepEqual([chosen({own}), chosen({own, rates: []}), chosen({own, day: '2026-11-30'})], [['rate', '2026-12-01'], ['valued', '2026-12-14'], ['valued', '2026-12-14']]);
});
test('a transaction that is edited keeps its own proportion, and the exact amount it was saved with', () => {
  const entry = pair(999, 23_477, '2026-12-03'), own = pair(1_000, 99_900, '2026-12-14');
  assert.deepEqual(chosen({entry, own, day: '2026-12-02'}), ['entry', '2026-12-03']);
  // The amount as it was gives the satang back; another amount is suggested in whole baht.
  assert.deepEqual([amount(999, 'JPY', 'THB', {entry, own}), amount(1_998, 'JPY', 'THB', {entry, own})], [23_477, 47_000]);
});
test('a new rate starts with the amount used last for its currency, or a round one', () => {
  const list = [rate('JPY', '2026-12-01', 1_000, 23_500), rate('JPY', '2026-12-05', 10_000, 235_000), rate('JPY', '2026-12-09', 5, 100, {removedAt: '2026-12-09T00:00:00Z'})];
  assert.deepEqual([usualAmount(list, 'JPY', 0), usualAmount([], 'JPY', 0), usualAmount([], 'TWD', 2), usualAmount([], 'USD', 2), usualAmount([], 'KRW', 0), usualAmount([], 'VND', 0)], [10_000, 1_000, 100_000, 10_000, 10_000, 100_000]);
  assert.deepEqual([rateOfDay(list, 'JPY', '2026-12-05')?.currencyAmount, rateOfDay(list, 'JPY', '2026-12-06'), rateOfDay(list, 'JPY', '2026-12-09')], [10_000, undefined, undefined]);
});
test('a rate is odd when it is more than a fifth away from the nearest one in time', () => {
  const [near, far] = [rate('JPY', '2026-12-10', 1_000, 20_000), rate('JPY', '2026-12-01', 1_000, 200_000)], list = [near, far, rate('USD', '2026-12-10', 10_000, 362_500)];
  const odd = (bahtAmount: number, more: object = {}) => farFrom(list, {currency: 'JPY', rateOn: '2026-12-12', currencyAmount: 1_000, bahtAmount, ...more})?.rateOn ?? null;
  assert.deepEqual([odd(24_000), odd(24_100), odd(16_000), odd(15_900), odd(240_000, {currencyAmount: 10_000})], [null, near.rateOn, null, near.rateOn, null]);
  assert.deepEqual([odd(20_000, {rateOn: '2026-12-02'}), odd(20_000, {currency: 'EUR'})], [far.rateOn, null]);
  // One that is being corrected is not measured by what it was.
  assert.equal(farFrom([near], {...near, bahtAmount: 90_000}, near.rateId), null);
});
test('the currency with the newest rate comes first, and its newest rate on top', () => {
  const list = [rate('EUR', '2026-12-03', 1, 100), rate('JPY', '2026-12-01', 1, 100), rate('USD', '2026-12-09', 1, 100, {removedAt: '2026-12-09T00:00:00Z'}), rate('JPY', '2026-12-05', 1, 100)];
  assert.deepEqual(byCurrency(list).map(group => group.map(item => `${item.currency} ${item.rateOn.slice(-2)}`)), [['JPY 05', 'JPY 01'], ['EUR 03']]);
});
