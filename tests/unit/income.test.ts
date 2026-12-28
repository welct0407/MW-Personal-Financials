import assert from 'node:assert/strict';
import {test} from 'node:test';
import {asIncome, paidSum, paymentFor, ratesFor, unpaidSum, withWork, workOf} from '../../apps/pwa/src/income.ts';
import {lastWorkDay, workDay} from '../../apps/pwa/src/months.ts';
import {withRecord} from '../../apps/pwa/src/data.ts';
import {type IncomeMonth, isWork, type Rate, type Transaction, type Work} from '../../apps/pwa/src/records.ts';
import {ACTION_WIDTH, isFar, kindOf, letGo, movedBy} from '../../apps/pwa/src/swipe-rules.ts';

const make = (workId: string, more: Partial<Work> = {}): Work => ({workId, ownerUserId: 'u1', categoryId: 'work-one', workedOn: '2026-12-10', paidOn: null, accountId: 'a1', originalCurrency: 'THB', originalAmount: 150_000, note: null, voidedAt: null, version: 1, createdAt: '2026-12-10T10:00:00Z', enteredBy: null, changedBy: null, transaction: null, ...more});
const paidFor = (work: Work, occurredOn = work.workedOn): Transaction => ({...asIncome(work), occurredOn, bahtAmount: 150_000, entries: [{lineNo: 1, accountId: work.accountId, amount: 150_000}], workId: work.workId, workedOn: work.workedOn, workVersion: work.version});
const pay = (work: Work, on?: string): Work => {const transaction = paidFor(work, on); return {...work, paidOn: transaction.occurredOn, transaction}};
const rate = (currency: string, rateOn: string, bahtAmount: number, currencyAmount = 1_000): Rate => ({rateId: currency + rateOn, currency, rateOn, currencyAmount, bahtAmount, source: null, removedAt: null, version: 1});

test('the day of work ends at noon in Bangkok, wherever the device is', () => {
  for (const [at, day] of [['2026-12-28T04:59:59Z', '2026-12-27'], ['2026-12-28T05:00:00Z', '2026-12-28'], ['2026-12-28T17:30:00Z', '2026-12-28'], ['2027-01-01T04:00:00Z', '2026-12-31'], ['2027-01-01T05:00:00Z', '2027-01-01']]) assert.equal(workDay(new Date(at)), day, at);
  // The calendar day can be chosen, too, but nothing after both.
  const late = new Date(2026, 11, 28, 23, 30), first = new Date(2026, 11, 28, 0, 30);
  for (const at of [late, first]) assert.ok(lastWorkDay(at) >= workDay(at) && lastWorkDay(at) >= '2026-12-28');
});
test('work that is paid goes from one list to the other, and back', () => {
  const one = make('one'), two = make('two', {workedOn: '2026-12-05'}), old = make('old', {workedOn: '2026-11-05'}), page: IncomeMonth = {month: '2026-12', unpaid: [one, two].reverse(), paid: []};
  const ids = ({unpaid, paid}: IncomeMonth) => [unpaid.map(({workId}) => workId).join(' '), paid.map(({transactionId}) => transactionId).join(' ')];
  assert.deepEqual(ids(withWork(page, old)), ['old two one', '']);
  const now = withWork(withWork(page, pay(one)), pay(two, '2026-12-28'));
  assert.deepEqual(ids(now), ['', 'two one']);
  assert.deepEqual(ids(withWork(now, one)), ['one', 'two']);
  // Paid in another month, or deleted, it is in neither.
  assert.deepEqual(ids(withWork(page, pay(one, '2027-01-02'))), ['two', '']);
  assert.deepEqual([ids(withWork(page, {...one, voidedAt: 'now'})), ids(withWork(now, {...one, voidedAt: 'now'}))], [['two', ''], ['', 'two']]);
});
test('an income names the work it was paid for, and any other names none', () => {
  const work = pay(make('one'), '2026-12-28'), back = workOf(work.transaction as Transaction);
  assert.deepEqual([back?.workId, back?.workedOn, back?.paidOn, back?.version], ['one', '2026-12-10', '2026-12-28', 1]);
  assert.equal(workOf(asIncome(make('one'))), null);
  assert.deepEqual([isWork(work), isWork(work.transaction as Transaction)], [true, false]);
});
test('work changes no account and no other list by itself', () => {
  const data = {accounts: [{accountId: 'a1'}], categories: [{categoryId: 'work-one'}]} as unknown as Parameters<typeof withRecord>[0];
  assert.equal(withRecord(data, make('one')), data);
});
test('sums are in baht, by the latest rate, and say what is left out', () => {
  const unpaid = [make('a'), make('b', {originalCurrency: 'JPY', originalAmount: 10_000}), make('c', {originalCurrency: 'USD', originalAmount: 5_000})];
  assert.deepEqual(unpaidSum(unpaid, [rate('JPY', '2026-12-01', 20_000), rate('JPY', '2026-12-20', 23_000)]), {baht: 380_000, unknown: 1});
  assert.deepEqual(unpaidSum([], []), {baht: 0, unknown: 0});
  assert.deepEqual(paidSum([{...asIncome(make('a')), bahtAmount: 5}, asIncome(make('b'))]), {baht: 5, unknown: 1});
});
test('what arrives is known for baht in baht, and otherwise only by a rate that is fresh on that day', () => {
  const baht = make('a'), yen = make('b', {originalCurrency: 'JPY', originalAmount: 10_000}), day = '2026-12-20', rates = [rate('JPY', day, 23_000)];
  assert.deepEqual([ratesFor(baht, 'THB'), ratesFor(yen, 'THB'), ratesFor(yen, 'JPY'), ratesFor(yen, 'USD')], [[], ['JPY'], ['JPY'], ['JPY', 'USD']]);
  assert.deepEqual(paymentFor(baht, 'THB', [], day), {accountAmount: 150_000, bahtAmount: 150_000});
  assert.deepEqual([paymentFor(yen, 'THB', rates, day), paymentFor(yen, 'JPY', rates, day)], [{accountAmount: 230_000, bahtAmount: 230_000}, {accountAmount: 10_000, bahtAmount: 230_000}]);
  assert.deepEqual([paymentFor(yen, 'THB', [], day), paymentFor(yen, 'JPY', [], day), paymentFor(yen, 'USD', rates, day), paymentFor(yen, 'THB', [rate('JPY', '2026-01-01', 23_000)], day)], [null, null, null, null]);
});
test('a swipe goes more to the side than up or down, and only to the left unless the row is open', () => {
  assert.deepEqual([kindOf(-9, 0, false), kindOf(-10, 9, false), kindOf(-10, 10, false), kindOf(-4, 12, false), kindOf(20, 0, false), kindOf(20, 0, true)], ['undecided', 'swipe', 'none', 'none', 'none', 'swipe']);
});
test('a short swipe opens the row, and only one over more than 60 % of it does something', () => {
  assert.deepEqual([movedBy(-50, false, 300), movedBy(50, false, 300), movedBy(-400, false, 300), movedBy(30, true, 300)], [50, 0, 300, ACTION_WIDTH - 30]);
  assert.deepEqual([letGo(43, 300), letGo(44, 300), letGo(180, 300), letGo(181, 300)], ['close', 'open', 'open', 'act']);
  assert.equal(isFar(10, 0), false);
});
