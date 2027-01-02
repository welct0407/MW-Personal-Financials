// Rates, what accounts are worth, estimates to confirm, and the hint up to a day. The other test files use other currencies for rates.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {type Answer, account, startApi, type Transaction} from './api-server.ts';

// Nim and Pat are the two people; Pat is the super user.
const nim = 'nim@example.test', pat = 'pat@example.test';
const {logged, call, post, run, runAs, addPerson, count, asOwner} = await startApi(nim);
const nimId = await addPerson(nim, 'Nim'), patId = await addPerson(pat, 'Pat', {isSuper: true});
const expense = String((await call('/api/categories')).body.categories.find(item => item.kind === 'expense')?.categoryId);
const day = '2026-03-10';

const said = ({status, body}: Answer) => [status, body.code, body.field].filter(part => part !== undefined);
const rate = (currency: string, rateOn: string, currencyAmount = 1_000, bahtAmount = 23_500) => ({rateId: randomUUID() as string, currency, rateOn, currencyAmount, bahtAmount});
const ratesOf = async (currency: string, email = nim, query = '') => (await call(`/api/rates${query}`, {}, email)).body.rates.filter(item => item.currency === currency);
const addAccount = async (name: string, currency = 'THB', email = nim): Promise<string> => {
  const data = account(name, {currency});
  assert.equal((await runAs(email, 'account.create', data)).status, 200);
  return data.accountId;
};
const spend = (accountId: string, more: object = {}) => ({transactionId: randomUUID() as string, kind: 'expense', occurredOn: day, accountId, note: null, categoryId: expense, originalCurrency: 'JPY', originalAmount: 1_200, accountAmount: 28_260, bahtAmount: 28_260, isEstimate: true, ...more});
const move = (accountId: string, toAccountId: string, accountAmount: number, toAmount: number, more: object = {}) => ({transactionId: randomUUID() as string, kind: 'transfer', occurredOn: day, accountId, note: null, toAccountId, accountAmount, toAmount, isEstimate: false, ...more});
const create = async (data: object): Promise<Transaction> => {
  const {status, body} = await run('transaction.create', data);
  assert.equal(status, 200, JSON.stringify(body));
  return body.record;
};
const without = (record: object) => Object.fromEntries(Object.entries(record).filter(([name]) => name !== 'updatedAt'));

test('a rate is saved once, corrected, removed and brought back by either person', async () => {
  const data = rate('JPY', '2026-03-01'), requestId = randomUUID();
  const answers = await Promise.all(Array.from({length: 4}, () => post({requestId, operation: 'rate.create', data})));
  assert.deepEqual([answers.map(answer => answer.status), answers.filter(answer => !answer.body.replayed).length], [Array(4).fill(200), 1]);
  const {createdAt, updatedAt, ...record} = answers[0].body.record;
  assert.ok(createdAt && updatedAt);
  assert.deepEqual(record, {...data, sellingAmount: null, source: null, removedAt: null, version: 1});
  assert.deepEqual((await ratesOf('JPY', pat)).map(without), [{...record, createdAt}]);
  // The other person corrects it. The first one, who has not seen that, is shown it and changes nothing.
  const again = randomUUID(), changed = await runAs(pat, 'rate.update', {rateId: data.rateId, currencyAmount: 10_000, bahtAmount: 236_000}, 1, again);
  assert.deepEqual([changed.body.record.currencyAmount, changed.body.record.bahtAmount, changed.body.record.version, changed.body.record.rateOn], [10_000, 236_000, 2, '2026-03-01']);
  assert.equal((await runAs(pat, 'rate.update', {rateId: data.rateId, currencyAmount: 10_000, bahtAmount: 236_000}, 1, again)).body.replayed, true);
  for (const [operation, more] of [['rate.update', {currencyAmount: 1, bahtAmount: 100}], ['rate.remove', {}], ['rate.restore', {}]] as const) {
    const stale = await run(operation, {rateId: data.rateId, ...more}, 1);
    assert.deepEqual([...said(stale), stale.body.current.bahtAmount], [409, 'version_conflict', 236_000], operation);
    assert.deepEqual(said(await run(operation, {rateId: randomUUID(), ...more}, 1)), [404, 'not_found'], operation);
  }
  const removal = randomUUID(), removed = await run('rate.remove', {rateId: data.rateId}, 2, removal);
  assert.ok(removed.body.record.removedAt);
  assert.deepEqual([(await run('rate.remove', {rateId: data.rateId}, 2, removal)).body.replayed, await ratesOf('JPY')], [true, []]);
  // Removed is removed. Doing it again, from an old screen too, takes no step, and a correction is refused with what is there now.
  for (const version of [2, 3]) {
    const twice = await runAs(pat, 'rate.remove', {rateId: data.rateId}, version);
    assert.deepEqual([twice.status, twice.body.record], [200, removed.body.record]);
    const late = await runAs(pat, 'rate.update', {rateId: data.rateId, currencyAmount: 1_000, bahtAmount: 24_000}, version);
    assert.deepEqual([...said(late), late.body.current], [409, 'rate_removed', removed.body.record]);
  }
  const back = randomUUID(), restored = await run('rate.restore', {rateId: data.rateId}, 3, back);
  assert.deepEqual([restored.body.record.removedAt, restored.body.record.version, (await run('rate.restore', {rateId: data.rateId}, 3, back)).body.replayed, (await ratesOf('JPY')).length], [null, 4, true, 1]);
  assert.equal(await count("audit_log WHERE table_name = 'fx_rates' AND record_id = $1", [data.rateId]), 4);
});
test('a rate that is removed and corrected at once is either corrected first or not at all', async () => {
  for (let round = 0; round < 10; round++) {
    const data = rate('HKD', `2026-02-${10 + round}`);
    await run('rate.create', data);
    const [removed, corrected] = await Promise.all([run('rate.remove', {rateId: data.rateId}, 1), runAs(pat, 'rate.update', {rateId: data.rateId, currencyAmount: 1_000, bahtAmount: 24_000}, 1)]);
    // The later of the two is refused with what the first one did.
    if (removed.status === 200) assert.deepEqual([...said(corrected), corrected.body.current], [409, 'rate_removed', removed.body.record]);
    else assert.deepEqual([...said(removed), corrected.status, removed.body.current.bahtAmount], [409, 'version_conflict', 200, 24_000]);
  }
});
test('a day has one rate for a currency, also when two people save at once or one comes back', async () => {
  const [mine, theirs] = [rate('GBP', day, 100, 450_000), rate('GBP', day, 100, 451_000)];
  const answers = await Promise.all([run('rate.create', mine), runAs(pat, 'rate.create', theirs)]), won = answers[0].status === 200 ? mine : theirs, lost = won === mine ? theirs : mine;
  assert.deepEqual(answers.map(said).sort(), [[200], [409, 'rate_exists', 'rateOn']]);
  await run('rate.remove', {rateId: won.rateId}, 1);
  assert.equal((await run('rate.create', lost)).status, 200);
  assert.deepEqual(said(await run('rate.restore', {rateId: won.rateId}, 2)), [409, 'rate_exists', 'rateOn']);
  // Newest first.
  for (const rateOn of ['2026-03-12', '2026-03-05']) await run('rate.create', rate('GBP', rateOn, 100, 450_000));
  assert.deepEqual((await ratesOf('GBP')).map(item => item.rateOn), ['2026-03-12', day, '2026-03-05']);
});
test('a rate has another currency than baht, a day up to tomorrow and whole baht', async () => {
  const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10), good = rate('EUR', day, 100, 380_000);
  const wrong: [object, string][] = [[{currency: 'THB'}, 'currency'], [{currency: 'XXX'}, 'currency'], [{currency: 'eur'}, 'currency'], [{rateOn: '1999-12-31'}, 'rateOn'], [{rateOn: at(2)}, 'rateOn'], [{rateOn: '2026-02-30'}, 'rateOn'],
    ...[0, 1.5, 1_000_000_000_000, '100', null].map(currencyAmount => [{currencyAmount}, 'currencyAmount'] as [object, string]), ...[0, 50, 2_350, 100.5, 999_999_999_999, 1_000_000_000_000, '100', undefined].map(bahtAmount => [{bahtAmount}, 'bahtAmount'] as [object, string]), [{rateId: 'x'}, 'rateId'], [{note: 'x'}, 'data']];
  for (const [more, field] of wrong) assert.deepEqual(said(await run('rate.create', {...good, ...more})), [400, 'invalid_request', field], JSON.stringify(more));
  assert.equal((await run('rate.create', good)).status, 200);
  assert.deepEqual(said(await run('rate.create', {...good, rateOn: '2026-03-11'})), [400, 'invalid_request', 'rateId']);
  assert.equal((await run('rate.create', {...rate('EUR', at(1)), currencyAmount: 999_999_999_999, bahtAmount: 999_999_999_900})).status, 200);
  assert.deepEqual(said(await run('rate.update', {rateId: good.rateId, currencyAmount: 100, bahtAmount: 380_050}, 1)), [400, 'invalid_request', 'bahtAmount']);
  // The currency and the day stay as they are.
  for (const more of [{currency: 'USD'}, {rateOn: day}]) assert.deepEqual(said(await run('rate.update', {rateId: good.rateId, currencyAmount: 100, bahtAmount: 100, ...more}, 1)), [400, 'invalid_request', 'data']);
  assert.deepEqual(said(await call('/api/rates?currency=EUR')), [400, 'invalid_request', 'query']);
});
test('own accounts come with their value in baht and the day of the rate', async () => {
  const [baht, dollars, other] = [await addAccount('Value baht'), await addAccount('Value dollars', 'USD'), await addAccount('Theirs', 'USD', pat)];
  await create({transactionId: randomUUID(), kind: 'opening', occurredOn: day, accountId: dollars, note: null, accountAmount: -1_005});
  const seen = async (email = nim, query = '') => new Map((await call(`/api/accounts${query}`, {}, email)).body.accounts.map(item => [item.accountId, [item.balance, item.bahtValue, item.rateOn]]));
  assert.deepEqual([(await seen()).get(dollars), (await seen()).get(baht)], [[-1_005, null, null], [0, 0, null]]);
  // Only this person's rows: the other test files are at work in the same database.
  const saved = () => asOwner(`SELECT md5(string_agg(t::text || e::text, ' ' ORDER BY transaction_id, line_no)) FROM app.transactions t JOIN app.entries e USING (transaction_id) WHERE t.owner_user_id = $1`, [nimId]), before = await saved();
  // 100 USD = 3,650 THB, then a newer rate, which is taken away again.
  await run('rate.create', rate('USD', '2026-03-01', 1_000, 36_500));
  const newer = rate('USD', '2026-03-09', 10_000, 361_000);
  await run('rate.create', newer);
  assert.deepEqual((await seen()).get(dollars), [-1_005, -36_281, '2026-03-09']);
  await run('rate.remove', {rateId: newer.rateId}, 1);
  assert.deepEqual((await seen()).get(dollars), [-1_005, -36_683, '2026-03-01']);
  assert.deepEqual([(await seen()).has(other), (await seen(pat)).has(dollars), (await seen(pat, `?as=${nimId}`)).get(dollars)], [false, false, [-1_005, -36_683, '2026-03-01']]);
  assert.deepEqual(await saved(), before);
});
test('an estimate is confirmed, and that is taken back, without touching an amount', async () => {
  const [wallet, yens] = [await addAccount('Estimates'), await addAccount('Estimates in yen', 'JPY')], left = async (email = nim, query = '') => (await call(`/api/accounts${query}`, {}, email)).body.estimateCount;
  const start = await left(), made = await create(spend(wallet)), id = {transactionId: made.transactionId};
  assert.deepEqual([await left(), await left(pat), await left(pat, `?as=${nimId}`)], [start + 1, 0, start + 1]);
  const requestId = randomUUID(), confirmed = await run('transaction.confirm', {...id, confirmed: true}, 1, requestId);
  assert.deepEqual(without(confirmed.body.record), without({...made, isEstimate: false, version: 2}));
  // The same request again does not count twice.
  const replay = await run('transaction.confirm', {...id, confirmed: true}, 1, requestId);
  assert.deepEqual([replay.body.replayed, replay.body.record.version, await count('transactions WHERE transaction_id = $1 AND version = 2', [made.transactionId]), await left()], [true, 2, 1, start]);
  // Saying it again is harmless.
  assert.deepEqual((({status, body}) => [status, body.record.isEstimate, body.record.version])(await run('transaction.confirm', {...id, confirmed: true}, 2)), [200, false, 3]);
  const undo = randomUUID(), undone = await run('transaction.confirm', {...id, confirmed: false}, 3, undo);
  assert.deepEqual(without(undone.body.record), without({...made, version: 4}));
  assert.deepEqual([(await run('transaction.confirm', {...id, confirmed: false}, 3, undo)).body.replayed, await left()], [true, start + 1]);
  // The same number with the other answer is another request.
  assert.deepEqual(said(await run('transaction.confirm', {...id, confirmed: true}, 3, undo)), [409, 'request_id_reused']);
  for (const wanted of [true, false]) {
    const stale = await run('transaction.confirm', {...id, confirmed: wanted}, 1);
    assert.deepEqual([...said(stale), stale.body.current.version], [409, 'version_conflict', 4]);
    assert.deepEqual(said(await runAs(pat, 'transaction.confirm', {...id, confirmed: wanted}, 4)), [404, 'not_found']);
    assert.deepEqual(said(await run('transaction.confirm', {transactionId: randomUUID(), confirmed: wanted}, 1)), [404, 'not_found']);
  }
  for (const data of [id, {...id, confirmed: null}, {...id, confirmed: 'true'}]) assert.deepEqual(said(await run('transaction.confirm', data, 4)), [400, 'invalid_request', 'confirmed']);
  await run('transaction.void', id, 4);
  for (const wanted of [true, false]) assert.deepEqual(said(await run('transaction.confirm', {...id, confirmed: wanted}, 5)), [409, 'voided']);
  assert.equal(await left(), start);

  // Only what can be an estimate becomes one again: no exchange, no estimate.
  const opening = {transactionId: randomUUID(), kind: 'opening', occurredOn: day, accountId: yens, note: null, accountAmount: 5_000};
  for (const data of [opening, {...opening, transactionId: randomUUID(), kind: 'adjustment', accountAmount: undefined, targetBalance: 6_000}, spend(yens, {accountAmount: 1_200, isEstimate: false}), move(wallet, await addAccount('Estimates too'), 500, 500)]) {
    const {transactionId, version} = await create(data);
    assert.deepEqual(said(await run('transaction.confirm', {transactionId, confirmed: false}, Number(version))), [400, 'invalid_request', 'isEstimate'], data.kind);
    assert.equal((await run('transaction.confirm', {transactionId, confirmed: true}, Number(version))).status, 200, data.kind);
  }
});
test('who received an estimated transfer sees that, and neither counts nor confirms it', async () => {
  const [from, to] = [await addAccount('Sent from'), await addAccount('Received in', 'JPY', pat)], start = (await call('/api/accounts')).body.estimateCount;
  const {transactionId} = await create(move(from, to, 23_500, 1_000, {isEstimate: true}));
  const balances = async () => [(await call('/api/accounts')).body.accounts.find(item => item.accountId === from)?.balance, (await call('/api/accounts', {}, pat)).body.accounts.find(item => item.accountId === to)?.balance], before = await balances();
  assert.deepEqual([before, (await call('/api/accounts')).body.estimateCount, (await call('/api/accounts', {}, pat)).body.estimateCount], [[-23_500, 1_000], start + 1, 0]);
  for (const confirmed of [true, false]) {
    const refused = await runAs(pat, 'transaction.confirm', {transactionId, confirmed}, 1);
    assert.deepEqual([refused.status, Object.keys(refused.body).sort(), refused.body.code], [403, ['code', 'requestId'], 'not_yours']);
  }
  assert.equal((await run('transaction.confirm', {transactionId, confirmed: true}, 1)).body.record.isEstimate, false);
  assert.deepEqual(await balances(), before);
  const seen = (await call('/api/transactions', {}, pat)).body.transactions.find(item => item.transactionId === transactionId);
  assert.deepEqual([seen?.isEstimate, seen?.entries.length], [false, 1]);
});
test('up to a day, the hint is the last real exchange, and says when there is only another', async () => {
  const [baht, dollars] = [await addAccount('Hint'), await addAccount('Hint dollars', 'SGD')], hint = async (query: string, email = nim) => (await call(`/api/rate-hint?${query}`, {}, email)).body as object;
  const real = await create(move(baht, dollars, 270_000, 10_000, {occurredOn: '2026-03-01'}));
  const guess = await create(spend(baht, {originalCurrency: 'SGD', originalAmount: 1_000, accountAmount: 26_500, bahtAmount: 26_500, occurredOn: '2026-03-05'}));
  // Dollars paid from the dollar account: its value in baht is no exchange.
  await create(spend(dollars, {originalCurrency: 'SGD', originalAmount: 2_000, accountAmount: 2_000, bahtAmount: 53_000, isEstimate: false, occurredOn: '2026-03-07'}));
  const exchanged = {fromAmount: 10_000, toAmount: 270_000, occurredOn: '2026-03-01', isReal: true};
  assert.deepEqual(await hint('from=SGD&to=THB&on=2026-03-10'), exchanged);
  assert.deepEqual(await hint('from=THB&to=SGD&on=2026-03-01'), {fromAmount: 270_000, toAmount: 10_000, occurredOn: '2026-03-01', isReal: true});
  assert.equal(await hint('from=SGD&to=THB&on=2026-02-28'), null);
  // Without a day it answers as before.
  assert.deepEqual(await hint('from=SGD&to=THB'), {fromAmount: 2_000, toAmount: 53_000, occurredOn: '2026-03-07'});
  await run('transaction.void', {transactionId: real.transactionId}, 1);
  assert.deepEqual([await hint('from=SGD&to=THB&on=2026-03-10'), await hint('from=SGD&to=THB&on=2026-03-06')], [{fromAmount: 2_000, toAmount: 53_000, occurredOn: '2026-03-07', isReal: false}, {fromAmount: 1_000, toAmount: 26_500, occurredOn: '2026-03-05', isReal: false}]);
  // Once it is confirmed, that amount is what the bank took.
  await run('transaction.confirm', {transactionId: guess.transactionId, confirmed: true}, 1);
  assert.deepEqual(await hint('from=SGD&to=THB&on=2026-03-10'), {fromAmount: 1_000, toAmount: 26_500, occurredOn: '2026-03-05', isReal: true});
  assert.equal(await hint('from=SGD&to=THB&on=2026-03-10', pat), null);
  for (const [query, field] of [['from=SGD&to=THB&on=today', 'on'], ['from=SGD&to=THB&on=2026-02-30', 'on'], ['from=SGD&to=THB&on=', 'on'], ['from=SGD&to=THB&on=2026-03-10&on=2026-03-11', 'query'], ['from=GLD&to=THB', 'from'], ['from=THB&to=GLD', 'to']]) assert.deepEqual(said(await call(`/api/rate-hint?${query}`)), [400, 'invalid_request', field], query);
});
test('in the view of someone, the rates can be read and nothing is changed', async () => {
  const data = rate('CNY', day, 100, 50_000);
  await run('rate.create', data);
  const {body} = await call(`/api/rates?as=${nimId}`, {}, pat);
  // Of the currencies that only this file stores: between two reads another one may add a rate.
  const own = (rates: typeof body.rates) => rates.filter(({currency}) => ['CNY', 'GBP'].includes(String(currency)));
  assert.deepEqual([body.viewing, own(body.rates)], [{userId: nimId, displayName: 'Nim'}, own((await call('/api/rates')).body.rates)]);
  assert.ok(own(body.rates).some(({rateId}) => rateId === data.rateId));
  assert.deepEqual(said(await call(`/api/rates?as=${patId}`)), [404, 'not_found']);
  for (const [operation, more, version] of [['rate.create', rate('CNY', '2026-03-11')], ['rate.update', {rateId: data.rateId, currencyAmount: 100, bahtAmount: 100}, 1], ['rate.remove', {rateId: data.rateId}, 1], ['rate.restore', {rateId: data.rateId}, 1]] as [string, object, number?][]) {
    const init = {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({requestId: randomUUID(), operation, data: more, expectedVersion: version})};
    assert.deepEqual(said(await call(`/api/commands?as=${nimId}`, init, pat)), [400, 'invalid_request', 'query'], operation);
  }
  assert.deepEqual((await ratesOf('CNY')).map(item => item.version), [1]);
});
test('the log has no amounts or names, and nothing failed unexpectedly', () => {
  assert.ok(logged.length > 100);
  assert.deepEqual(logged.filter(line => /example\.test|Nim|Pat|28260|23500|236000|fx_rates|synthetic:|internal_error/.test(line)), []);
});
