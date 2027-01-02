import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {after, test} from 'node:test';
import {parseCommand, runCommand} from '../../services/api/commands.ts';
import type {User} from '../../services/api/people.ts';
import {createDatabase} from '../../services/lib/database.ts';
import {type Answer, account, startApi, type Transaction} from './api-server.ts';
import {apiSettings, connectOwner} from './connections.ts';

// Kim and Lee are the two people; Lee is the super user.
const kim = 'kim@example.test', lee = 'lee@example.test';
const {logged, call, post, run, runAs, addPerson, count, asOwner} = await startApi(kim);
const kimId = await addPerson(kim, 'Kim'), leeId = await addPerson(lee, 'Lee', {isSuper: true});
const {categories} = (await call('/api/categories')).body;
const [expense, income] = ['expense', 'income'].map(kind => String(categories.find(item => item.kind === kind)?.categoryId));

const addAccount = async (name: string, more: object = {}, email = kim): Promise<string> => {
  const data = account(name, more);
  assert.equal((await runAs(email, 'account.create', data)).status, 200);
  return data.accountId;
};
const balanceOf = async (accountId: string, email = kim) => (await call('/api/accounts', {}, email)).body.accounts.find(item => item.accountId === accountId)?.balance;
const day = '2026-03-10';
const base = (accountId: string, kind: string, more: object) => ({transactionId: randomUUID() as string, kind, occurredOn: day, accountId, note: null, ...more});
const spend = (accountId: string, amount: number, more: object = {}) => base(accountId, 'expense', {categoryId: expense, originalCurrency: 'THB', originalAmount: amount, accountAmount: amount, bahtAmount: amount, isEstimate: false, ...more});
const move = (accountId: string, toAccountId: string, accountAmount: number, toAmount = accountAmount, more: object = {}) => base(accountId, 'transfer', {toAccountId, accountAmount, toAmount, isEstimate: false, ...more});
const correct = (accountId: string, targetBalance: number) => base(accountId, 'adjustment', {targetBalance});
const open = (accountId: string, accountAmount: number) => base(accountId, 'opening', {accountAmount});
/** What an update sends: the same without the kind. */
const edited = <T extends {kind: string}>({kind, ...data}: T, more: object = {}) => ({...data, ...more});
const create = async (data: object): Promise<Transaction> => {
  const {status, body} = await run('transaction.create', data);
  assert.equal(status, 200, JSON.stringify(body));
  return body.record;
};
const said = ({status, body}: Answer) => [status, body.code, body.field].filter(part => part !== undefined);
const list = async (query: string, email = kim) => (await call(`/api/transactions?${query}`, {}, email)).body;

/** Enters a transaction on a connection of its own and leaves it unsaved, until the returned function is called. */
async function holdOpen(userId: string, data: object, change: object = {operation: 'transaction.create'}): Promise<() => Promise<void>> {
  const other = createDatabase(apiSettings), finish = Promise.withResolvers<void>(), entered = Promise.withResolvers<void>();
  const slow = {...other, write: ((person, requestId, work) => other.write(person, requestId, async client => {const result = await work(client); entered.resolve(); await finish.promise; return result})) as typeof other.write};
  const saved = runCommand(slow, {userId} as User, parseCommand({requestId: randomUUID(), data, ...change}));
  const save = async () => {finish.resolve(); await saved.finally(() => other.end())};
  // Also when the test stops halfway, or the connection would keep the run from ending.
  after(() => {finish.resolve()});
  await Promise.race([entered.promise, saved]);
  return save;
}

test('an entry is saved once, listed, changed, deleted and restored, and the balance follows', async () => {
  const wallet = await addAccount('Wallet'), bank = await addAccount('Bank'), data = spend(wallet, 12_050, {note: '  Lunch '}), requestId = randomUUID();
  assert.equal(await balanceOf(wallet), 0);
  await create(open(wallet, 100_000));
  const answers = await Promise.all(Array.from({length: 6}, () => post({requestId, operation: 'transaction.create', data})));
  assert.deepEqual(answers.map(answer => answer.status), Array(6).fill(200));
  assert.equal(answers.filter(answer => !answer.body.replayed).length, 1);
  const {createdAt, updatedAt, ...record} = answers[0].body.record;
  assert.ok(createdAt && updatedAt);
  assert.deepEqual(record, {transactionId: data.transactionId, kind: 'expense', ownerUserId: kimId, counterpartyUserId: null, occurredOn: day, categoryId: expense, originalCurrency: 'THB', originalAmount: 12_050, bahtAmount: 12_050, goldPrice: null, isEstimate: false, merchant: null, note: 'Lunch', voidedAt: null, version: 1, enteredBy: null, changedBy: null, workId: null, workedOn: null, workVersion: null, workCreatedAt: null,
    entries: [{lineNo: 1, accountId: wallet, amount: -12_050}]});
  assert.equal(await count('transactions WHERE transaction_id = $1', [data.transactionId]), 1);
  assert.equal(await balanceOf(wallet), 87_950);
  assert.deepEqual((await list(`accountId=${wallet}`)).transactions.map(item => item.transactionId)[0], data.transactionId);

  const changed = await run('transaction.update', edited(data, {accountId: bank, originalAmount: 500, accountAmount: 500, bahtAmount: 500, note: null}), 1);
  assert.deepEqual([changed.body.record.version, changed.body.record.note, changed.body.record.entries], [2, null, [{lineNo: 1, accountId: bank, amount: -500}]]);
  assert.deepEqual([await balanceOf(wallet), await balanceOf(bank)], [100_000, -500]);

  const id = {transactionId: data.transactionId};
  assert.ok((await run('transaction.void', id, 2)).body.record.voidedAt);
  assert.equal(await balanceOf(bank), 0);
  assert.equal((await list(`accountId=${bank}`)).transactions.length, 0);
  assert.equal((await list(`accountId=${bank}&show=deleted`)).transactions.length, 1);
  // Both a deleted and a changed one are recognised from the answer.
  const late = await run('transaction.update', edited(data), 2), onDeleted = await run('transaction.update', edited(data), 3);
  assert.deepEqual([late.body.code, late.body.current.version, Boolean(late.body.current.voidedAt)], ['version_conflict', 3, true]);
  assert.deepEqual([onDeleted.status, onDeleted.body.code, Boolean(onDeleted.body.current.voidedAt)], [409, 'voided', true]);
  assert.equal((await run('transaction.restore', id, 3)).body.record.voidedAt, null);
  assert.equal(await balanceOf(bank), -500);
  // Every step is in the history, for the transaction and for its entry.
  const audit = await asOwner('SELECT table_name, action, count(*)::int AS n FROM app.audit_log WHERE record_id = $1 AND user_id = $2 AND request_id IS NOT NULL GROUP BY 1, 2 ORDER BY 1, 2', [data.transactionId, kimId]);
  assert.deepEqual(audit, [{table_name: 'entries', action: 'insert', n: 1}, {table_name: 'entries', action: 'update', n: 1}, {table_name: 'transactions', action: 'insert', n: 1}, {table_name: 'transactions', action: 'update', n: 3}]);
});
test('of two changes to one entry at once, one wins and the other gets what was saved', async () => {
  const wallet = await addAccount('Contested wallet'), data = spend(wallet, 100);
  await create(data);
  const answers = await Promise.all([200, 300].map(amount => run('transaction.update', edited(data, {originalAmount: amount, accountAmount: amount, bahtAmount: amount}), 1)));
  const lost = answers.find(answer => answer.status === 409)?.body, won = answers.find(answer => answer.status === 200)?.body;
  assert.equal(lost?.code, 'version_conflict');
  assert.deepEqual(lost?.current, won?.record);
  assert.equal(await balanceOf(wallet), won?.record.entries[0].amount);
});
test('an account has one opening balance, also when two are sent at once', async () => {
  const card = await addAccount('Card', {accountType: 'card'}), first = open(card, -50_000);
  const answers = await Promise.all([first, open(card, -1)].map(data => run('transaction.create', data)));
  assert.deepEqual(answers.map(answer => answer.body.code).sort(), ['opening_exists', undefined]);
  const kept = answers.find(answer => answer.status === 200)?.body.record as Transaction;
  assert.equal(await balanceOf(card), kept.entries[0].amount);
  await run('transaction.void', {transactionId: kept.transactionId}, 1);
  await create(open(card, -70_000));
  assert.deepEqual(said(await run('transaction.restore', {transactionId: kept.transactionId}, 2)), [409, 'opening_exists']);
  assert.equal(await balanceOf(card), -70_000);
});
test('a correction reaches its target exactly, also while an expense is being saved', async () => {
  const wallet = await addAccount('Corrected');
  await create(open(wallet, 1_000));
  assert.equal((await create(correct(wallet, 250))).entries[0].amount, -750);
  assert.deepEqual(said(await run('transaction.create', correct(wallet, 250))), [409, 'no_change']);
  // The expense is entered but not saved yet: the correction waits, and then counts it.
  const save = await holdOpen(kimId, spend(wallet, 40));
  let settled = false;
  const correction = create(correct(wallet, 500)).finally(() => {settled = true});
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(settled, false);
  await save();
  assert.equal((await correction).entries[0].amount, 290);
  assert.equal(await balanceOf(wallet), 500);
  // The same for an account that an expense is moved away from.
  const moving = spend(wallet, 60), other = await addAccount('Moved to');
  await create(moving);
  const move60 = await holdOpen(kimId, edited(moving, {accountId: other}), {operation: 'transaction.update', expectedVersion: 1}), again = create(correct(wallet, 500));
  await new Promise(resolve => setTimeout(resolve, 300));
  await move60();
  // It was 440, and 500 once the expense had gone, so there is nothing to correct.
  assert.deepEqual(await again.catch((error: Error) => error.message.includes('no_change')), true);
  assert.equal(await balanceOf(wallet), 500);
  // And while an expense is being deleted: it was 470, and 500 without the expense.
  const removed = spend(wallet, 30);
  await create(removed);
  const remove = await holdOpen(kimId, {transactionId: removed.transactionId}, {operation: 'transaction.void', expectedVersion: 1}), last = create(correct(wallet, 500));
  await new Promise(resolve => setTimeout(resolve, 300));
  await remove();
  assert.deepEqual(await last.catch((error: Error) => error.message.includes('no_change')), true);
  // Later only its difference can be changed.
  const {transactionId} = await correction;
  assert.equal((await run('transaction.update', {transactionId, occurredOn: day, accountId: wallet, note: null, accountAmount: -10}, 1)).status, 200);
  assert.equal(await balanceOf(wallet), 200);
});
test('yen has no decimals, and a baht card used in yen moves by the baht amount only', async () => {
  const card = await addAccount('Trip card', {accountType: 'card'}), yen = await addAccount('Yen cash', {accountType: 'cash', currency: 'JPY'});
  assert.deepEqual(said(await run('transaction.create', spend(yen, 1_000.5))), [400, 'invalid_request', 'originalAmount']);
  await create(spend(card, 23_550, {originalCurrency: 'JPY', originalAmount: 1_000, isEstimate: true}));
  assert.equal(await balanceOf(card), -23_550);
  await create(spend(yen, 1_000, {originalCurrency: 'JPY', bahtAmount: 23_000}));
  assert.equal(await balanceOf(yen), -1_000);
  assert.deepEqual((await list(`accountId=${card}&show=estimates`)).transactions.map(item => item.isEstimate), [true]);
  assert.equal((await list(`accountId=${yen}&show=estimates`)).transactions.length, 0);
});
test('a transfer moves both accounts, in one currency or two, and many at once never block each other', async () => {
  const [one, two, dollars] = [await addAccount('One'), await addAccount('Two'), await addAccount('Dollars', {currency: 'USD'})];
  await create(move(one, dollars, 340_000, 10_000));
  assert.deepEqual([await balanceOf(one), await balanceOf(dollars)], [-340_000, 10_000]);
  const databases = Array.from({length: 4}, () => createDatabase(apiSettings)), user = {userId: kimId} as User;
  try {
    // Both directions at once, and edits that turn a transfer round: the order in which accounts are taken is what matters.
    const turned = await Promise.all(Array.from({length: 8}, () => create(move(one, two, 10))));
    const commands = [...Array.from({length: 24}, (_, index) => parseCommand({requestId: randomUUID(), operation: 'transaction.create', data: index % 2 ? move(one, two, 100) : move(two, one, 30)})),
      ...turned.map(({transactionId}) => parseCommand({requestId: randomUUID(), operation: 'transaction.update', data: {transactionId, occurredOn: day, accountId: two, toAccountId: one, accountAmount: 10, toAmount: 10, isEstimate: false, note: null}, expectedVersion: 1}))];
    await Promise.all(commands.map((command, index) => runCommand(databases[index % 4], user, command)));
  } finally { await Promise.all(databases.map(each => each.end())); }
  assert.deepEqual([await balanceOf(one), await balanceOf(two)], [-340_000 - 1200 + 360 + 80, 1200 - 360 - 80]);
});
test('a deadlock with someone else at the database is answered as busy, and the same request works again', async () => {
  const [low, high] = [await addAccount('Low'), await addAccount('High')].sort(), blocker = await connectOwner(), data = move(low, high, 100), requestId = randomUUID();
  const hold = (id: string) => blocker.query('SELECT 1 FROM app.accounts WHERE account_id = $1 FOR UPDATE', [id]);
  await blocker.query('BEGIN');
  await hold(high);
  const blocked = run('transaction.create', data, undefined, requestId);
  // The API waited first, so the database breaks the circle on its side.
  await new Promise(resolve => setTimeout(resolve, 300));
  const crossing = hold(low);
  assert.deepEqual(said(await blocked), [503, 'service_unavailable']);
  await crossing;
  await blocker.query('ROLLBACK');
  await blocker.end();
  assert.deepEqual([await count('transactions WHERE transaction_id = $1', [data.transactionId]), await count('commands WHERE request_id = $1', [requestId])], [0, 0]);
  assert.equal((await run('transaction.create', data, undefined, requestId)).status, 200);
});
test('wrong, missing and foreign fields are refused by name', async () => {
  const [wallet, other, yen] = [await addAccount('Strict'), await addAccount('Strict two'), await addAccount('Strict yen', {currency: 'JPY'})], good = spend(wallet, 100);
  const tomorrow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const cases: [object, string][] = [
    [{...good, kind: 'gift'}, 'kind'], [{...good, categoryId: undefined}, 'categoryId'], [{...good, isEstimate: undefined}, 'isEstimate'], [{...good, isEstimate: 'true'}, 'isEstimate'], [{...good, toAccountId: other}, 'toAccountId'], [{...good, targetBalance: 5}, 'targetBalance'], [{...good, note: undefined}, 'note'],
    [{...good, originalAmount: '100'}, 'originalAmount'], [{...good, originalAmount: 0}, 'originalAmount'], [{...good, originalAmount: 1e12}, 'originalAmount'], [{...good, accountAmount: -100}, 'accountAmount'], [{...good, accountAmount: 0}, 'accountAmount'], [{...good, accountAmount: 99}, 'accountAmount'], [{...good, bahtAmount: 99}, 'bahtAmount'], [{...good, isEstimate: true}, 'isEstimate'],
    [{...good, originalCurrency: 'XXX'}, 'originalCurrency'], [{...good, ownerUserId: leeId}, 'data'],
    [{...good, occurredOn: '2026-02-30'}, 'occurredOn'], [{...good, occurredOn: '2026-3-1'}, 'occurredOn'], [{...good, occurredOn: '1999-12-31'}, 'occurredOn'], [{...good, occurredOn: tomorrow(2)}, 'occurredOn'],
    [{...good, note: 'two\tcells'}, 'note'], [{...good, note: 'two\u2028lines'}, 'note'], [{...good, note: 'hid\u200Bden'}, 'note'], [{...good, note: ' '}, 'note'], [{...good, note: 'x'.repeat(201)}, 'note'],
    [move(wallet, wallet, 5), 'toAccountId'], [move(wallet, other, 5, 6), 'toAmount'], [move(wallet, other, 5, 5, {isEstimate: true}), 'isEstimate'], [{...move(wallet, yen, 5, 6), categoryId: expense}, 'categoryId'],
    [open(wallet, 0), 'accountAmount'], [{...correct(wallet, 5), accountAmount: 5}, 'accountAmount'],
  ];
  for (const [data, field] of cases) assert.deepEqual(said(await run('transaction.create', data)), [400, 'invalid_request', field], JSON.stringify(data));
  assert.deepEqual(said(await run('transaction.create', {...good, categoryId: income})), [404, 'not_found', 'categoryId']);
  assert.equal(await count('transactions t JOIN app.entries e USING (transaction_id) WHERE account_id = ANY($1)', [[wallet, other, yen]]), 0);
  await create({...good, occurredOn: tomorrow(1), note: 'ข้าว 👩‍👩‍👧 กาแฟ'});
  assert.deepEqual(said(await run('transaction.create', good)), [400, 'invalid_request', 'transactionId']);
  assert.deepEqual(said(await run('transaction.update', good, 1)), [400, 'invalid_request', 'data']);
  assert.deepEqual(said(await run('transaction.update', {...edited(move(wallet, other, 5)), transactionId: good.transactionId}, 1)), [400, 'invalid_request', 'categoryId']);
  const {code, field, requestId, ...rest} = (await run('transaction.create', {...good, transactionId: randomUUID(), bahtAmount: 1})).body as object as Record<string, unknown>;
  assert.deepEqual([code, field, rest], ['invalid_request', 'bahtAmount', {}]);
});
test('pages have no gaps and no repeats when rows share a moment, or when a row arrives in between', async () => {
  const wallet = await addAccount('Paged');
  // Three at exactly the same microsecond, and others that differ from them in microseconds only.
  const made: string[] = [];
  for (const time of ['123456', '123456', '123456', '123457', '123455', '123000', '999999', '123999']) made.push((await asOwner(`
    WITH parent AS (INSERT INTO app.transactions (transaction_id, owner_user_id, kind, occurred_on, created_at, created_by, updated_by) VALUES ($1, $2, 'adjustment', $3, $4, $2, $2) RETURNING transaction_id, owner_user_id)
    INSERT INTO app.entries (transaction_id, transaction_owner_user_id, owner_user_id, line_no, account_id, amount) SELECT transaction_id, owner_user_id, owner_user_id, 1, $5, 7 FROM parent RETURNING transaction_id AS id`, [randomUUID(), kimId, day, `2026-03-10T10:00:00.${time}Z`, wallet]))[0].id);
  for (const occurredOn of ['2026-03-09', day, '2026-03-11']) await create(spend(wallet, 5, {occurredOn}));
  const expected = (await asOwner('SELECT transaction_id AS id FROM app.transactions JOIN app.entries USING (transaction_id) WHERE account_id = $1 ORDER BY occurred_on DESC, app.transactions.created_at DESC, transaction_id DESC', [wallet])).map(row => row.id);
  for (const limit of [1, 2, 3, 100]) {
    const seen: unknown[] = [];
    for (let cursor: string | null = ''; cursor !== null;) {
      const page = await list(`accountId=${wallet}&limit=${limit}${cursor && `&before=${cursor}`}`);
      assert.ok(page.transactions.length <= limit);
      seen.push(...page.transactions.map(item => item.transactionId));
      cursor = page.nextCursor;
    }
    assert.deepEqual(seen, expected, `limit ${limit}`);
  }
  const first = await list(`accountId=${wallet}&limit=5`);
  await create(spend(wallet, 77));
  const rest = await list(`accountId=${wallet}&before=${first.nextCursor}`);
  assert.deepEqual([...first.transactions, ...rest.transactions].map(item => item.transactionId), expected);
  // Deleted ones and estimates have pages of their own.
  for (const transactionId of made.slice(0, 3)) await run('transaction.void', {transactionId}, 1);
  const deleted = await list(`accountId=${wallet}&show=deleted&limit=2`);
  assert.equal((await list(`accountId=${wallet}&show=deleted&limit=2&before=${deleted.nextCursor}`)).transactions.length, 1);
  assert.equal((await list(`accountId=${wallet}`)).transactions.length, 9);
});
test('a list is by the day of the entry and then by when it was entered, the newest first, whatever was entered or changed last', async () => {
  const wallet = await addAccount('Ordered'), days = ['2026-01-05', '2026-01-20', '2026-01-05', '2026-01-01', '2026-01-20'], made: string[] = [];
  for (const occurredOn of days) made.push((await create(spend(wallet, 5, {occurredOn}))).transactionId as string);
  const names = async (query = '') => (await list(`accountId=${wallet}${query}`)).transactions.map(item => made.indexOf(item.transactionId as string)).join('');
  assert.equal(await names(), '41203');
  // A change of something else leaves it where it is, and one of the day moves it among those of the new day by when it was entered.
  const move = (index: number, occurredOn: string, version = 1) => run('transaction.update', edited(spend(wallet, 6, {transactionId: made[index], occurredOn})), version);
  assert.equal((await move(0, days[0])).status, 200);
  assert.equal(await names(), '41203');
  assert.equal((await move(3, '2026-01-20')).status, 200);
  assert.equal(await names(), '43120');
  for (const index of [2, 4, 0]) assert.equal((await run('transaction.void', {transactionId: made[index]}, index ? 1 : 2)).status, 200);
  assert.deepEqual([await names(), await names('&show=deleted')], ['31', '420']);
});
test('a period has both its days, with an account and the deleted ones, page by page', async () => {
  const wallet = await addAccount('Dated'), days = ['2026-02-01', '2026-02-02', '2026-02-02', '2026-02-03', '2026-02-04'], made: string[] = [];
  for (const occurredOn of days) made.push((await create(spend(wallet, 5, {occurredOn}))).transactionId as string);
  const names = async (query: string, limit = 50) => {
    let found = '', cursor: string | null = '';
    for (; cursor !== null;) {const page = await list(`accountId=${wallet}&limit=${limit}${query}${cursor && `&before=${cursor}`}`); found += page.transactions.map(item => made.indexOf(item.transactionId as string)).join(''); cursor = page.nextCursor}
    return found;
  };
  for (const limit of [1, 2, 50]) {
    assert.deepEqual(await Promise.all(['&from=2026-02-02&to=2026-02-03', '&from=2026-02-03', '&to=2026-02-02', '&from=2026-02-02&to=2026-02-02', '&from=2026-02-05', ''].map(query => names(query, limit))), ['321', '43', '210', '21', '', '43210'], `limit ${limit}`);
  }
  for (const index of [2, 4]) await run('transaction.void', {transactionId: made[index]}, 1);
  assert.deepEqual([await names('&show=deleted&from=2026-02-01&to=2026-02-03'), await names('&from=2026-02-02&to=2026-02-04')], ['2', '31']);
  // Without an account, and as someone else sees it in the view.
  assert.deepEqual((await list('from=2026-02-02&to=2026-02-03')).transactions.map(item => item.transactionId), [made[3], made[1]]);
  assert.deepEqual((await list(`from=2026-02-02&to=2026-02-03&as=${kimId}`, lee)).transactions.map(item => item.transactionId), [made[3], made[1]]);
  const category = `categoryId=${expense}&month=2026-02`;
  for (const [query, field] of [['from=2026-02-30', 'from'], ['from=', 'from'], ['to=x', 'to'], ['from=2026-02-02&to=2026-02-01', 'to'], ['from=2026-02-02&from=2026-02-03', 'query'], [`${category}&from=2026-02-01`, 'query'], [`${category}&to=2026-02-01`, 'query']]) assert.deepEqual(said(await call(`/api/transactions?${query}`)), [400, 'invalid_request', field], query);
});
test('a wrong list or hint question is refused by name', async () => {
  const cursor = (...place: unknown[]) => Buffer.from(JSON.stringify(place)).toString('base64url'), id = randomUUID();
  const cases = [['transactions?limit=0', 'limit'], ['transactions?limit=101', 'limit'], ['transactions?show=all', 'show'], ['transactions?accountId=x', 'accountId'], ['transactions?before=x', 'before'], ['transactions?includeVoided=1', 'query'], ['transactions?limit=5&limit=6', 'query'],
    [`transactions?before=${cursor('2026-02-30', '2026-01-01T00:00:00.000000Z', id)}`, 'before'], [`transactions?before=${cursor(day, '2026-01-01', id)}`, 'before'], [`transactions?before=${cursor(day, '2026-01-01T00:00:00.000000Z', "'")}`, 'before'],
    ['rate-hint?from=THB', 'to'], ['rate-hint?from=thb&to=JPY', 'from'], ['accounts?x=1', 'query'], ['session?x=1', 'query']];
  for (const [path, field] of cases) assert.deepEqual(said(await call(`/api/${path}`)), [400, 'invalid_request', field], path);
});
test('the hint is the latest exchange of the person, in either direction', async () => {
  const [baht, euros] = [await addAccount('Hint baht'), await addAccount('Hint euros', {currency: 'EUR'})], hint = async (from: string, to: string, email = kim) => (await call(`/api/rate-hint?from=${from}&to=${to}`, {}, email)).body as object;
  assert.equal(await hint('EUR', 'THB'), null);
  await create(move(baht, euros, 380_000, 10_000, {occurredOn: '2026-02-01'}));
  assert.deepEqual(await hint('EUR', 'THB'), {fromAmount: 10_000, toAmount: 380_000, occurredOn: '2026-02-01'});
  assert.deepEqual(await hint('THB', 'EUR'), {fromAmount: 380_000, toAmount: 10_000, occurredOn: '2026-02-01'});
  const later = await create(spend(euros, 500, {originalCurrency: 'EUR', bahtAmount: 19_500, occurredOn: '2026-02-02'}));
  await create(spend(baht, 19_000, {originalCurrency: 'EUR', originalAmount: 490, occurredOn: '2026-01-31'}));
  assert.deepEqual(await hint('EUR', 'THB'), {fromAmount: 500, toAmount: 19_500, occurredOn: '2026-02-02'});
  await run('transaction.void', {transactionId: later.transactionId}, 1);
  assert.deepEqual(await hint('EUR', 'THB'), {fromAmount: 10_000, toAmount: 380_000, occurredOn: '2026-02-01'});
  assert.equal(await hint('EUR', 'THB', lee), null);
});
test('recent use goes by when it was entered, and leaves out openings, corrections and deleted entries', async () => {
  const [wallet, savings] = [await addAccount('Used'), await addAccount('Savings')], used = async (accountId: string) => (await call('/api/accounts')).body.accounts.find(item => item.accountId === accountId)?.lastUsedAt;
  const uses = async () => Number((await call('/api/categories')).body.categories.find(item => item.categoryId === expense)?.recentCount);
  await create(open(wallet, 10_000));
  await create(correct(wallet, 9_000));
  assert.equal(await used(wallet), null);
  const opened = async (accountId: string) => (await call('/api/accounts')).body.accounts.find(item => item.accountId === accountId)?.hasOpening;
  assert.deepEqual([await opened(wallet), await opened(savings)], [true, false]);
  const before = await uses(), old = await create(spend(wallet, 5, {occurredOn: '2020-01-01'}));
  assert.deepEqual([await used(wallet), await uses()], [old.createdAt, before + 1]);
  const moved = await create(move(wallet, savings, 5));
  assert.deepEqual([await used(wallet), await used(savings)], [moved.createdAt, moved.createdAt]);
  await run('transaction.void', {transactionId: old.transactionId}, 1);
  assert.equal(await uses(), before);
});

/* ---------- The other person ---------- */

test('two people work at the same moment, and each account keeps its own exact balance', async () => {
  const people = [kim, lee], cards = await Promise.all(people.map(email => addAccount('Same card', {accountType: 'card'}, email))), wallets = await Promise.all(people.map(email => addAccount('Same wallet', {}, email)));
  const save = async (person: number, data: object) => {
    const answer = await runAs(people[person], 'transaction.create', data);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    return answer.body.record;
  };
  const both = async <T>(work: (person: number) => Promise<T>) => Promise.all([0, 1].map(work));
  const balances = () => both(async person => [await balanceOf(cards[person], people[person]), await balanceOf(wallets[person], people[person])]);
  await both(person => save(person, open(cards[person], person ? -500 : -10_000)));
  await both(async person => assert.deepEqual(said(await runAs(people[person], 'transaction.create', open(cards[person], 1))), [409, 'opening_exists']));
  await both(person => Promise.all([...Array.from({length: 6}, () => save(person, spend(cards[person], 10 + person))), save(person, move(cards[person], wallets[person], 100)), save(person, move(wallets[person], cards[person], 30))]));
  assert.deepEqual(await balances(), [[-10_130, 70], [-636, 70]]);
  const corrected = await both(person => Promise.all([save(person, correct(cards[person], person ? 0 : -2_000)), save(person, correct(wallets[person], 71))]));
  assert.deepEqual(corrected.map(records => records.map(record => record.entries[0].amount)), [[8_130, 1], [636, 1]]);
  assert.deepEqual(await balances(), [[-2_000, 71], [0, 71]]);
});
test("a super user changes an account's details without waiting for, or noticing, what is being entered in it", async () => {
  const [wallet, bank] = [await addAccount('Busy'), await addAccount('Busy too')];
  const save = await holdOpen(kimId, move(wallet, bank, 5));
  for (const accountId of [wallet, bank]) {
    assert.equal((await runAs(lee, 'account.update', {accountId, name: `Busy ${accountId}`, accountType: 'cash'}, 1)).status, 200);
    assert.equal((await runAs(lee, 'account.archive', {accountId}, 2)).status, 200);
    assert.deepEqual(said(await runAs(lee, 'transaction.create', spend(accountId, 5))), [404, 'not_found', 'accountId']);
  }
  // It was still unsaved all the time.
  assert.equal(await balanceOf(wallet), 0);
  await save();
  assert.deepEqual([await balanceOf(wallet), await balanceOf(bank)], [-5, 5]);
});
test("another person's accounts and transactions are answered like ones that do not exist, for every route and command", async () => {
  for (const [me, them, amount] of [[kim, lee, 97_531], [lee, kim, 86_421]] as const) {
    const theirAccount = await addAccount(`Theirs from ${me}`, {}, them), theirEntry = spend(theirAccount, amount, {note: `Kept by ${amount}`}), mine = await addAccount(`Mine from ${me}`, {}, me), myEntry = spend(mine, 100);
    await runAs(them, 'transaction.create', theirEntry);
    await runAs(me, 'transaction.create', myEntry);
    const attempts = (accountId: string, transactionId: string): [string, object, number?][] => [
      ['transaction.create', spend(accountId, 5)], ['transaction.create', open(accountId, 5)], ['transaction.create', correct(accountId, 5)], ['transaction.create', correct(accountId, 0)], ['transaction.create', move(accountId, mine, 5)],
      ['transaction.update', edited(myEntry, {accountId}), 1], ['transaction.update', edited(theirEntry, {transactionId}), 1], ['transaction.update', edited(theirEntry, {transactionId, accountId: mine}), 9], ['transaction.void', {transactionId}, 1], ['transaction.restore', {transactionId}, 1],
    ];
    // Of these two only: the other test files run at the same time.
    const state = () => asOwner('SELECT (SELECT jsonb_agg(t ORDER BY transaction_id) FROM app.transactions t WHERE owner_user_id = ANY($1) OR counterparty_user_id = ANY($1)) AS t, (SELECT jsonb_agg(e ORDER BY transaction_id, line_no) FROM app.entries e WHERE owner_user_id = ANY($1) OR transaction_owner_user_id = ANY($1)) AS e', [[kimId, leeId]]);
    const before = await state(), missing = attempts(randomUUID(), randomUUID());
    for (const [index, [operation, data, version]] of attempts(theirAccount, theirEntry.transactionId).entries()) {
      const answer = await runAs(me, operation, data, version);
      assert.deepEqual([answer.status, answer.body.code, answer.body.current], [404, 'not_found', undefined], `${operation} ${index}`);
      assert.deepEqual(said(await runAs(me, operation, missing[index][1], version)), said(answer), `${operation} ${index}`);
    }
    // A made-up id that is taken says no more than that the id is no good.
    assert.deepEqual(said(await runAs(me, 'transaction.create', {...myEntry, transactionId: theirEntry.transactionId})), [400, 'invalid_request', 'transactionId']);
    assert.deepEqual(await state(), before);
    assert.equal((await list(`accountId=${theirAccount}`, me)).transactions.length, 0);
    // Ids are left out: they hold every number by chance sooner or later.
    for (const path of ['accounts', 'categories', 'session', 'transactions?limit=100', 'transactions?show=deleted', 'transactions?show=estimates']) assert.doesNotMatch(JSON.stringify((await call(`/api/${path}`, {}, me)).body).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id'), new RegExp(String(amount)), path);
  }
});
test("whatever the owner does in an account, a super user's lists and answers stay the same outside the view", async () => {
  const [used, second, mine] = [await addAccount('Watched'), await addAccount('Watched too', {currency: 'EUR'}), await addAccount('Watching', {}, lee)], name = {accountId: used, name: 'Watched', accountType: 'bank'};
  const paths = ['session', 'accounts', `other-accounts?userId=${kimId}`, 'categories', 'transactions?limit=100', 'transactions?show=deleted&limit=100', 'transactions?show=estimates', `transactions?accountId=${used}`, 'rate-hint?from=EUR&to=THB', 'rate-hint?from=VND&to=THB'];
  let version = 1, known: Set<string> | null = null;
  const everything = async () => {
    const answers: Answer[] = await Promise.all(paths.map(path => call(`/api/${path}`, {}, lee)));
    // Categories are everyone's, and another test file adds and renames some meanwhile. How often each was used is about a person.
    const list = answers[paths.indexOf('categories')].body as object as {categories: {categoryId: string; recentCount: number}[]}, now = new Set(list.categories.map(({categoryId}) => categoryId)), ids = known ?? now;
    known = ids;
    assert.ok(ids.size);
    list.categories = list.categories.filter(({categoryId}) => ids.has(categoryId)).map(({categoryId, recentCount}) => ({categoryId, recentCount})).sort((a, b) => a.categoryId < b.categoryId ? -1 : 1);
    for (const [operation, data, expected] of [
      ['transaction.create', open(used, 1)], ['transaction.create', correct(used, 0)], ['transaction.create', spend(used, 1)], ['transaction.create', move(mine, used, 5, 6)],
      ['account.create', {...account('New'), accountId: used}], ['account.create', account('Watched', {ownerUserId: kimId})], ['account.update', {...name, currency: 'USD'}, version], ['account.update', {...name, name: 'Watched too'}, version], ['account.archive', {accountId: used}, 99],
      ['account.update', {...name, accountType: 'loan'}, version], ['account.archive', {accountId: used}, version + 1], ['account.restore', {accountId: used}, version + 2],
    ] as [string, object, number?][]) answers.push(await runAs(lee, operation, data, expected));
    version += 3;
    // The changes to the account in this round itself are left out, and people whom another test file adds meanwhile.
    return JSON.parse(JSON.stringify(answers, (key, value) => key === 'people' ? value.filter(({userId}: {userId: string}) => [kimId, leeId].includes(userId)) : ['requestId', 'updatedAt', 'version'].includes(key) ? '' : key === 'archivedAt' ? value !== null : key === 'accountType' && value === 'loan' ? 'bank' : value));
  };
  const before = await everything(), theirs: Transaction[] = [];
  assert.deepEqual(before.slice(paths.length).map((answer: Answer) => answer.body.code), ['not_found', 'not_found', 'not_found', 'invalid_request', 'invalid_request', 'name_taken', 'invalid_request', 'name_taken', 'version_conflict', undefined, undefined, undefined]);
  const entries = [open(used, -50), open(second, 70), spend(used, 5, {originalCurrency: 'EUR', originalAmount: 1, isEstimate: true}), move(used, second, 10, 1), correct(used, 4)];
  const steps = [
    async () => {for (const data of entries) theirs.push((await run('transaction.create', data)).body.record)},
    async () => {theirs[2] = (await run('transaction.update', edited(entries[2], {accountId: second, originalAmount: 9, accountAmount: 9, bahtAmount: 300, isEstimate: false}), 1)).body.record},
    async () => {for (const [index, {transactionId, version: from}] of theirs.entries()) theirs[index] = (await run('transaction.void', {transactionId}, Number(from))).body.record},
    async () => {for (const [index, {transactionId, version: from}] of theirs.entries()) theirs[index] = (await run('transaction.restore', {transactionId}, Number(from))).body.record},
  ];
  for (const [index, step] of steps.entries()) {
    await step();
    assert.ok(theirs.length === 5 && theirs.every(record => record?.version), `step ${index}`);
    assert.deepEqual(await everything(), before, `step ${index}`);
  }
});
test('a transfer to the other person is one record, and each side sees its own part of it', async () => {
  const from = await addAccount('Kims secret'), [savings, dollars] = [await addAccount('Lees savings', {}, lee), await addAccount('Lees dollars', {currency: 'USD'}, lee)];
  const data = move(from, dollars, 354_321, 10_000, {isEstimate: true, note: 'Rent'}), {transactionId} = data, requestId = randomUUID();
  const answers = await Promise.all(Array.from({length: 4}, () => run('transaction.create', data, undefined, requestId)));
  assert.deepEqual([answers.map(answer => answer.status), answers.filter(answer => !answer.body.replayed).length], [Array(4).fill(200), 1]);
  const seen = async (email: string, query = 'limit=100') => (await list(query, email)).transactions.find(item => item.transactionId === transactionId);
  const balances = async () => [await balanceOf(from), await balanceOf(savings, lee), await balanceOf(dollars, lee)];
  const {createdAt, updatedAt, ...record} = answers[0].body.record, shared = {transactionId, kind: 'transfer', ownerUserId: kimId, counterpartyUserId: leeId, occurredOn: day, categoryId: null, originalCurrency: null, originalAmount: null, bahtAmount: null, goldPrice: null, isEstimate: true, merchant: null, note: 'Rent', voidedAt: null, version: 1, enteredBy: null, changedBy: null, workId: null, workedOn: null, workVersion: null, workCreatedAt: null};
  assert.deepEqual(record, {...shared, entries: [{lineNo: 1, accountId: from, amount: -354_321}, {lineNo: 2, accountId: dollars, amount: 10_000, accountName: 'Lees dollars', currency: 'USD'}]});
  assert.deepEqual(await seen(kim), {createdAt, updatedAt, ...record});
  assert.deepEqual(await seen(lee), {createdAt, updatedAt, ...shared, entries: [{lineNo: 2, accountId: dollars, amount: 10_000}]});
  assert.deepEqual(await balances(), [-354_321, 0, 10_000]);
  assert.deepEqual([Boolean(await seen(kim, 'show=estimates')), Boolean(await seen(lee, 'show=estimates'))], [true, false]);
  // Money that comes in is not something the receiver entered, so it changes no order of theirs and suggests no exchange.
  assert.equal((await call('/api/accounts', {}, lee)).body.accounts.find(item => item.accountId === dollars)?.lastUsedAt, null);
  assert.equal(await call('/api/rate-hint?from=THB&to=USD', {}, lee).then(({body}) => (body as object as {fromAmount?: number} | null)?.fromAmount === 354_321), false);
  // The other's account is no list of one's own.
  assert.equal((await list(`accountId=${dollars}`)).transactions.length, 0);
  assert.equal((await list(`accountId=${dollars}`, lee)).transactions.length, 1);

  // Nothing the receiver is told, in a list, a refusal or a view, has the sender's account or the amount that was sent.
  const secret = new RegExp(`${from}|Kims secret|354321|700000`), told: Answer[] = [];
  const asReceiver = async () => {
    for (const path of ['accounts', 'session', 'transactions?limit=100', 'transactions?show=deleted&limit=100', 'transactions?show=estimates&limit=100', `transactions?accountId=${dollars}`, `transactions?accountId=${from}`, 'rate-hint?from=USD&to=THB']) told.push(await call(`/api/${path}`, {}, lee));
    for (const version of [1, 2, 3, 9]) for (const [operation, change] of [['transaction.update', {...edited(data), accountId: savings, toAccountId: dollars}], ['transaction.update', {...edited(data), note: 'Mine'}], ['transaction.void', {transactionId}], ['transaction.restore', {transactionId}]] as const) {
      const answer = await runAs(lee, operation, change, version), {requestId: _, ...rest} = answer.body as object as Record<string, unknown>;
      assert.deepEqual([answer.status, rest], [403, {code: 'not_yours'}], `${operation} ${version}`);
    }
    told.push(await runAs(lee, 'transaction.create', {...spend(savings, 5), transactionId}));
    // The super user's own account list of Kim has the name, but that is another question.
    for (const answer of told.splice(0)) assert.doesNotMatch(JSON.stringify(answer.body), secret);
  };
  await asReceiver();
  // Every change by the sender arrives on both sides, once.
  const update = async (more: object, version: number) => {const answer = await run('transaction.update', edited(data, more), version); assert.equal(answer.status, 200, JSON.stringify(answer.body)); return answer.body.record};
  await update({accountAmount: 700_000, toAmount: 20_000, isEstimate: false}, 1);
  assert.deepEqual([await balances(), (await seen(lee))?.version, (await seen(lee))?.isEstimate], [[-700_000, 0, 20_000], 2, false]);
  const moved = await update({toAccountId: savings, accountAmount: 900, toAmount: 900, isEstimate: false}, 2);
  assert.deepEqual([moved.counterpartyUserId, moved.entries[1]], [leeId, {lineNo: 2, accountId: savings, amount: 900, accountName: 'Lees savings', currency: 'THB'}]);
  assert.deepEqual([await balances(), (await seen(lee))?.entries], [[-900, 900, 0], [{lineNo: 2, accountId: savings, amount: 900}]]);
  assert.equal((await run('transaction.void', {transactionId}, 3)).status, 200);
  assert.deepEqual([await balances(), await seen(kim), await seen(lee)], [[0, 0, 0], undefined, undefined]);
  // Both find it among the deleted ones, each with their own part. Only an estimate is no business of the receiver.
  const [gone, goneForLee] = [await seen(kim, 'show=deleted&limit=100'), await seen(lee, 'show=deleted&limit=100')];
  assert.ok(gone?.voidedAt && gone.voidedAt === goneForLee?.voidedAt);
  assert.deepEqual([gone.entries.length, goneForLee?.entries], [2, [{lineNo: 2, accountId: savings, amount: 900}]]);
  await asReceiver();
  assert.equal((await run('transaction.restore', {transactionId}, 4)).status, 200);
  assert.deepEqual([await balances(), (await seen(lee))?.version], [[-900, 900, 0], 5]);
  assert.equal(await count("audit_log WHERE table_name = 'entries' AND record_id = $1", [transactionId]), 6);
});
test('the view shows a transfer between the two as the viewed person sees it', async () => {
  const [hers, his] = [await addAccount('Lee private', {}, lee), await addAccount('Kim open')];
  const sent = move(his, hers, 111), received = move(hers, his, 222);
  await create(sent);
  assert.equal((await runAs(lee, 'transaction.create', received)).status, 200);
  const [viewed, own] = [await list(`as=${kimId}&limit=100`, lee), await list('limit=100')].map(({transactions}) => [sent, received].map(({transactionId}) => transactions.find(item => item.transactionId === transactionId)));
  assert.deepEqual(viewed, own);
  assert.deepEqual(viewed.map(item => item?.entries.map(entry => [entry.lineNo, (entry as {accountName?: string}).accountName])), [[[1, undefined], [2, 'Lee private']], [[2, undefined]]]);
  assert.equal((await call(`/api/accounts?as=${kimId}`, {}, lee)).body.accounts.find(item => item.accountId === his)?.balance, 111);
});
test('a transfer goes to an open account, and stays with the person who was shown it', async () => {
  const [mine, mine2, theirs, theirs2, closed] = [await addAccount('Sending'), await addAccount('Sending too'), await addAccount('Target', {}, lee), await addAccount('Target two', {}, lee), await addAccount('Target closed', {}, lee)];
  const left = await addPerson('kim-left@example.test', 'Left', {active: false}), leftId = randomUUID();
  await asOwner("INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) VALUES ($1, 'Left', 'bank', 'THB', $2, $2, $2)", [leftId, left]);
  await runAs(lee, 'account.archive', {accountId: closed}, 1);
  const shared = move(mine, theirs, 50), own = move(mine, mine2, 60), refused = [400, 'invalid_request', 'toAccountId'];
  await create(shared);
  await create(own);
  // A closed account, one of a person who left and one that does not exist answer alike.
  for (const toAccountId of [closed, leftId, randomUUID()]) {
    const answers = [await run('transaction.create', move(mine, toAccountId, 5)), await run('transaction.update', edited(shared, {toAccountId}), 1), await run('transaction.update', edited(own, {toAccountId}), 1)];
    for (const answer of answers) assert.deepEqual([said(answer), Object.keys(answer.body).sort()], [refused, ['code', 'field', 'requestId']]);
  }
  // Not from the other person to oneself, nor the other way round.
  assert.deepEqual(said(await run('transaction.update', edited(shared, {toAccountId: mine2}), 1)), refused);
  assert.deepEqual(said(await run('transaction.update', edited(own, {toAccountId: theirs}), 1)), refused);
  // Money only ever comes in.
  for (const toAmount of [-50, 0]) for (const accountAmount of [50, -50]) assert.ok(['toAmount', 'accountAmount'].includes(String((await run('transaction.create', move(mine, theirs, accountAmount, toAmount))).body.field)));
  // Closed later, the account the transfer went to can stay, with its name. The sender's own can be another one.
  await runAs(lee, 'account.archive', {accountId: theirs}, 1);
  const kept = await run('transaction.update', edited(shared, {accountId: mine2, accountAmount: 70, toAmount: 70}), 1);
  assert.deepEqual([kept.status, (kept.body.record.entries[1] as {accountName?: string}).accountName], [200, 'Target']);
  assert.deepEqual([await balanceOf(mine), await balanceOf(mine2), await balanceOf(theirs, lee)], [-60, -10, 70]);
  assert.equal((await run('transaction.update', edited(shared, {toAccountId: theirs2}), 2)).status, 200);
  assert.deepEqual(said(await run('transaction.update', edited(shared), 3)), refused);
  assert.deepEqual([await balanceOf(theirs, lee), await balanceOf(theirs2, lee)], [0, 50]);
});
test('two people who send to each other at once never block each other, and a correction counts what arrives', async () => {
  const [mine, theirs] = [await addAccount('Crossing'), await addAccount('Crossing', {}, lee)], databases = Array.from({length: 4}, () => createDatabase(apiSettings));
  try {
    await Promise.all(Array.from({length: 24}, (_, index) => {
      const mineFirst = index % 2 === 0;
      return runCommand(databases[index % 4], {userId: mineFirst ? kimId : leeId} as User, parseCommand({requestId: randomUUID(), operation: 'transaction.create', data: mineFirst ? move(mine, theirs, 100) : move(theirs, mine, 30)}));
    }));
  } finally { await Promise.all(databases.map(each => each.end())); }
  assert.deepEqual([await balanceOf(mine), await balanceOf(theirs, lee)], [-840, 840]);
  // The receiver corrects while a transfer to the same account is entered but not saved yet.
  const save = await holdOpen(kimId, move(mine, theirs, 60));
  let settled = false;
  const correction = runAs(lee, 'transaction.create', correct(theirs, 1_000)).finally(() => {settled = true});
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(settled, false);
  await save();
  assert.equal((await correction).body.record.entries[0].amount, 100);
  assert.deepEqual([await balanceOf(mine), await balanceOf(theirs, lee)], [-900, 1_000]);
});
test('only a super user opens the read-only view, and it holds only the other person', async () => {
  const viewable = ['accounts', 'categories', 'transactions'];
  for (const path of viewable) {
    assert.deepEqual(said(await call(`/api/${path}?as=${leeId}`)), [404, 'not_found'], path);
    for (const as of [randomUUID(), 'x', '', leeId, `${kimId}&as=${kimId}`]) assert.deepEqual(said(await call(`/api/${path}?as=${as}`, {}, lee)), [404, 'not_found'], `${path} ${as}`);
    const own = await call(`/api/${path}`), seen = await call(`/api/${path}?as=${kimId}`, {}, lee), {viewing, ...rest} = seen.body;
    assert.deepEqual(viewing, {userId: kimId, displayName: 'Kim'});
    assert.deepEqual(rest, own.body, path);
  }
  // The view and one's own list each have the accounts of one person only.
  const accountId = await addAccount('Seen in the view');
  await create(spend(accountId, 250));
  const theirs = (await call(`/api/accounts?as=${kimId}`, {}, lee)).body.accounts.find(item => item.accountId === accountId);
  assert.equal(theirs?.balance, -250);
  for (const [path, email, whose] of [[`accounts?as=${kimId}`, lee, kimId], ['accounts', kim, kimId], ['accounts', lee, leeId]]) {
    const {accounts} = (await call(`/api/${path}`, {}, email)).body;
    assert.ok(accounts.length > 2 && accounts.every(item => item.ownerUserId === whose && typeof item.balance === 'number'), path);
  }
  assert.deepEqual((await list(`as=${kimId}&accountId=${accountId}&limit=1`, lee)).transactions, (await list(`accountId=${accountId}&limit=1`)).transactions);
  assert.deepEqual(said(await call(`/api/other-accounts?as=${kimId}`, {}, lee)), [400, 'invalid_request', 'query']);
  // A change never names a person.
  const changes: [string, object, number?][] = [['account.create', account('For Kim')], ['account.update', {accountId, name: 'For Kim', accountType: 'bank'}, 1], ['account.archive', {accountId}, 1], ['account.restore', {accountId}, 1], ['transaction.create', spend(accountId, 5)]];
  for (const [operation, data, expectedVersion] of changes) {
    const command = {requestId: randomUUID(), operation, data, expectedVersion}, init = {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(command)};
    assert.deepEqual(said(await call(`/api/commands?as=${kimId}`, init, lee)), [400, 'invalid_request', 'query'], operation);
    assert.deepEqual(said(await post({...command, as: kimId}, lee)), [400, 'invalid_request', 'body'], operation);
  }
  assert.equal(await count('accounts WHERE account_id = $1 AND version = 1', [accountId]), 1);
  assert.equal(await count("accounts WHERE name = 'For Kim'"), 0);
  // The settings of that person that show in what they see, and nothing else of them.
  const settings = (as: string, email = lee) => call(`/api/session?as=${as}`, {}, email), mine = (await call('/api/session')).body;
  assert.deepEqual((await settings(kimId)).body, {viewing: {userId: kimId, displayName: 'Kim'}, user: {userId: kimId, displayName: 'Kim', defaultCurrency: 'THB', defaultAccountId: null, version: mine.user.version}, currencies: mine.currencies});
  for (const [as, email] of [[leeId, kim], [leeId, lee], [randomUUID(), lee], ['x', lee], [`${kimId}&as=${kimId}`, lee]]) assert.deepEqual(said(await settings(as, email)), [404, 'not_found'], as);
  assert.deepEqual(said(await settings(`${kimId}&x=1`)), [400, 'invalid_request', 'query']);
  // Someone who no longer uses the app cannot be viewed, nor can anyone once the right is gone.
  const goneId = await addPerson('gone.viewed@example.test', 'Gone', {active: false}), brief = 'brief@example.test', briefId = await addPerson(brief, 'Brief', {isSuper: true});
  assert.deepEqual(said(await settings(goneId)), [404, 'not_found']);
  assert.equal((await settings(kimId, brief)).status, 200);
  await asOwner('UPDATE app.users SET is_super = false, version = version + 1 WHERE user_id = $1', [briefId]);
  for (const path of ['session', ...viewable]) assert.deepEqual(said(await call(`/api/${path}?as=${kimId}`, {}, brief)), [404, 'not_found'], path);
  const views = logged.map(line => JSON.parse(line)).filter(line => line.viewedId && line.viewerId !== briefId);
  assert.ok(views.length >= 4 && views.every(line => line.viewerId === leeId && line.viewedId === kimId));
});
test('the session names the others, whom one can view and who can look, by name only', async () => {
  const kims = await call('/api/session'), lees = await call('/api/session', {}, lee);
  assert.equal(kims.body.user.isSuper, false);
  assert.deepEqual(kims.body.people.find(person => person.userId === leeId), {userId: leeId, displayName: 'Lee', canView: false});
  assert.ok(kims.body.people.every(person => !person.canView && person.userId !== kimId));
  assert.ok(kims.body.viewers.some(viewer => viewer.displayName === 'Lee'));
  assert.equal(lees.body.user.isSuper, true);
  assert.deepEqual(lees.body.people.find(person => person.userId === kimId), {userId: kimId, displayName: 'Kim', canView: true});
  assert.ok(!lees.body.viewers.some(viewer => viewer.displayName === 'Lee'));
  assert.ok(!JSON.stringify(kims.body).includes(lee) && !JSON.stringify(lees.body).includes(kim));
});
test('one connection used by both people in turn never carries one over to the other', async () => {
  const shared = createDatabase(apiSettings);
  type Reader = Parameters<Parameters<typeof shared.read>[1]>[0];
  const look = async (client: Reader) => (await client.query("SELECT pg_backend_pid() AS connection, coalesce(current_setting('app.user_id', true), '') AS who, coalesce(current_setting('app.view_user_id', true), '') AS viewed, (SELECT array_agg(DISTINCT owner_user_id::text) FROM app.account_balances JOIN app.accounts USING (account_id)) AS owners")).rows[0];
  try {
    const connections = new Set<number>();
    const check = async (seen: ReturnType<typeof look>, who: string, viewed: string, owners: string[] | null) => {
      const {connection, ...rest} = await seen;
      connections.add(connection);
      assert.deepEqual(rest, {who, viewed, owners});
    };
    const everyone = async () => {
      await check(shared.beforeSignIn(look), '', '', null);
      await check(shared.read({userId: kimId}, look), kimId, '', [kimId]);
      await check(shared.read({userId: leeId, viewUserId: kimId}, look), leeId, kimId, [kimId]);
      await check(shared.read({userId: leeId}, look), leeId, '', [leeId]);
      await check(shared.beforeSignIn(look), '', '', null);
    };
    await everyone();
    // After an error in a statement, an error of our own, a refused save and a write during a read.
    await assert.rejects(shared.read({userId: leeId, viewUserId: kimId}, client => client.query('SELECT 1/0')));
    await everyone();
    await assert.rejects(shared.write(kimId, randomUUID(), async () => {throw new Error('stop')}));
    await everyone();
    await assert.rejects(shared.write(kimId, randomUUID(), client => client.query("INSERT INTO app.transactions (transaction_id, owner_user_id, kind, occurred_on, created_by, updated_by) VALUES (gen_random_uuid(), $1, 'opening', '2026-01-01', $1, $1)", [kimId])), {code: '23514'});
    await everyone();
    await assert.rejects(shared.read({userId: kimId}, client => client.query("UPDATE app.accounts SET name = 'x', version = version + 1")), {code: '25006'});
    await everyone();
    assert.equal(connections.size, 1);
    // The ids end with their transaction, not only when the next one replaces them.
    for (const after of ['COMMIT', 'ROLLBACK']) {
      const left = await shared.read({userId: leeId, viewUserId: kimId}, async client => {await client.query(after); return look(client)});
      assert.deepEqual([left.who, left.viewed, left.owners], ['', '', null]);
    }
  } finally { await shared.end(); }
});
test('the log has no names, notes or amounts, and nothing failed unexpectedly', () => {
  assert.ok(logged.length > 100);
  assert.doesNotMatch(logged.join('\n'), /example\.test|Kim|Lee|Lunch|Private|Rent|354321|กาแฟ|12050|340000|transactions_|synthetic:/);
  assert.doesNotMatch(logged.join('\n'), /internal_error/);
});
