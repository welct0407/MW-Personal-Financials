// Rates that the source gives. The days are long ago, so they value nobody's accounts in the other test files.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mock, test} from 'node:test';
import {createRateFinder, ONLINE} from '../../services/api/online-rates.ts';
import type {User} from '../../services/api/people.ts';
import {type Answer, startApi} from './api-server.ts';

const rae = 'rae@example.test', oz = 'oz@example.test';
/** What the source is asked, and what it then does. By default it publishes 4.3651 baht on every day but Saturday and Sunday. */
const asked: string[] = [], weekend = (day: string) => [0, 6].includes(new Date(day).getUTCDay());
const lastOpen = (day: string): string => weekend(day) ? lastOpen(new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10)) : day;
const row = (base: string, on: string, rate: unknown = 4.3651) => [{date: lastOpen(on), base, quote: 'THB', rate}];
let says: (currency: string, on: string) => unknown = row;
const {database, logged, call, find, run, runAs, addPerson, asOwner, count} = await startApi(rae, async (currency, on) => {asked.push(`${currency} ${on}`); return says(currency, on)});
const raeId = await addPerson(rae, 'Rae'), ozId = await addPerson(oz, 'Oz', {isSuper: true});

const said = ({status, body}: Answer) => [status, body.code, body.field].filter(part => part !== undefined);
const failed = ({body}: Answer) => (body as unknown as {failed: string[]}).failed;
const seen = ({body}: Answer) => body.rates.map(({currency, rateOn, bahtAmount, source}) => [currency, rateOn, bahtAmount, source]);
const typed = (currency: string, rateOn: string, bahtAmount = 4_000_000) => ({rateId: randomUUID() as string, currency, rateOn, currencyAmount: 1_000_000, bahtAmount});
/** What the source is asked while this runs. */
async function during<T>(work: () => Promise<T>): Promise<[T, string[]]> {
  const before = asked.length, result = await work();
  return [result, asked.slice(before)];
}

test('a rate that nobody typed is fetched once, kept as one of the bank and there for everybody', async () => {
  const [answer, first] = await during(() => find({currencies: ['HKD'], on: '2010-03-10'}));
  assert.deepEqual([answer.status, seen(answer), failed(answer), first], [200, [['HKD', '2010-03-10', 4_365_100, 'bot']], [], ['HKD 2010-03-10']]);
  assert.equal(answer.body.rates[0].currencyAmount, 1_000_000);
  assert.deepEqual((await call('/api/rates', {}, oz)).body.rates.filter(({currency, rateOn}) => currency === 'HKD' && rateOn === '2010-03-10'), answer.body.rates);
  assert.deepEqual(await asOwner("SELECT created_by, updated_by, (SELECT count(*)::int FROM app.audit_log WHERE record_id = rate_id AND user_id = created_by) AS audited FROM app.fx_rates WHERE rate_id = $1", [answer.body.rates[0].rateId]), [{created_by: raeId, updated_by: raeId, audited: 1}]);
  // It is there now, for the other person too.
  const [again, second] = await during(() => find({currencies: ['HKD'], on: '2010-03-10'}, oz));
  assert.deepEqual([again.body.rates, second], [answer.body.rates, []]);
});
test('on a weekend it is the rate of the last day before, which is asked for once', async () => {
  for (const [on, calls] of [['2010-03-14', ['HKD 2010-03-14']], ['2010-03-13', ['HKD 2010-03-13']], ['2010-03-14', []], ['2010-03-12', []]] as const) {
    const [answer, made] = await during(() => find({currencies: ['HKD'], on}));
    assert.deepEqual([seen(answer), made], [[['HKD', '2010-03-12', 4_365_100, 'bot']], calls], on);
  }
  assert.equal(await count("fx_rates WHERE currency = 'HKD' AND rate_on BETWEEN '2010-03-12' AND '2010-03-14'"), 1);
});
test('what a person typed for that day wins, and nothing is asked when it is the very day', async () => {
  const friday = typed('HKD', '2010-04-09');
  assert.equal((await run('rate.create', friday)).status, 200);
  const [exact, none] = await during(() => find({currencies: ['HKD'], on: '2010-04-09'}));
  const [sunday, one] = await during(() => find({currencies: ['HKD'], on: '2010-04-11'}));
  assert.deepEqual([seen(exact), none, seen(sunday), one], [[['HKD', '2010-04-09', 4_000_000, null]], [], [['HKD', '2010-04-09', 4_000_000, null]], ['HKD 2010-04-11']]);
  assert.equal(await count("fx_rates WHERE currency = 'HKD' AND rate_on = '2010-04-09'"), 1);
  // Once that one is gone, the one of the bank takes its place, from memory.
  await run('rate.remove', {rateId: friday.rateId}, 1);
  const [after, nothing] = await during(() => find({currencies: ['HKD'], on: '2010-04-11'}));
  assert.deepEqual([seen(after), nothing], [[['HKD', '2010-04-09', 4_365_100, 'bot']], []]);
});
test('corrected by a person it is typed, and one that was removed is not added again', async () => {
  const {body: {rates: [rate]}} = await find({currencies: ['HKD'], on: '2010-05-05'});
  const {body: {record}} = await runAs(oz, 'rate.update', {rateId: rate.rateId, currencyAmount: 1_000_000, bahtAmount: 4_400_000}, 1);
  assert.deepEqual([record.source, record.bahtAmount], [null, 4_400_000]);
  assert.deepEqual(seen(await find({currencies: ['HKD'], on: '2010-05-05'})), [['HKD', '2010-05-05', 4_400_000, null]]);

  const {body: {rates: [other]}} = await find({currencies: ['HKD'], on: '2010-05-06'});
  assert.equal((await run('rate.remove', {rateId: other.rateId}, 1)).body.record.source, 'bot');
  const answer = await find({currencies: ['HKD'], on: '2010-05-06'});
  assert.deepEqual([answer.status, answer.body.rates, failed(answer), await count("fx_rates WHERE currency = 'HKD' AND rate_on = '2010-05-06'")], [200, [], [], 1]);
  // Brought back, it is what it was.
  assert.equal((await run('rate.restore', {rateId: other.rateId}, 2)).body.record.source, 'bot');
  assert.deepEqual(seen(await find({currencies: ['HKD'], on: '2010-05-06'})), [['HKD', '2010-05-06', 4_365_100, 'bot']]);
});
test('two people who ask at once, or one who types it meanwhile, leave one rate for the day', async () => {
  for (let round = 0; round < 8; round++) {
    const on = `2011-03-${String(7 + round).padStart(2, '0')}`, mine = typed('SGD', on);
    const [one, two, own] = await Promise.all([find({currencies: ['HKD', 'SGD', 'MYR'], on}), find({currencies: ['MYR', 'SGD', 'HKD'], on}, oz), weekend(on) ? null : run('rate.create', mine)]);
    assert.deepEqual([one.status, two.status, failed(one), failed(two), one.body.rates.length, two.body.rates.length], [200, 200, [], [], 3, 3], on);
    if (own) assert.ok(own.status === 200 || own.body.code === 'rate_exists', on);
  }
  assert.deepEqual(await asOwner("SELECT currency, rate_on FROM app.fx_rates WHERE rate_on BETWEEN '2011-03-01' AND '2011-03-31' AND removed_at IS NULL GROUP BY 1, 2 HAVING count(*) > 1"), []);
  assert.equal(await count("fx_rates WHERE currency = 'HKD' AND rate_on BETWEEN '2011-03-07' AND '2011-03-14'"), 6);
});
test('one that fails does not hold up the others, is no error and is asked for again', async () => {
  const on = '2012-02-01', bad: [string, () => unknown][] = [
    ['an outage', () => {throw new TypeError('fetch failed')}], ['no answer in time', () => {throw new DOMException('late', 'TimeoutError')}], ['nothing published', () => []], ['an error text', () => ({message: 'unknown'})],
    ['another currency', () => row('MYR', on)], ['a later day', () => row('SGD', '2012-02-02')], ['a day too long ago', () => row('SGD', '2012-01-10')], ['no rate', () => row('SGD', on, 0)], ['a text', () => row('SGD', on, '4.3')], ['too small to keep', () => row('SGD', on, 0.000_000_1)],
  ];
  for (const [what, answer] of bad) {
    says = (currency, day) => currency === 'SGD' ? answer() : row(currency, day);
    const [result, made] = await during(() => find({currencies: ['HKD', 'SGD'], on}));
    assert.deepEqual([result.status, seen(result), failed(result), made.includes('SGD 2012-02-01')], [200, [['HKD', on, 4_365_100, 'bot']], ['SGD'], true], what);
  }
  assert.equal(await count("fx_rates WHERE currency = 'SGD' AND rate_on BETWEEN '2012-01-01' AND '2012-02-28'"), 0);
  says = row;
  assert.deepEqual(seen(await find({currencies: ['SGD'], on})), [['SGD', on, 4_365_100, 'bot']]);
  assert.match(logged.join('\n'), /"reason":"TypeError","severity":"WARNING","event":"online_rate_failed"/);
});
test('a rate of these days is asked for again after an hour, an old one never', async () => {
  // Without the sign-in, which looks at the clock as well.
  const today = new Date().toISOString().slice(0, 10), start = Date.now(), old = '2012-03-04', finder = createRateFinder(database, async (currency, on) => {asked.push(`${currency} ${on}`); return [{date: on, base: currency, quote: 'THB', rate: 4.3651}]});
  const ask = async (on: string) => {
    const [, made] = await during(() => finder({userId: raeId} as User, {currencies: ['MYR'], on}));
    // Taken away as if it had never been there, so that only the memory stands between here and the source.
    await asOwner("UPDATE app.fx_rates SET removed_at = now(), source = NULL, version = version + 1 WHERE currency = 'MYR' AND rate_on = $1 AND removed_at IS NULL", [on]);
    return made;
  };
  mock.timers.enable({apis: ['Date'], now: start});
  try {
    assert.deepEqual([await ask(today), await ask(old), await ask(today), await ask(old)], [[`MYR ${today}`], [`MYR ${old}`], [], []]);
    mock.timers.setTime(start + 3_600_001);
    assert.deepEqual([await ask(today), await ask(old)], [[`MYR ${today}`], []]);
  } finally { mock.timers.reset(); }
});
test('only the nine currencies, days up to tomorrow and nothing in the address are taken, and only for oneself', async () => {
  says = () => [];
  const on = '2012-06-01', at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  assert.deepEqual([[...ONLINE].sort(), failed(await find({currencies: ONLINE, on}))], [['AUD', 'CNY', 'EUR', 'GBP', 'HKD', 'JPY', 'MYR', 'SGD', 'USD'], ['AUD', 'CNY', 'EUR', 'GBP', 'HKD', 'JPY', 'MYR', 'SGD', 'USD']]);
  assert.equal((await find({currencies: ['HKD'], on: at(1)})).status, 200);
  const [, made] = await during(async () => {
    for (const currencies of [['KRW'], ['TWD'], ['VND'], ['THB'], ['usd'], ['USD', 'USD'], ['USD', 'KRW'], [], 'USD', null, undefined, [1]]) assert.deepEqual(said(await find({currencies, on})), [400, 'invalid_request', 'currencies'], JSON.stringify(currencies));
    for (const day of [at(2), '2012-02-30', '1999-12-31', '', null, undefined, 20_120_601]) assert.deepEqual(said(await find({currencies: ['USD'], on: day})), [400, 'invalid_request', 'on'], String(day));
    for (const body of [null, [], 'x', {currencies: ['USD'], on, more: 1}]) assert.deepEqual(said(await find(body)), [400, 'invalid_request', 'body'], JSON.stringify(body));
    // Neither while looking at someone nor in their name.
    for (const query of [`?as=${raeId}`, `?for=${raeId}`, '?x=1']) assert.deepEqual(said(await find({currencies: ['USD'], on}, oz, query)), [400, 'invalid_request', 'query'], query);
    assert.deepEqual(said(await call('/api/rates/find')), [404, 'not_found']);
    assert.deepEqual(said(await find({currencies: ['USD'], on}, 'nobody@example.test')), [403, 'not_allowed']);
  });
  assert.deepEqual([made, ozId !== raeId], [[], true]);
  says = row;
});
test('the log has no currency, day, amount or name, and nothing failed unexpectedly', () => {
  assert.ok(logged.length > 50);
  assert.doesNotMatch(logged.join('\n'), /example\.test|Rae|Oz|HKD|SGD|MYR|20\d\d-\d\d-\d\d|4365100|4\.3651|fx_rates|internal_error/);
});
