// The default account, the merchants, the note with several lines and each person's own order of the categories.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {account, type Answer, startApi} from './api-server.ts';

// Ada and Ben are the two people; Ben is the super user.
const ada = 'ada@example.test', ben = 'ben@example.test';
const {logged, call, run, runAs, addPerson, count, asOwner} = await startApi(ada);
const adaId = await addPerson(ada, 'Ada'), benId = await addPerson(ben, 'Ben', {isSuper: true});
const {categories} = (await call('/api/categories')).body, named = (name: string) => String(categories.find(item => item.nameEn === name)?.categoryId);
const [food, transport, salary] = ['Food & dining', 'Transport', 'Salary'].map(named);
const said = ({status, body}: Answer) => [status, body.code, body.field].filter(part => part !== undefined);
const refusal = (field: string) => [400, 'invalid_request', field];
const addAccount = async (name: string, email = ada, more: object = {}): Promise<string> => {
  const data = account(name, more);
  assert.equal((await runAs(email, 'account.create', data)).status, 200);
  return data.accountId;
};
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const entry = (accountId: string, more: object = {}) => ({transactionId: randomUUID() as string, kind: 'expense', occurredOn: daysAgo(1), accountId, note: null, categoryId: food, originalCurrency: 'THB', originalAmount: 100, accountAmount: 100, bahtAmount: 100, isEstimate: false, ...more});
const edited = <T extends {kind: string}>({kind, ...data}: T, more: object = {}) => ({...data, ...more});
const wallet = await addAccount('Wallet'), bens = await addAccount('Ben only', ben);
const save = async (more: object = {}, email = ada, accountId = wallet) => {
  const data = entry(accountId, more), answer = await runAs(email, 'transaction.create', data);
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  return {data, record: answer.body.record};
};

test('a person chooses an open account of their own as the default, and it is none while that is archived', async () => {
  const user = async (path = '/api/session', email = ada) => (await call(path, {}, email)).body.user, version = async () => Number((await user()).version), seen = async () => [(await user()).defaultAccountId, (await user(`/api/session?as=${adaId}`, ben)).defaultAccountId];
  const second = await addAccount('Second'), closed = await addAccount('Closed');
  await run('account.archive', {accountId: closed}, 1);
  assert.deepEqual(await seen(), [null, null]);
  const chosen = await run('settings.update', {defaultAccountId: wallet}, await version());
  assert.equal(chosen.body.record.defaultAccountId, wallet);
  assert.deepEqual(await seen(), [wallet, wallet]);
  // Left out, as the screens from before do, it stays.
  assert.equal((await run('settings.update', {defaultCurrency: 'JPY'}, await version())).body.record.defaultAccountId, wallet);
  assert.equal((await run('settings.update', {defaultCurrency: 'THB', defaultAccountId: second}, await version())).body.record.defaultAccountId, second);
  for (const wrong of [bens, closed, randomUUID(), 'x', '']) assert.deepEqual(said(await run('settings.update', {defaultAccountId: wrong}, await version())), refusal('defaultAccountId'), wrong);
  assert.deepEqual(await seen(), [second, second]);
  // Also when somebody else archives it. The person's own row does not change then.
  const before = await version();
  await runAs(ben, 'account.archive', {accountId: second}, 1);
  assert.deepEqual([await seen(), await version()], [[null, null], before]);
  assert.equal((await run('settings.update', {language: 'en'}, before)).body.record.defaultAccountId, null);
  await run('account.restore', {accountId: second}, 2);
  assert.deepEqual(await seen(), [second, second]);
  assert.equal((await run('settings.update', {defaultAccountId: null}, await version())).body.record.defaultAccountId, null);
  assert.deepEqual(await seen(), [null, null]);
  // An expense goes on in an account that stopped being the default while its form was open.
  await save({}, ada, second);
  assert.equal((await user('/api/session', ben)).defaultAccountId, null);
});
test('a merchant is kept as it was written, stays when it is not sent, and goes with null', async () => {
  const {data, record} = await save({merchant: '  Somtum \u00a0 Der '}), id = data.transactionId, stored = async () => (await call('/api/transactions?limit=100')).body.transactions.find(item => item.transactionId === id)?.merchant;
  assert.equal(record.merchant, 'Somtum Der');
  assert.equal(await stored(), 'Somtum Der');
  const before = edited(entry(wallet), {transactionId: id});
  assert.equal((await run('transaction.update', {...before, note: 'Changed'}, 1)).body.record.merchant, 'Somtum Der');
  assert.equal((await run('transaction.update', {...before, merchant: 'somtum der'}, 2)).body.record.merchant, 'somtum der');
  assert.equal((await run('transaction.update', {...before, merchant: null}, 3)).body.record.merchant, null);
  assert.equal(await stored(), null);
  for (const merchant of ['', ' ', 'two\nlines', 'tab\there', 'hid\u200bden', 'x'.repeat(61), 5, ['x']]) assert.deepEqual(said(await run('transaction.create', entry(wallet, {merchant}))), refusal('merchant'), JSON.stringify(merchant));
  await save({merchant: 'ร้านส้มตำ 🌶️ ' + 'x'.repeat(40)});
  await save({kind: 'income', categoryId: salary, merchant: 'Employer'});
  const [other, common] = [await addAccount('Other'), {transactionId: randomUUID(), occurredOn: daysAgo(1), accountId: wallet, note: null, merchant: 'Shop'}];
  for (const more of [{kind: 'transfer', toAccountId: other, accountAmount: 5, toAmount: 5, isEstimate: false}, {kind: 'opening', accountAmount: 5}, {kind: 'adjustment', targetBalance: 5}]) assert.deepEqual(said(await run('transaction.create', {...common, ...more})), refusal('merchant'), more.kind);
});
test('the list of merchants is what the person wrote, once for each name, with how often in twelve months', async () => {
  const cat = 'cat@example.test', catId = await addPerson(cat, 'Cat'), own = await addAccount('Purse', cat), write = (more: object) => save(more, cat, own);
  const list = async (email = cat, query = '') => (await call(`/api/merchants${query}`, {}, email)).body as object as {merchants: {name: string; lastOn: string; count: number; categories: {categoryId: string; count: number}[]}[]};
  assert.deepEqual(await list(), {merchants: []});
  await write({merchant: 'BIG C', occurredOn: daysAgo(3)});
  const {data: middle} = await write({merchant: 'Big C', occurredOn: daysAgo(5)}), {data: oldest} = await write({merchant: 'big c', occurredOn: daysAgo(9), categoryId: transport});
  await write({merchant: 'Long Ago', occurredOn: daysAgo(396)});
  await write({merchant: 'Almost', occurredOn: daysAgo(360)});
  const {data} = await write({merchant: 'Deleted'});
  await runAs(cat, 'transaction.void', {transactionId: data.transactionId}, 1);
  const each = {name: 'BIG C', lastOn: daysAgo(3), count: 3, categories: [{categoryId: food, count: 2}, {categoryId: transport, count: 1}]};
  assert.deepEqual((await list()).merchants, [each, {name: 'Almost', lastOn: daysAgo(360), count: 1, categories: [{categoryId: food, count: 1}]}, {name: 'Long Ago', lastOn: daysAgo(396), count: 0, categories: []}]);
  // The spelling is that of the latest day, also when only the note of an older one changes.
  await runAs(cat, 'transaction.update', edited(oldest, {note: 'Only a note'}), 1);
  await runAs(cat, 'transaction.update', edited(middle, {merchant: undefined, note: 'Only a note'}), 1);
  assert.deepEqual((await list()).merchants[0], each);
  const {data: last} = await write({merchant: 'Big C', occurredOn: daysAgo(3)});
  assert.deepEqual((await list()).merchants[0], {...each, name: 'Big C', count: 4, categories: [{categoryId: food, count: 3}, {categoryId: transport, count: 1}]});
  await runAs(cat, 'transaction.update', edited(last, {merchant: 'BiG C'}), 1);
  assert.equal((await list()).merchants[0].name, 'BiG C');
  // Nobody else's. In a view it is the other person's.
  assert.ok(!(await list(ada)).merchants.some(({name}) => name.toLowerCase() === 'big c'));
  assert.deepEqual((await list(ben)).merchants, []);
  assert.deepEqual((await list(ben, `?as=${catId}`)).merchants, (await list()).merchants);
  assert.deepEqual(said(await call(`/api/merchants?as=${catId}`, {}, ada)), [404, 'not_found']);
  await asOwner(`WITH added AS (INSERT INTO app.transactions (transaction_id, owner_user_id, kind, occurred_on, category_id, original_currency, original_amount, baht_amount, merchant, created_by, updated_by)
    SELECT gen_random_uuid(), $1, 'expense', '2026-01-01', $2, 'THB', 100, 100, 'Shop ' || n, $1, $1 FROM generate_series(1, 320) AS n RETURNING transaction_id)
    INSERT INTO app.entries (transaction_id, owner_user_id, transaction_owner_user_id, line_no, account_id, amount) SELECT transaction_id, $1, $1, 1, $3, -100 FROM added`, [catId, food, own]);
  assert.equal((await list()).merchants.length, 300);
});
test('a note may have several lines, tidied', async () => {
  const kept = async (note: string) => (await save({note})).record.note;
  assert.equal(await kept('Lunch with Mai\nHer share: 160\n\nShe pays me back'), 'Lunch with Mai\nHer share: 160\n\nShe pays me back');
  assert.equal(await kept('\r\n one  \r\n two\rthree \u00a0\n \n\n\n four \n'), 'one\n two\nthree\n\n four');
  assert.equal(await kept(`${'x'.repeat(198)}\ny`), `${'x'.repeat(198)}\ny`);
  // Counted as people see them, not in halves.
  assert.equal(await kept('😀'.repeat(200)), '😀'.repeat(200));
  for (const note of [`${'x'.repeat(199)}\ny`, 'a\tb', 'a\u2028b', '\n \n']) assert.deepEqual(said(await run('transaction.create', entry(wallet, {note}))), refusal('note'), JSON.stringify(note));
});
test('each person has their own order of the categories, and the last one set counts', async () => {
  const order = async (email = ada, query = '') => ((await call(`/api/categories${query}`, {}, email)).body as object as {order: Record<string, string[]>}).order, gone = randomUUID(), requestId = randomUUID();
  assert.deepEqual(await order(), {expense: [], income: []});
  const first = await run('categoryOrder.set', {kind: 'expense', categoryIds: [transport, gone, food]}, undefined, requestId);
  assert.deepEqual([first.status, first.body.record], [200, {kind: 'expense', categoryIds: [transport, gone, food], version: 1}]);
  assert.equal((await run('categoryOrder.set', {kind: 'expense', categoryIds: [food, transport]})).body.record.version, 2);
  const again = await run('categoryOrder.set', {kind: 'expense', categoryIds: [transport, gone, food]}, undefined, requestId);
  assert.deepEqual([again.body.replayed, again.body.record], [true, first.body.record]);
  await run('categoryOrder.set', {kind: 'income', categoryIds: [salary]});
  assert.deepEqual(await order(), {expense: [food, transport], income: [salary]});
  await runAs(ben, 'categoryOrder.set', {kind: 'expense', categoryIds: [transport]});
  assert.deepEqual([await order(), await order(ben), await order(ben, `?as=${adaId}`)], [{expense: [food, transport], income: [salary]}, {expense: [transport], income: []}, {expense: [food, transport], income: [salary]}]);
  const many = Array.from({length: 501}, () => randomUUID());
  assert.equal((await run('categoryOrder.set', {kind: 'expense', categoryIds: many.slice(1)})).status, 200);
  for (const wrong of [many, [food, food], ['x'], 'x', {}, null]) assert.deepEqual(said(await run('categoryOrder.set', {kind: 'expense', categoryIds: wrong})), refusal('categoryIds'));
  assert.deepEqual(said(await run('categoryOrder.set', {kind: 'transfer', categoryIds: []})), refusal('kind'));
  assert.deepEqual(said(await run('categoryOrder.set', {kind: 'expense', categoryIds: []}, 1)), refusal('expectedVersion'));
  // Two at the same moment: both are saved, one after the other.
  const both = await Promise.all([food, transport].map(id => run('categoryOrder.set', {kind: 'income', categoryIds: [id]})));
  assert.deepEqual(both.map(({body}) => body.record.version).sort(), [2, 3]);
  assert.equal(await count("audit_log WHERE table_name = 'category_orders' AND record_id = $1 AND user_id = $1 AND request_id IS NOT NULL", [adaId]), 6);
});
test('a refund can still be saved, changed and deleted, and lowers what was spent', async () => {
  const month = daysAgo(1).slice(0, 7), spent = async () => (await call(`/api/budget?month=${month}`)).body as object as {totals: {spent: number}}, before = (await spent()).totals.spent;
  const {data} = await save({kind: 'refund', originalAmount: 400, accountAmount: 400, bahtAmount: 400});
  assert.equal((await spent()).totals.spent, before - 400);
  assert.equal((await run('transaction.update', edited(data, {originalAmount: 100, accountAmount: 100, bahtAmount: 100}), 1)).body.record.kind, 'refund');
  assert.equal((await spent()).totals.spent, before - 100);
  assert.equal((await run('transaction.void', {transactionId: data.transactionId}, 2)).status, 200);
  assert.equal((await spent()).totals.spent, before);
});
test("a command that names another person's things changes nothing of theirs, and the log says nothing of what was written", async () => {
  const {data} = await save({merchant: 'Quiet Corner'});
  assert.deepEqual(said(await runAs(ben, 'transaction.update', edited(data, {merchant: null}), 1)), [404, 'not_found']);
  assert.deepEqual(said(await runAs(ben, 'settings.update', {defaultAccountId: wallet}, Number((await call('/api/session', {}, ben)).body.user.version))), refusal('defaultAccountId'));
  assert.equal(await count("transactions WHERE merchant = 'Quiet Corner' AND version = 1"), 1);
  assert.equal(await count('users WHERE user_id = $1 AND default_account_id IS NOT NULL', [benId]), 0);
  assert.doesNotMatch(logged.join('\n'), /example\.test|Quiet|Somtum|Shop|Lunch|internal_error|service_unavailable/);
});
