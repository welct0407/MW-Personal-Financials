// A super user in the app of another person: only looking, or with full control. First what the database allows on its own,
// then what the API makes of it.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {after, test} from 'node:test';
import type pg from 'pg';
import {createDatabase} from '../../services/lib/database.ts';
import {account, type Answer, startApi} from './api-server.ts';
import {apiSettings, connectApi, connectOwner} from './connections.ts';
import {LOGO} from './pictures.ts';

// Ida owns what is changed, and Sue is the super user. Uma is a super user as well, and Gus left.
const ida = 'ida-acting@example.test', sue = 'sue-acting@example.test', tom = 'tom-acting@example.test', uma = 'uma-acting@example.test', gus = 'gus-acting@example.test', gone = 'gone-acting@example.test';
const {logged, call, post, runAs, addPerson, count, asOwner} = await startApi(ida);
const idaId = await addPerson(ida, 'Ida'), sueId = await addPerson(sue, 'Sue', {isSuper: true}), tomId = await addPerson(tom, 'Tom'), umaId = await addPerson(uma, 'Uma', {isSuper: true}), gusId = await addPerson(gus, 'Gus', {active: false}), goneId = await addPerson(gone, 'Gone', {active: false, isSuper: true});
/** Whose rows are counted: the other test files work in the same database. */
const us = [idaId, sueId, tomId, umaId, gusId, goneId];
const owner = await connectOwner(), api = await connectApi();
after(async () => {await owner.end(); await api.end()});
const {categories} = (await call('/api/categories')).body, [food, transport] = ['Food & dining', 'Transport'].map(name => String(categories.find(item => item.nameEn === name)?.categoryId));
const said = ({status, body}: Answer) => [status, body.code, body.field].filter(part => part !== undefined);
const refusal = (field: string) => [400, 'invalid_request', field], MISSING = [404, 'not_found'];
const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const entry = (accountId: string, more: object = {}) => ({transactionId: randomUUID() as string, kind: 'expense', occurredOn: day, accountId, note: null, categoryId: food, originalCurrency: 'THB', originalAmount: 100, accountAmount: 100, bahtAmount: 100, isEstimate: false, ...more});
const edited = <T extends {kind: string}>({kind, ...data}: T, more: object = {}) => ({...data, ...more});
/** One command of `email` for `person`. */
const act = (operation: string, data: object, expectedVersion?: number, {email = sue, query = `for=${idaId}`, requestId = randomUUID() as string} = {}) =>
  call(`/api/commands?${query}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({requestId, operation, data, expectedVersion})}, email);
const ok = async (answer: Promise<Answer>) => {const {status, body} = await answer; assert.equal(status, 200, JSON.stringify(body)); return body.record as Record<string, unknown>};
const listed = async (email = ida, query = '') => (await call(`/api/transactions?limit=100${query}`, {}, email)).body.transactions;
const seen = async (id: unknown, email = ida, query = '') => {const row = (await listed(email, query)).find(item => item.transactionId === id); return row && {enteredBy: row.enteredBy, changedBy: row.changedBy}};
const version = async (person: string) => Number((await asOwner('SELECT version FROM app.users WHERE user_id = $1', [person]))[0].version);
const add = async (name: string, email = ida) => {const data = account(name); await ok(runAs(email, 'account.create', data)); return data.accountId};
const purse = await add('Purse'), sues = await add('Sue only', sue), toms = await add('Tom only', tom), umas = await add('Uma only', uma);

/* ---------- The database ---------- */

type Ids = {user?: string; view?: string; act?: string};
/** One transaction as the API's login with these three ids. */
async function as<T>({user = '', view = '', act: person = ''}: Ids, work: (client: pg.Client) => Promise<T>, mode = 'READ WRITE'): Promise<T> {
  await api.query(`BEGIN ${mode}`);
  try {
    await api.query("SELECT set_config('app.user_id', $1, true), set_config('app.view_user_id', $2, true), set_config('app.act_user_id', $3, true), set_config('app.request_id', '', true)", [user, view, person]);
    const result = await work(api);
    await api.query('COMMIT');
    return result;
  } catch (error) {
    await api.query('ROLLBACK');
    throw error;
  }
}
const whose = async (ids: Ids) => as(ids, async client => (await client.query('SELECT app.person() AS person, app.writer() AS writer, app.super_writer() AS super')).rows[0]);
const NOBODY = {person: null, writer: null, super: false};
const refused = (work: Promise<unknown>, code: string, what?: string) => assert.rejects(work, (error: {code?: string}) => {assert.equal(error.code, code, what); return true});

test('without anybody to act for, the functions of the row policies are the ones of V1', async () => {
  const first = readFileSync(new URL('../../database/migrations/V1__first_schema.sql', import.meta.url), 'utf8');
  const old = ['person', 'writer', 'super_writer'].map(name => {
    const [text] = new RegExp(`CREATE FUNCTION app\\.${name}\\(\\)[\\s\\S]*?\\n\\$\\$;`).exec(first) ?? [];
    assert.ok(text, name);
    return text.replaceAll(/app\.(person|writer|super_writer)\(\)/g, 'pg_temp.$1()');
  });
  await owner.query('BEGIN');
  try {
    for (const text of old) await owner.query(text);
    const actors = {normal: idaId, super: sueId, inactive: gusId, inactiveSuper: goneId, unknown: randomUUID(), none: ''};
    let compared = 0;
    const answers = new Set<string>();
    for (const [name, user] of Object.entries(actors)) for (const view of ['', tomId, user, randomUUID()]) {
      await owner.query("SELECT set_config('app.user_id', $1, true), set_config('app.view_user_id', $2, true)", [user, view]);
      const {rows: [now]} = await owner.query('SELECT app.person(), app.writer(), app.super_writer()'), {rows: [before]} = await owner.query('SELECT pg_temp.person(), pg_temp.writer(), pg_temp.super_writer()');
      assert.deepEqual(now, before, `${name}, ${view}`);
      answers.add(JSON.stringify(now));
      compared++;
    }
    assert.equal(compared, 24);
    assert.ok(answers.size > 8);
  } finally {
    await owner.query('ROLLBACK');
  }
});
test('acting opens the rows of the other person and none of the super user, and only when it is allowed', async () => {
  assert.deepEqual(await whose({user: sueId, act: idaId}), {person: idaId, writer: idaId, super: false});
  // Another super user is a person like any other: nobody's accounts come with it.
  assert.deepEqual(await whose({user: sueId, act: umaId}), {person: umaId, writer: umaId, super: false});
  const never: [string, Ids][] = [['a normal person', {user: tomId, act: idaId}], ['someone inactive', {user: goneId, act: idaId}], ['nobody', {act: idaId}], ['someone unknown', {user: randomUUID(), act: idaId}], ['an inactive person', {user: sueId, act: gusId}], ['an unknown person', {user: sueId, act: randomUUID()}],
    ['oneself', {user: sueId, act: sueId}], ['a normal person as oneself', {user: tomId, act: tomId}], ['a view at the same time', {user: sueId, act: idaId, view: idaId}], ['a view of another', {user: sueId, act: idaId, view: tomId}]];
  const [{transaction_id: idas}] = await asOwner('SELECT gen_random_uuid() AS transaction_id');
  await ok(runAs(ida, 'transaction.create', entry(purse, {transactionId: idas})));
  for (const [what, ids] of never) {
    assert.deepEqual(await whose(ids), NOBODY, what);
    for (const person of [ids.act, ids.user]) if (person) {
      await refused(as(ids, client => client.query("INSERT INTO app.category_orders (owner_user_id, kind, category_ids) VALUES ($1, 'expense', '{}')", [person])), '42501', what);
      await refused(as(ids, client => client.query("INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) VALUES (gen_random_uuid(), 'X', 'bank', 'THB', $1, $1, $1)", [person])), '42501', what);
      await refused(as(ids, client => client.query("INSERT INTO app.commands (request_id, owner_user_id, operation, payload_hash) VALUES (gen_random_uuid(), $1, 'x', 'x')", [person])), '42501', what);
    }
    const reach = await as(ids, async client => [
      ...(await Promise.all(['transactions', 'entries', 'accounts', 'budgets', 'category_orders', 'work_entries', 'commands', 'categories', 'fx_rates'].map(async table => (await client.query(`SELECT 1 FROM app.${table}`)).rowCount))),
      (await client.query('UPDATE app.users SET version = version + 1')).rowCount, (await client.query('UPDATE app.accounts SET version = version + 1')).rowCount, (await client.query('UPDATE app.transactions SET version = version + 1')).rowCount,
    ]);
    assert.deepEqual(reach, Array(12).fill(0), what);
  }
  // Something that is no id at all is an error. In a view it is nobody, like every other id there.
  for (const wrong of ['x', ' ', `${idaId}x`]) {
    await refused(whose({user: sueId, act: wrong}), '22P02', wrong);
    await refused(as({user: sueId, act: wrong}, client => client.query('UPDATE app.users SET version = version + 1')), '22P02', wrong);
    assert.deepEqual(await whose({user: sueId, act: wrong, view: idaId}), NOBODY, wrong);
  }
});
test('while acting, no row can be written for the super user, and a read-only view still writes nothing', async () => {
  const ids = {user: sueId, act: idaId}, order = "INSERT INTO app.category_orders (owner_user_id, kind, category_ids) VALUES ($1, 'income', '{}')";
  await as(ids, client => client.query(order, [idaId]));
  const budget = 'INSERT INTO app.budgets (budget_id, owner_user_id, category_id, starts_on, amount, updated_by) VALUES (gen_random_uuid(), $1, $2, $3, 100, $4)';
  await as(ids, client => client.query(budget, [idaId, transport, '2001-01-01', sueId]));
  await refused(as(ids, client => client.query(order, [sueId])), '42501');
  await refused(as(ids, client => client.query(budget, [sueId, transport, '2001-01-01', sueId])), '42501');
  await refused(as(ids, client => client.query("INSERT INTO app.transactions (transaction_id, owner_user_id, kind, occurred_on, created_by, updated_by) VALUES (gen_random_uuid(), $1, 'opening', '2026-01-01', $1, $1)", [sueId])), '42501');
  for (const [table, id, mine, theirs] of [['users', 'user_id', sueId, idaId], ['accounts', 'account_id', sues, purse]]) {
    const change = (row: string) => as(ids, async client => (await client.query(`UPDATE app.${table} SET version = version + 1 WHERE ${id} = $1`, [row])).rowCount);
    assert.deepEqual([await change(mine), await change(theirs)], [0, 1], table);
  }
  // Money only leaves an account of the person acted for.
  const [{held, own}] = (await as(ids, async client => (await client.query('SELECT app.hold_accounts($1) AS held, app.hold_accounts($2) AS own', [[sues, purse], [purse, sues]])).rows));
  assert.deepEqual([held, own], [false, true]);
  await refused(as({user: sueId, view: idaId}, client => client.query(order, [idaId]), 'READ ONLY'), '25006');
  await refused(as({user: sueId, view: idaId}, client => client.query(order, [idaId])), '42501');
});
test('the person acted for is forgotten with the transaction, also after an error', async () => {
  const database = createDatabase(apiSettings), read = async () => (await Promise.all([1, 2, 3, 4].map(() => database.read({userId: sueId}, async client => (await client.query("SELECT current_setting('app.act_user_id', true) AS act, app.person() AS person, pg_backend_pid() AS pid")).rows[0]))));
  const pids = new Set<number>(), clean = async () => {for (const {act: left, person, pid} of await read()) {assert.deepEqual([left, person], ['', sueId]); assert.ok(pids.has(pid))}};
  /** What is left on the very connection once its transaction has ended. */
  const work = (end: string, fail = false) => database.write(sueId, undefined, async client => {
    const {rows: [{person, pid}]} = await client.query('SELECT app.person() AS person, pg_backend_pid() AS pid');
    assert.equal(person, idaId);
    pids.add(pid);
    if (fail) await client.query('SELECT 1 / 0');
    await client.query(end);
    assert.equal((await client.query("SELECT current_setting('app.act_user_id', true) AS act")).rows[0].act, '', end);
  }, idaId);
  try {
    await work('COMMIT');
    await work('ROLLBACK');
    await assert.rejects(work('COMMIT', true), {code: '22012'});
    // Both connections of the pool have been used for it.
    await Promise.all([work('COMMIT'), work('COMMIT'), work('COMMIT')]);
    await clean();
    await assert.rejects(work('COMMIT', true), {code: '22012'});
    await clean();
  } finally { await database.end(); }
});

/* ---------- Full control through the API ---------- */

const marks = async (table: string, id: string, key: string) => (await asOwner(`SELECT owner_user_id AS owner, created_by AS created, updated_by AS updated FROM app.${table} WHERE ${key} = $1`, [id]))[0];
const actor = {owner: idaId, created: sueId, updated: sueId};
/** Everything of the super user: it has to be the same after any command for somebody else. */
const mine = async () => {
  const rows = [];
  for (const [table, column] of [['transactions', 'owner_user_id'], ['entries', 'owner_user_id'], ['accounts', 'owner_user_id'], ['budgets', 'owner_user_id'], ['category_orders', 'owner_user_id'], ['work_entries', 'owner_user_id'], ['commands', 'owner_user_id'], ['users', 'user_id']]) rows.push(...await asOwner(`SELECT to_jsonb(t) AS row FROM app.${table} t WHERE ${column} = $1 ORDER BY 1`, [sueId]));
  return JSON.stringify(rows);
};
test('with full control every change is made in the book of the other person, and says who made it', async () => {
  await ok(runAs(sue, 'transaction.create', entry(sues)));
  const before = await mine(), data = entry(purse, {merchant: 'Market'}), id = data.transactionId;
  const made = await ok(act('transaction.create', data));
  assert.deepEqual([made.ownerUserId, made.enteredBy, made.changedBy], [idaId, sueId, sueId]);
  assert.deepEqual(await marks('transactions', id, 'transaction_id'), actor);
  const steps: [string, object, number, string][] = [['transaction.update', edited(data, {accountAmount: 200, originalAmount: 200, bahtAmount: 200}), 1, ''], ['transaction.void', {transactionId: id}, 2, '&show=deleted'], ['transaction.restore', {transactionId: id}, 3, '']];
  for (const [operation, change, from, query] of steps) {
    await ok(act(operation, change, from));
    // Both of them see it, wherever it is listed now.
    assert.deepEqual([await seen(id, ida, query), await seen(id, sue, `${query}&as=${idaId}`)], Array(2).fill({enteredBy: sueId, changedBy: sueId}), operation);
  }
  // Her own change is the last one now.
  await ok(runAs(ida, 'transaction.update', edited(data), 4));
  assert.deepEqual(await seen(id), {enteredBy: sueId, changedBy: null});
  const own = entry(purse);
  await ok(runAs(ida, 'transaction.create', own));
  assert.deepEqual(await seen(own.transactionId), {enteredBy: null, changedBy: null});
  await ok(act('transaction.void', {transactionId: own.transactionId}, 1));
  assert.deepEqual(await seen(own.transactionId, ida, '&show=deleted'), {enteredBy: null, changedBy: sueId});

  const second = account('Second');
  await ok(act('account.create', second));
  assert.deepEqual(await marks('accounts', second.accountId, 'account_id'), actor);
  assert.equal((await ok(act('account.update', {accountId: second.accountId, name: 'Second one', accountType: 'cash', logo: LOGO}, 1))).logo, LOGO);
  assert.equal((await ok(act('account.archive', {accountId: second.accountId}, 2))).logo, LOGO);
  await ok(act('account.restore', {accountId: second.accountId}, 3));
  const settings = await ok(act('settings.update', {defaultAccountId: second.accountId, defaultCurrency: 'JPY'}, await version(idaId)));
  // No email, language or role comes with it.
  assert.deepEqual(settings, {userId: idaId, displayName: 'Ida', defaultCurrency: 'JPY', defaultAccountId: second.accountId, version: await version(idaId)});
  assert.deepEqual((await call('/api/session', {}, ida)).body.user.defaultAccountId, second.accountId);
  await ok(act('settings.update', {defaultCurrency: 'THB', defaultAccountId: null}, await version(idaId)));
  await ok(act('categoryOrder.set', {kind: 'expense', categoryIds: [transport, food]}));
  assert.deepEqual(((await call('/api/categories')).body as object as {order: {expense: string[]}}).order.expense, [transport, food]);
  // The shared lists go the same way.
  const category = {categoryId: randomUUID(), kind: 'expense', nameEn: 'Garden of Ida', nameTh: null}, rate = {rateId: randomUUID(), currency: 'HKD', rateOn: '2015-05-05', currencyAmount: 100, bahtAmount: 300};
  await ok(act('category.create', category));
  await ok(act('category.archive', {categoryId: category.categoryId}, 1));
  await ok(act('rate.create', rate));
  await ok(act('rate.remove', {rateId: rate.rateId}, 1));
  assert.equal(await count('categories WHERE category_id = $1 AND created_by = $2 AND updated_by = $2', [category.categoryId, sueId]), 1);
  assert.equal(await count('fx_rates WHERE rate_id = $1 AND created_by = $2 AND updated_by = $2', [rate.rateId, sueId]), 1);
  assert.equal(await mine(), before);
  // The log has both people for every one of them, and only the person for what they did themselves.
  const log = await asOwner('SELECT user_id AS by, for_user_id AS "for", count(*)::int AS n FROM app.audit_log WHERE after ->> \'transaction_id\' = $1 AND table_name = \'transactions\' GROUP BY 1, 2 ORDER BY 3', [id]);
  assert.deepEqual(log, [{by: idaId, for: null, n: 1}, {by: sueId, for: idaId, n: 4}]);
  assert.equal(await count("audit_log WHERE for_user_id = $1 AND user_id = $2 AND request_id IS NOT NULL AND table_name IN ('accounts', 'users', 'category_orders', 'categories', 'fx_rates')", [idaId, sueId]), 11);
  assert.equal(await count('audit_log WHERE for_user_id IS NOT NULL AND for_user_id = user_id'), 0);
});
test('a budget says who set it, in its own month and in those after it', async () => {
  const set = (budget: Record<string, unknown> | undefined) => budget && {budget: budget.budget, from: budget.from, changedBy: budget.changedBy};
  const at = async (when: string, email = ida, query = '') => set(((await call(`/api/budget?month=${when}${query}`, {}, email)).body as object as {categories: Record<string, unknown>[]}).categories.find(item => item.categoryId === food));
  const [first] = await asOwner('INSERT INTO app.budgets (budget_id, owner_user_id, category_id, starts_on, amount) VALUES (gen_random_uuid(), $1, $2, \'2024-01-01\', 10000) RETURNING budget_id', [idaId, food]);
  // One from before has nobody.
  assert.deepEqual(await at('2024-02'), {budget: 10000, from: '2024-01', changedBy: null});
  const data = {budgetId: randomUUID(), categoryId: food, month: '2024-03', amount: 20000};
  assert.equal((await ok(act('budget.create', data))).changedBy, sueId);
  for (const [when, email, query] of [['2024-03', ida, ''], ['2024-05', ida, ''], ['2024-05', sue, `&as=${idaId}`]]) assert.deepEqual(await at(when, email, query), {budget: 20000, from: '2024-03', changedBy: sueId}, when);
  assert.equal((await at('2024-02'))?.changedBy, null);
  assert.equal((await ok(runAs(ida, 'budget.update', {budgetId: data.budgetId, amount: 30000}, 1))).changedBy, null);
  assert.equal((await at('2024-05'))?.changedBy, null);
  await ok(act('budget.update', {budgetId: first.budget_id, amount: null}, 1));
  // Taken away: named in that month, and no longer there in the next.
  assert.deepEqual(await at('2024-01'), {budget: null, from: null, changedBy: sueId});
  assert.deepEqual(await at('2024-02'), {budget: null, from: null, changedBy: null});
});
test('nobody but a super user acts for another, and only for one other who still uses the app', async () => {
  const before = await mine(), rows = await count('transactions WHERE owner_user_id = ANY($1)', [us]), commands = await count('commands WHERE owner_user_id = ANY($1)', [us]), tries: [unknown[], () => Promise<Answer>][] = [];
  const attempt = (expected: unknown[], query: string, email = sue) => tries.push([expected, () => act('transaction.create', entry(purse), undefined, {query, email})]);
  attempt(MISSING, `for=${idaId}`, tom);
  attempt(MISSING, `for=${tomId}`, tom);
  for (const id of [sueId, randomUUID(), gusId, 'x', '', `${idaId}&for=${idaId}`, `${idaId}&for=${tomId}`]) attempt(MISSING, `for=${id}`);
  for (const query of [`as=${idaId}`, `for=${idaId}&as=${idaId}`, `for=${idaId}&x=1`, 'x']) attempt(refusal('query'), query);
  for (const [index, [expected, answer]] of tries.entries()) assert.deepEqual(said(await answer()), expected, String(index));
  // No read knows it.
  assert.deepEqual(said(await call(`/api/accounts?for=${idaId}`, {}, sue)), refusal('query'));
  assert.deepEqual(said(await act('settings.update', {language: 'th'}, await version(idaId))), refusal('language'));
  assert.deepEqual(said(await act('settings.update', {language: 'th', defaultCurrency: 'JPY'}, await version(idaId))), refusal('language'));
  for (const person of [idaId, sueId, tomId]) assert.deepEqual(said(await act('account.create', account('Extra', {ownerUserId: person}))), refusal('ownerUserId'));
  assert.deepEqual([await count('transactions WHERE owner_user_id = ANY($1)', [us]), await count('commands WHERE owner_user_id = ANY($1)', [us]), await mine()], [rows, commands, before]);
});
test("a command for another person that names the super user's own things changes nothing", async () => {
  const own = entry(sues), budget = {budgetId: randomUUID(), categoryId: food, month: '2023-01', amount: 10000}, sent = {...entry(sues), kind: 'transfer', categoryId: undefined, originalCurrency: undefined, originalAmount: undefined, bahtAmount: undefined, toAccountId: purse, toAmount: 100};
  for (const [operation, data] of [['transaction.create', own], ['budget.create', budget], ['transaction.create', sent]] as const) await ok(runAs(sue, operation, data));
  const before = await mine(), theirs = entry(purse), rows = await count('transactions WHERE owner_user_id = ANY($1)', [us]);
  await ok(runAs(ida, 'transaction.create', theirs));
  const tries: [unknown[], string, object, number?][] = [
    [[404, 'not_found', 'accountId'], 'transaction.create', entry(sues)], [[404, 'not_found', 'accountId'], 'transaction.create', entry(toms)], [MISSING, 'transaction.update', edited(own), 1], [MISSING, 'transaction.void', {transactionId: own.transactionId}, 1], [MISSING, 'transaction.confirm', {transactionId: own.transactionId, confirmed: true}, 1],
    [refusal('transactionId'), 'transaction.create', {...entry(purse), transactionId: own.transactionId}], [[404, 'not_found', 'accountId'], 'transaction.update', edited(theirs, {accountId: sues}), 1],
    // Seen as the other person it is a transfer that came from somebody else.
    [[403, 'not_yours'], 'transaction.void', {transactionId: sent.transactionId}, 1],
    [MISSING, 'account.update', {accountId: sues, name: 'Taken', accountType: 'cash'}, 1], [MISSING, 'account.archive', {accountId: sues}, 1], [refusal('accountId'), 'account.create', {...account('Twice'), accountId: sues}],
    [MISSING, 'budget.update', {budgetId: budget.budgetId, amount: null}, 1], [refusal('budgetId'), 'budget.create', {...budget, month: '2023-02'}], [refusal('defaultAccountId'), 'settings.update', {defaultAccountId: sues}, await version(idaId)],
  ];
  for (const [expected, operation, data, from] of tries) assert.deepEqual(said(await act(operation, data, from)), expected, `${operation} ${JSON.stringify(expected)}`);
  assert.deepEqual([await mine(), await count('transactions WHERE owner_user_id = ANY($1)', [us])], [before, rows + 1]);
  // The other super user keeps her own accounts only, so acting for her opens no one else's.
  assert.deepEqual(said(await act('account.update', {accountId: sues, name: 'Taken', accountType: 'cash'}, 1, {query: `for=${umaId}`})), MISSING);
  assert.deepEqual(said(await act('account.update', {accountId: toms, name: 'Taken', accountType: 'cash'}, 1, {query: `for=${umaId}`})), MISSING);
  assert.equal((await ok(act('account.update', {accountId: umas, name: 'Uma first', accountType: 'cash'}, 1, {query: `for=${umaId}`}))).name, 'Uma first');
  assert.equal(await mine(), before);
});
test('a transfer goes from the person acted for to the super user, and is marked for its owner only', async () => {
  const balance = async (email: string, id: string) => (await call('/api/accounts', {}, email)).body.accounts.find(item => item.accountId === id)?.balance as number;
  const before = [await balance(ida, purse), await balance(sue, sues)], data = {transactionId: randomUUID(), kind: 'transfer', occurredOn: day, accountId: purse, toAccountId: sues, accountAmount: 700, toAmount: 700, isEstimate: false, note: null};
  await ok(act('transaction.create', data));
  assert.deepEqual([await balance(ida, purse), await balance(sue, sues)], [before[0] - 700, before[1] + 700]);
  assert.deepEqual(await seen(data.transactionId), {enteredBy: sueId, changedBy: sueId});
  const received = (await listed(sue)).find(item => item.transactionId === data.transactionId);
  assert.deepEqual([received?.enteredBy, received?.changedBy, received?.entries.length], [null, null, 1]);
  // In her own app it is not hers to change, although she entered it.
  assert.deepEqual(said(await runAs(sue, 'transaction.void', {transactionId: data.transactionId}, 1)), [403, 'not_yours']);
  await ok(act('transaction.void', {transactionId: data.transactionId}, 1));
});
test('a repeat gives the first result to the one who sent it, and the other person cannot use its id', async () => {
  const requestId = randomUUID(), data = entry(purse), send = () => act('transaction.create', data, undefined, {requestId}), first = await send(), again = await send();
  assert.deepEqual([again.status, again.body.replayed, again.body.record], [200, true, first.body.record]);
  assert.deepEqual(said(await runAs(ida, 'transaction.create', data, undefined, requestId)), [409, 'request_id_reused']);
  assert.deepEqual(said(await runAs(sue, 'transaction.create', data, undefined, requestId)), [409, 'request_id_reused']);
  const own = randomUUID(), theirs = entry(purse);
  await ok(runAs(ida, 'transaction.create', theirs, undefined, own));
  assert.deepEqual(said(await act('transaction.create', theirs, undefined, {requestId: own})), [409, 'request_id_reused']);
  assert.equal(await count('transactions WHERE transaction_id = ANY($1)', [[data.transactionId, theirs.transactionId]]), 2);
});
test('of two changes to one entry the second hears of the first, whoever makes it', async () => {
  const data = entry(purse);
  await ok(runAs(ida, 'transaction.create', data));
  await ok(act('transaction.update', edited(data, {note: 'By Sue'}), 1));
  const late = await runAs(ida, 'transaction.update', edited(data, {note: 'By Ida'}), 1);
  assert.deepEqual([...said(late), late.body.current.note, late.body.current.changedBy], [409, 'version_conflict', 'By Sue', sueId]);
  await ok(runAs(ida, 'transaction.update', edited(data, {note: 'By Ida'}), 2));
  const other = await act('transaction.update', edited(data, {note: 'By Sue again'}), 2);
  assert.deepEqual([...said(other), other.body.current.note, other.body.current.changedBy], [409, 'version_conflict', 'By Ida', null]);
  const settings = await act('settings.update', {defaultCurrency: 'JPY'}, 1);
  assert.deepEqual([said(settings), Object.keys(settings.body.current)], [[409, 'version_conflict'], ['userId', 'displayName', 'defaultCurrency', 'defaultAccountId', 'version']]);
});
test('losing the role in the middle of a change leaves nothing of it', async () => {
  const {runCommand, parseCommand} = await import('../../services/api/commands.ts'), database = createDatabase(apiSettings), caller = (await call('/api/session', {}, sue)).body.user as never;
  const role = (held: boolean) => asOwner('UPDATE app.users SET is_super = $2, version = version + 1 WHERE user_id = $1', [sueId, held]);
  /** The role goes right before the statement with `text`. */
  const losing = (text: string) => ({...database, write: ((person, requestId, work, actUserId) => database.write(person, requestId, client => work({query: (async (sql: string, values: unknown[]) => {if (sql.includes(text)) await role(false); return client.query(sql, values)}) as never}), actUserId)) as typeof database.write});
  const before = [await count('transactions WHERE owner_user_id = ANY($1)', [us]), await count('entries WHERE owner_user_id = ANY($1)', [us]), await count('commands WHERE owner_user_id = ANY($1)', [us]), await count('accounts WHERE owner_user_id = ANY($1)', [us])];
  try {
    const cases: [string, string, object, number?][] = [
      ['INSERT INTO app.commands', 'transaction.create', entry(purse)], ['INSERT INTO app.transactions', 'transaction.create', entry(purse)], ['hold_accounts', 'transaction.create', entry(purse)], ['INSERT INTO app.entries', 'transaction.create', entry(purse)], ['UPDATE app.commands', 'transaction.create', entry(purse)],
      ['UPDATE app.users', 'settings.update', {defaultCurrency: 'JPY'}, await version(idaId)], ['UPDATE app.accounts', 'account.archive', {accountId: purse}, 2], ['INSERT INTO app.accounts', 'account.create', account('Lost')],
    ];
    for (const [text, operation, data, expectedVersion] of cases) {
      const command = parseCommand({requestId: randomUUID(), operation, data, expectedVersion});
      await assert.rejects(runCommand(losing(text), caller, command, idaId), (error: {status?: number; code?: string}) => {assert.deepEqual([error.status, error.code], [404, 'not_found'], text); return true});
      assert.deepEqual([await count('transactions WHERE owner_user_id = ANY($1)', [us]), await count('entries WHERE owner_user_id = ANY($1)', [us]), await count('commands WHERE owner_user_id = ANY($1)', [us]), await count('accounts WHERE owner_user_id = ANY($1)', [us])], before, text);
      await role(true);
    }
    assert.equal(await count("users WHERE user_id = $1 AND default_currency = 'THB'", [idaId]), 1);
    await role(false);
    assert.deepEqual(said(await act('transaction.create', entry(purse))), MISSING);
    assert.deepEqual(said(await call(`/api/accounts?as=${idaId}`, {}, sue)), MISSING);
  } finally { await role(true); await database.end(); }
});

/* ---------- Only looking ---------- */

test('a view shows the settings, the merchants and the rates of the other person, and nothing goes out of it', async () => {
  const get = async (path: string, email = sue) => call(path, {}, email), session = (await get(`/api/session?as=${idaId}`)).body as unknown as Record<string, object>;
  assert.deepEqual(Object.keys(session).sort(), ['currencies', 'user', 'viewing']);
  assert.deepEqual([session.viewing, session.user], [{userId: idaId, displayName: 'Ida'}, {userId: idaId, displayName: 'Ida', defaultCurrency: 'THB', defaultAccountId: null, version: await version(idaId)}]);
  const merchants = ((await get(`/api/merchants?as=${idaId}`)).body as object as {merchants: {name: string}[]}).merchants.map(({name}) => name);
  assert.deepEqual(merchants, ['Market']);
  await ok(runAs(ida, 'transaction.create', entry(purse, {originalCurrency: 'HKD', originalAmount: 100, accountAmount: 330, bahtAmount: 330})));
  const hint = `/api/rate-hint?from=HKD&to=THB`;
  assert.equal(((await get(`${hint}&as=${idaId}`)).body as object as {toAmount: number}).toAmount, 330);
  assert.equal((await get(hint)).body, null);
  assert.deepEqual(said(await get(`/api/other-accounts?userId=${tomId}&as=${idaId}`)), refusal('query'));
  for (const path of ['session', 'accounts', 'categories', 'merchants', 'rates']) {
    for (const [query, email] of [[`as=${idaId}`, tom], [`as=${sueId}`, sue], [`as=${randomUUID()}`, sue], [`as=${gusId}`, sue], [`as=${idaId}&as=${tomId}`, sue]]) assert.deepEqual(said(await get(`/api/${path}?${query}`, email)), MISSING, `${path} ${query}`);
  }
});
test('every B5 request still works, and the log names the two people and nothing they wrote', async () => {
  const data = entry(purse, {note: 'Secret note', merchant: 'Secret shop'});
  logged.length = 0;
  await ok(act('transaction.create', data));
  await act('transaction.void', {transactionId: data.transactionId}, 9);
  await ok(post({requestId: randomUUID(), operation: 'transaction.void', data: {transactionId: data.transactionId}, expectedVersion: 1}));
  await act('transaction.create', entry(purse), undefined, {email: tom});
  // The line comes when the answer has gone out.
  for (let wait = 0; logged.length < 4 && wait < 100; wait++) await new Promise(resolve => setTimeout(resolve, 10));
  const lines = logged.map(line => JSON.parse(line)).map(({status, actorId, forId}) => [status, actorId, forId]);
  assert.deepEqual(lines, [[200, sueId, idaId], [409, sueId, idaId], [200, undefined, undefined], [404, undefined, undefined]]);
  assert.doesNotMatch(logged.join('\n'), /Secret|example\.test|Ida|Sue/);
});
