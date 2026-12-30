import assert from 'node:assert/strict';
import {mock, test} from 'node:test';
import {ONLINE as WEBSITE} from '../../apps/pwa/src/rates.ts';
import {amountsOf, bankOfThailand, ONLINE, published} from '../../services/api/online-rates.ts';

test('a published rate becomes two whole amounts of at least ten thousand baht, a half up, without losing a digit', () => {
  const cases: [string, number, number, number][] = [
    ['33.9273', 2, 1_000_00, 33_927_00], ['0.209753', 0, 100_000, 20_975_00], ['45.6785', 2, 1_000_00, 45_679_00], ['4.35', 2, 10_000_00, 43_500_00], ['10', 2, 1_000_00, 10_000_00], ['9.9999', 2, 10_000_00, 99_999_00],
    // 1.005 * 1000 is 1004.9999999999999 as a floating number. Written as decimals, half a baht goes up.
    ['1.00005', 0, 10_000, 10_001_00], ['12000', 2, 1_00, 12_000_00], ['0.0001', 2, 100_000_000_00, 10_000_00],
  ];
  for (const [rate, exponent, currencyAmount, bahtAmount] of cases) assert.deepEqual(amountsOf(rate, exponent), {currencyAmount, bahtAmount}, rate);
  // Too small or too large to keep.
  for (const rate of ['0', '0.0', '0.0000001', '99999999999']) assert.equal(amountsOf(rate, 2), null, rate);
});
test('only the one row that was asked for, of a day that fits, is taken', () => {
  const row = {date: '2026-12-25', base: 'USD', quote: 'THB', rate: 33.9273}, ask = (answer: unknown, on = '2026-12-27') => published(answer, 'USD', on);
  assert.deepEqual(ask([row]), {rateOn: '2026-12-25', rate: '33.9273'});
  for (const on of ['2026-12-25', '2027-01-08']) assert.ok(ask([row], on) !== undefined);
  assert.deepEqual([ask([row], '2026-12-25')?.rateOn, ask([{...row, date: '2026-12-13'}])?.rateOn, ask([{...row, more: 1}])?.rateOn], ['2026-12-25', '2026-12-13', '2026-12-25']);
  const wrong = [null, undefined, {}, row, [], [null], [row, row], ...[{base: 'EUR'}, {quote: 'USD'}, {date: '2026-12-28'}, {date: '2026-12-12'}, {date: '25/12/2026'}, {date: null}, {rate: 0}, {rate: -1}, {rate: '33.9'}, {rate: null}, {rate: 1e-7}, {rate: 1e21}].map(more => [{...row, ...more}])];
  for (const answer of wrong) assert.equal(ask(answer), null, JSON.stringify(answer));
});
test('the source is told a currency and a day and nothing else, and has four seconds', async () => {
  const answers = [Response.json([{rate: 1}]), new Response('', {status: 422})], timeout = mock.method(AbortSignal, 'timeout'), sent = mock.method(globalThis, 'fetch', async () => answers.shift() as Response);
  try {
    assert.deepEqual(await bankOfThailand('JPY', '2026-12-27'), [{rate: 1}]);
    await assert.rejects(bankOfThailand('JPY', '2026-12-27'), {kind: 'HTTP 422'});
    const [[address, options], ...more] = sent.mock.calls.map(({arguments: given}) => given as unknown as [string, object]);
    assert.deepEqual([address, Object.keys(options).sort(), more.length], ['https://api.frankfurter.dev/v2/providers/bot/rates?base=JPY&date=2026-12-27&quotes=THB', ['redirect', 'signal'], 1]);
    assert.deepEqual(timeout.mock.calls[0].arguments, [4_000]);
  } finally { mock.restoreAll(); }
});
test('an answer that is too long is not read to its end', async () => {
  let read = 0, stopped = false;
  const endless = new ReadableStream<Uint8Array>({pull: controller => {read++; controller.enqueue(new Uint8Array(1_000).fill(32))}, cancel: () => {stopped = true}});
  mock.method(globalThis, 'fetch', async () => new Response(endless));
  try {
    await assert.rejects(bankOfThailand('JPY', '2026-12-27'), {kind: 'TooLong'});
    assert.deepEqual([stopped, read < 20], [true, true]);
  } finally { mock.restoreAll(); }
});
test('the website asks for the same currencies as the server gets', () => assert.deepEqual([...WEBSITE], [...ONLINE]));
