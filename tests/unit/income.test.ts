import assert from 'node:assert/strict';
import {test} from 'node:test';
import {allTicks, asIncome, dayOf, MOST, paidSum, paidTogether, paymentFor, ratesFor, unpaidSum, withWork, workOf} from '../../apps/pwa/src/income.ts';
import {lastWorkDay, workDay} from '../../apps/pwa/src/months.ts';
import {withRecord} from '../../apps/pwa/src/data.ts';
import {type IncomeMonth, isWork, type Rate, type Transaction, type Work, worksOf} from '../../apps/pwa/src/records.ts';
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
test('work that is paid goes from one list to the other, and back, and both have the latest work first', () => {
  const one = make('one'), two = make('two', {workedOn: '2026-12-05'}), old = make('old', {workedOn: '2026-11-05'}), page: IncomeMonth = {month: '2026-12', unpaid: [one, two], paid: []};
  const ids = ({unpaid, paid}: IncomeMonth) => [unpaid.map(({workId}) => workId).join(' '), paid.map(({transactionId}) => transactionId).join(' ')];
  assert.deepEqual(ids(withWork(page, old)), ['one two old', '']);
  const now = withWork(withWork(page, pay(one)), pay(two, '2026-12-28'));
  // Paid earlier, but the work was later.
  assert.deepEqual(ids(now), ['', 'one two']);
  assert.deepEqual(ids(withWork(now, one)), ['one', 'two']);
  // Paid in another month, or deleted, it is in neither.
  assert.deepEqual(ids(withWork(page, pay(one, '2027-01-02'))), ['two', '']);
  assert.deepEqual([ids(withWork(page, {...one, voidedAt: 'now'})), ids(withWork(now, {...one, voidedAt: 'now'}))], [['two', ''], ['', 'two']]);
});
test('of one day, what was entered last comes first: of work that is when the work was entered, not when it was paid', () => {
  const at = (hour: number) => `2026-12-10T${hour}:00:00Z`, [first, second, third] = [11, 12, 13].map(hour => make(`w${hour}`, {createdAt: at(hour)})), gift = {...asIncome(make('gift', {createdAt: at(14)})), workId: null, workedOn: null};
  const paidAs = (work: Work, recorded: number) => {const done = pay(work, '2026-12-20'); return {...done, transaction: {...done.transaction as Transaction, createdAt: at(recorded), workCreatedAt: work.createdAt}}};
  const page = [second, first, third].reduce(withWork, {month: '2026-12', unpaid: [], paid: [gift]});
  assert.deepEqual(page.unpaid.map(({workId}) => workId), ['w13', 'w12', 'w11']);
  const done = [paidAs(third, 20), paidAs(first, 22), paidAs(second, 21)].reduce(withWork, page);
  assert.deepEqual(done.paid.map(({transactionId}) => transactionId), ['gift', 'w13', 'w12', 'w11']);
  assert.equal(workOf(done.paid[1])?.createdAt, at(13));
});
test('an income names the work it was paid for, and any other names none', () => {
  const work = pay(make('one'), '2026-12-28'), back = workOf(work.transaction as Transaction);
  assert.deepEqual([dayOf(paidFor(make('one'), '2026-12-28')), dayOf({...asIncome(make('gift')), occurredOn: '2026-12-27'})], ['2026-12-10', '2026-12-27']);
  assert.deepEqual([back?.workId, back?.workedOn, back?.paidOn, back?.version], ['one', '2026-12-10', '2026-12-28', 1]);
  assert.equal(workOf(asIncome(make('one'))), null);
  assert.deepEqual([isWork(work), isWork(work.transaction as Transaction)], [true, false]);
});
test('work changes no account and no other list by itself', () => {
  const data = {accounts: [{accountId: 'a1'}], categories: [{categoryId: 'work-one'}]} as unknown as Parameters<typeof withRecord>[0];
  assert.equal(withRecord(data, make('one')), data);
  assert.equal(withRecord(data, {works: [make('one'), make('two')]}), data);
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
test('several are paid together, each with what arrives for it, or none and it says what is lacking', () => {
  const day = '2026-12-20', baht = make('a'), yen = make('b', {originalCurrency: 'JPY', originalAmount: 10_000, version: 3}), won = make('c', {originalCurrency: 'KRW'}), rates = [rate('JPY', day, 23_000)];
  assert.deepEqual(paidTogether([yen, baht], 'THB', rates, day), {payments: [{workId: 'b', version: 3, accountAmount: 230_000, bahtAmount: 230_000}, {workId: 'a', version: 1, accountAmount: 150_000, bahtAmount: 150_000}], without: 0, lacking: []});
  assert.deepEqual(paidTogether([yen, baht, won, make('d', {originalCurrency: 'KRW'})], 'THB', rates, day), {payments: null, without: 2, lacking: ['KRW']});
  // Only the currency without a fresh rate is named, not the other one it takes.
  assert.deepEqual(paidTogether([yen], 'USD', rates, day), {payments: null, without: 1, lacking: ['USD']});
  assert.deepEqual(paidTogether([yen], 'THB', [rate('JPY', '2026-01-01', 23_000)], day), {payments: null, without: 1, lacking: ['JPY']});
  // Less than the smallest unit of the account.
  assert.deepEqual(paidTogether([make('e', {originalAmount: 1})], 'JPY', [rate('JPY', day, 90_000_000)], day), {payments: null, without: 1, lacking: ['THB']});
});
test('one box ticks all that can be paid together, or none, and says when it is only some', () => {
  const [a, b, c, won] = [make('a'), make('b'), make('c'), make('won', {originalCurrency: 'KRW'})], alone = ({originalCurrency}: Work) => originalCurrency === 'KRW', all = (ticked: string[], unpaid = [a, won, b, c]) => allTicks(unpaid, ticked, alone);
  assert.deepEqual(all([]), {state: 'none', next: ['a', 'b', 'c']});
  assert.deepEqual(all(['b']), {state: 'some', next: ['a', 'b', 'c']});
  // One that has to be marked alone is left out. It is not ticked, so these are not all.
  assert.deepEqual(all(['a', 'b', 'c']), {state: 'some', next: []});
  assert.deepEqual(all(['a', 'b', 'c'], [a, b, c]), {state: 'all', next: []});
  // Ticked by hand, it goes when the others are ticked.
  assert.deepEqual(all(['won']), {state: 'some', next: ['a', 'b', 'c']});
  assert.deepEqual(all(['c', 'won', 'b', 'a']), {state: 'all', next: []});
  // It takes two for it.
  for (const unpaid of [[], [a], [a, won], [won, won]]) assert.equal(all([], unpaid), null);
});
test('of more than can be paid at once the box ticks the first ones as they are shown, and then none', () => {
  const many = Array.from({length: MOST + 20}, (_, at) => make(`w${at}`)), ids = many.map(({workId}) => workId), first = ids.slice(0, MOST), all = (ticked: string[], unpaid = many) => allTicks(unpaid, ticked, () => false);
  assert.equal(MOST, 100);
  assert.deepEqual(all([]), {state: 'none', next: first});
  assert.deepEqual(all(ids.slice(20)), {state: 'some', next: first});
  // Not all of them are ticked, and it does not say so.
  assert.deepEqual(all(first), {state: 'some', next: []});
  assert.deepEqual(all(first, many.slice(0, MOST)), {state: 'all', next: []});
});
test('a record says which work was changed, one or several', () => {
  const [one, two] = [make('one'), make('two')];
  assert.deepEqual([worksOf(one), worksOf({works: [one, two]}), worksOf(asIncome(one))], [[one], [one, two], []]);
});
test('a swipe goes more to the side than up or down, and only to the left unless the row is open', () => {
  assert.deepEqual([kindOf(-9, 0, false), kindOf(-10, 9, false), kindOf(-10, 10, false), kindOf(-4, 12, false), kindOf(20, 0, false), kindOf(20, 0, true)], ['undecided', 'swipe', 'none', 'none', 'none', 'swipe']);
});
test('a short swipe opens the row, and only one over more than 60 % of it does something', () => {
  assert.deepEqual([movedBy(-50, false, 300), movedBy(50, false, 300), movedBy(-400, false, 300), movedBy(30, true, 300)], [50, 0, 300, ACTION_WIDTH - 30]);
  assert.deepEqual([letGo(43, 300), letGo(44, 300), letGo(180, 300), letGo(181, 300)], ['close', 'open', 'open', 'act']);
  assert.equal(isFar(10, 0), false);
});
