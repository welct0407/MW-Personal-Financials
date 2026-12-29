// What the database refuses or hides on its own, whatever the API does: each test writes SQL as the API's login.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {after, test} from 'node:test';
import type pg from 'pg';
import {apiSettings, connectApi, connectOwner} from './connections.ts';

const owner = await connectOwner(), api = await connectApi(), second = await connectApi();
after(async () => {await owner.end(); await api.end(); await second.end()});
const one = async (sql: string, values: unknown[] = []) => (await owner.query(sql, values)).rows[0];
const addPerson = async (isSuper = false): Promise<string> => (await one("INSERT INTO app.users (email, display_name, is_super) VALUES ($1, 'Test person', $2) RETURNING user_id", [`${randomUUID()}@example.test`, isSuper])).user_id;
const [a, b, boss] = [await addPerson(), await addPerson(), await addPerson(true)];
const addAccount = async (person = a, currency = 'THB'): Promise<string> => (await one("INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) VALUES ($1::uuid, $1::uuid::text, 'bank', $2, $3, $3, $3) RETURNING account_id", [randomUUID(), currency, person])).account_id;
const category = async (kind: string): Promise<string> => (await one('SELECT category_id FROM app.categories WHERE kind = $1 ORDER BY sort_order LIMIT 1', [kind])).category_id;
const expense = await category('expense'), income = await category('income');

/** One transaction as the person, saved at the end. */
async function as<T>(person: string | null, work: (client: pg.Client) => Promise<T>, {client = api, viewing = '', isolation = 'READ COMMITTED'} = {}): Promise<T> {
  await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
  try {
    await client.query("SELECT set_config('app.user_id', $1, true), set_config('app.view_user_id', $2, true)", [person ?? '', viewing]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
type New = {kind?: string; lines?: [account: string, amount: number, whose?: string][]; receiver?: string | null; day?: string; categoryId?: string | null; currency?: string | null; amount?: number | null; baht?: number | null; estimate?: boolean; person?: string; note?: string | null; merchant?: string | null};
/** By default an expense of 100 satang; every part can be made wrong. */
async function add(client: pg.Client, {kind = 'expense', lines = [], day = '2026-01-05', categoryId, currency, amount, baht, estimate = false, person = a, note = null, merchant = null, receiver = null}: New): Promise<string> {
  const id = randomUUID(), spending = ['expense', 'refund', 'income'].includes(kind), size = Math.abs(lines[0]?.[1] ?? 100);
  const or = <T>(value: T | undefined, usual: T) => value !== undefined ? value : spending ? usual : null;
  await client.query('INSERT INTO app.transactions (transaction_id, owner_user_id, kind, occurred_on, category_id, original_currency, original_amount, baht_amount, is_estimate, note, counterparty_user_id, merchant, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $2, $2)',
    [id, person, kind, day, or(categoryId, kind === 'income' ? income : expense), or(currency, 'THB'), or(amount, size), or(baht, size), estimate, note, receiver, merchant]);
  for (const [index, [account, value, whose = person]] of lines.entries()) await client.query('INSERT INTO app.entries (transaction_id, transaction_owner_user_id, line_no, account_id, amount, owner_user_id) VALUES ($1, $2, $3, $4, $5, $6)', [id, person, index + 1, account, value, whose]);
  return id;
}
type NewRate = {currency?: string; day?: string; amount?: number; baht?: number; person?: string};
async function addRate(client: pg.Client, {currency = 'KRW', day = '2026-01-01', amount = 1_000, baht = 2_400, person = a}: NewRate): Promise<string> {
  return (await client.query('INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, created_by, updated_by) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $5) RETURNING rate_id', [currency, day, amount, baht, person])).rows[0].rate_id;
}
type NewBudget = {categoryId?: string; month?: string; amount?: number | null; person?: string};
async function addBudget(client: pg.Client, {categoryId = expense, month = '2026-01-01', amount = 600_000, person = a}: NewBudget): Promise<string> {
  return (await client.query('INSERT INTO app.budgets (budget_id, owner_user_id, category_id, starts_on, amount) VALUES (gen_random_uuid(), $1, $2, $3, $4) RETURNING budget_id', [person, categoryId, month, amount])).rows[0].budget_id;
}
const setOrder = (client: pg.Client, person: string, kind = 'expense', ids: string[] = [expense]) =>
  client.query('INSERT INTO app.category_orders (owner_user_id, kind, category_ids) VALUES ($1, $2, $3) ON CONFLICT (owner_user_id, kind) DO UPDATE SET category_ids = excluded.category_ids, version = category_orders.version + 1', [person, kind, ids]);
const refused = (work: Promise<unknown>, expected: {code: string; constraint?: string}, what?: string) =>
  assert.rejects(work, (error: {code?: string; constraint?: string}) => {assert.deepEqual({code: error.code, ...(expected.constraint && {constraint: error.constraint})}, expected, what); return true});
const rule = (constraint: string) => ({code: '23514', constraint});
const DENIED = {code: '42501'}, CHECK = {code: '23514'}, KEY = {code: '23503'}, GUARD = {code: '23000'};
/** The balance as the person sees it; null when there is none to see. */
const balance = (account: string, person = a) => as(person, async client => {const {rows} = await client.query('SELECT balance FROM app.account_balances WHERE account_id = $1', [account]); return rows.length ? Number(rows[0].balance) : null});

const [cash, bank, yen, dollar, others] = [await addAccount(), await addAccount(), await addAccount(a, 'JPY'), await addAccount(a, 'USD'), await addAccount(b)];

test('each kind has its own number of entries and signs', async () => {
  const wrong: New[] = [
    {}, {lines: [[cash, 100]]}, {lines: [[cash, -100], [bank, 100]]}, {kind: 'refund', lines: [[cash, -100]]}, {kind: 'income', lines: [[cash, -100]]}, {kind: 'opening'}, {kind: 'opening', lines: [[cash, 1], [bank, 1]]}, {kind: 'adjustment'},
    {kind: 'transfer'}, {kind: 'transfer', lines: [[cash, -100]]}, {kind: 'transfer', lines: [[cash, 100], [bank, -100]]}, {kind: 'transfer', lines: [[cash, -100], [cash, 100]]}, {kind: 'transfer', lines: [[cash, -100], [bank, 99]]},
  ];
  for (const each of wrong) await refused(as(a, client => add(client, each)), rule('transactions_entries'), JSON.stringify(each));
  const right: New[] = [
    {lines: [[cash, -100]]}, {kind: 'refund', lines: [[cash, 100]]}, {kind: 'income', lines: [[cash, 100]]}, {kind: 'adjustment', lines: [[cash, -7]]}, {kind: 'adjustment', lines: [[cash, 7]]},
    {kind: 'transfer', lines: [[cash, -100], [bank, 100]]}, {kind: 'transfer', lines: [[cash, -100], [yen, 430]], estimate: true},
  ];
  for (const each of right) await assert.doesNotReject(as(a, client => add(client, each)), JSON.stringify(each));
});
test('the amounts of one transaction agree with each other', async () => {
  await refused(as(a, client => add(client, {lines: [[cash, -100]], amount: 99, baht: 99})), rule('transactions_amounts'));
  await refused(as(a, client => add(client, {lines: [[dollar, -100]], currency: 'USD', amount: 90})), rule('transactions_amounts'));
  await refused(as(a, client => add(client, {lines: [[cash, -100]], baht: 99})), rule('transactions_baht_amount'));
  await refused(as(a, client => add(client, {lines: [[cash, -100]], currency: 'JPY', amount: 430, baht: 99})), rule('transactions_baht_amount'));
  await refused(as(a, client => add(client, {lines: [[dollar, -3]], amount: 100, baht: 99})), rule('transactions_baht_amount'));
  await refused(as(a, client => add(client, {lines: [[cash, -100]], estimate: true})), rule('transactions_estimate'));
  await refused(as(a, client => add(client, {kind: 'transfer', lines: [[cash, -100], [bank, 100]], estimate: true})), rule('transactions_estimate'));
  await refused(as(a, client => add(client, {lines: [[cash, -100]], day: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)})), rule('transactions_date'));
  await refused(as(a, client => add(client, {lines: [[cash, -100]], day: 'infinity'})), rule('transactions_date'));
  await assert.doesNotReject(as(a, client => add(client, {lines: [[cash, -100]], currency: 'JPY', amount: 430, estimate: true})));
  await assert.doesNotReject(as(a, client => add(client, {lines: [[dollar, -100]], currency: 'JPY', amount: 15_000, baht: 3_300})));
});
test('badly formed rows and a category of the wrong kind are refused', async () => {
  const lines: [string, number][] = [[cash, -100]];
  for (const wrong of [{categoryId: null}, {currency: null}, {baht: null}, {amount: 0}, {baht: -1}, {day: '1999-12-31'}, {note: ''}, {note: ' x'}, {note: 'x'.repeat(201)}, {lines: [[cash, 0]] as [string, number][], amount: 1, baht: 1}, {lines: [[cash, -1_000_000_000_000]] as [string, number][], amount: 1, baht: 1}, {kind: 'gift'},
    {kind: 'transfer', categoryId: expense}, {kind: 'opening', estimate: true}, {kind: 'adjustment', baht: 5}]) await refused(as(a, client => add(client, {lines, ...wrong})), CHECK, JSON.stringify(wrong));
  await refused(as(a, client => add(client, {lines, categoryId: income})), KEY);
  await refused(as(a, client => add(client, {kind: 'income', lines: [[cash, 100]], categoryId: expense})), KEY);
});
test('an entry changes only together with its transaction, and nothing is deleted', async () => {
  const id = await as(a, client => add(client, {lines: [[cash, -100]]}));
  await refused(as(a, client => client.query('UPDATE app.entries SET account_id = $2 WHERE transaction_id = $1', [id, bank])), rule('transactions_touched'));
  await refused(as(a, client => client.query('INSERT INTO app.entries (transaction_id, owner_user_id, transaction_owner_user_id, line_no, account_id, amount) VALUES ($1, $2, $2, 2, $3, 5)', [id, a, bank])), rule('transactions_touched'));
  await refused(as(a, client => client.query('UPDATE app.transactions SET note = $2, version = version + 1 WHERE transaction_id = $1', [id, 'x']).then(() => client.query('UPDATE app.entries SET amount = -99 WHERE transaction_id = $1', [id]))), rule('transactions_amounts'));
  await refused(as(a, client => client.query('UPDATE app.transactions SET note = $2 WHERE transaction_id = $1', [id, 'x'])), GUARD);
  // Changing the person before the end does not hide the rows from the check.
  await refused(as(a, async client => {await add(client, {}); await client.query("SELECT set_config('app.user_id', '', true)")}), rule('transactions_entries'));
  for (const sql of ['DELETE FROM app.entries', 'DELETE FROM app.transactions', "UPDATE app.transactions SET kind = 'refund'", 'UPDATE app.transactions SET created_at = now()', 'UPDATE app.transactions SET owner_user_id = owner_user_id', 'UPDATE app.entries SET transaction_id = transaction_id', 'UPDATE app.entries SET owner_user_id = owner_user_id', 'UPDATE app.entries SET transaction_owner_user_id = transaction_owner_user_id', 'UPDATE app.transactions SET counterparty_user_id = counterparty_user_id',
    'INSERT INTO app.transactions (created_at) VALUES (now())', 'INSERT INTO app.transactions (version) VALUES (5)', 'SELECT app.check_transaction()']) await refused(as(a, client => client.query(sql)), DENIED, sql);
});
test('an account has one opening balance at most, even when two are saved at once', async () => {
  const account = await addAccount(), opening: New = {kind: 'opening', lines: [[account, 500]]};
  await api.query('BEGIN');
  await second.query('BEGIN');
  for (const client of [api, second]) {
    await client.query("SELECT set_config('app.user_id', $1, true)", [a]);
    await add(client, opening);
  }
  // The first has passed its check but is not saved yet; the second has to wait for it.
  await api.query('SET CONSTRAINTS ALL IMMEDIATE');
  let settled = false;
  const late = second.query('COMMIT').then(() => null, (error: {constraint?: string}) => error).finally(() => {settled = true});
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(settled, false);
  await api.query('COMMIT');
  assert.equal((await late)?.constraint, 'transactions_one_opening');
  assert.equal(await balance(account), 500);
  // In the stricter levels the check could not see the other one, so they are not accepted.
  await refused(as(a, client => add(client, opening), {isolation: 'REPEATABLE READ'}), {code: '55000'});
});
test('a voided opening makes room for another, and cannot come back beside it', async () => {
  const account = await addAccount(), opening: New = {kind: 'opening', lines: [[account, -500]]};
  const first = await as(a, client => add(client, opening));
  const change = (set: string) => as(a, client => client.query(`UPDATE app.transactions SET voided_at = ${set}, version = version + 1 WHERE transaction_id = $1`, [first]));
  await change('now()');
  assert.equal(await balance(account), null);
  await as(a, client => add(client, {...opening, lines: [[account, 200]]}));
  await refused(change('NULL'), rule('transactions_one_opening'));
  assert.equal(await balance(account), 200);
});

/* ---------- Rates. The other test files use other currencies: a rate counts for everybody. ---------- */

test('a day has one rate for a currency, until that is removed', async () => {
  const wrong = (more: Parameters<typeof addRate>[1]) => as(a, client => addRate(client, {currency: 'MYR', ...more})), once = {code: '23505', constraint: 'fx_rates_live_key'};
  const id = await wrong({});
  await refused(wrong({}), once);
  await assert.doesNotReject(wrong({day: '2026-01-02'}));
  const change = (set: string, person = b) => as(person, client => client.query(`UPDATE app.fx_rates SET ${set}, version = version + 1, updated_by = $2 WHERE rate_id = $1`, [id, person]));
  assert.equal((await change('removed_at = now()')).rowCount, 1);
  const second = await wrong({});
  await refused(change('removed_at = NULL'), once);
  assert.equal((await as(b, client => client.query('UPDATE app.fx_rates SET baht_amount = 5000, version = version + 1 WHERE rate_id = $1', [second]))).rowCount, 1);
  for (const [more, expected] of [
    [{currency: 'THB'}, rule('fx_rates_currency_check')], [{currency: 'XXX'}, {code: '23503', constraint: 'fx_rates_currency_fkey'}], [{day: '1999-12-31'}, rule('fx_rates_rate_on_check')],
    [{amount: 0}, CHECK], [{amount: 1_000_000_000_000}, CHECK], ...[0, 50, 2_350, 1_000_000_000_000].map(baht => [{baht}, rule('fx_rates_baht_amount_check')]),
  ] as [object, typeof CHECK][]) await refused(wrong({day: '2026-01-03', ...more}), expected, JSON.stringify(more));
  await assert.doesNotReject(wrong({day: '2026-01-03', amount: 999_999_999_999, baht: 999_999_999_900}));
  await refused(as(a, client => client.query('UPDATE app.fx_rates SET baht_amount = 5100 WHERE rate_id = $1', [second])), GUARD);
  await refused(as(a, client => client.query('UPDATE app.fx_rates SET baht_amount = 5100, version = version + 2 WHERE rate_id = $1', [second])), GUARD);
  const {rows: audit} = await owner.query("SELECT action, user_id AS person, after ->> 'version' AS version FROM app.audit_log WHERE table_name = 'fx_rates' AND record_id = $1 ORDER BY audit_id", [id]);
  assert.deepEqual(audit, [{action: 'insert', person: a, version: '1'}, {action: 'update', person: b, version: '2'}]);
});
test('an account has its value in baht at the latest rate, and no rate changes what was entered', async () => {
  const person = await addPerson(), [baht, won, owed, large, unused, ringgit] = [await addAccount(person), await addAccount(person, 'KRW'), await addAccount(person, 'KRW'), await addAccount(person, 'KRW'), await addAccount(person, 'KRW'), await addAccount(person, 'USD')];
  const opening = (account: string, amount: number) => as(person, client => add(client, {kind: 'opening', person, lines: [[account, amount]]}));
  for (const [account, amount] of [[baht, 12_345], [won, 45_300], [owed, -1_005], [large, 999_999_999_999], [ringgit, 700]] as const) await opening(account, amount);
  const entered = async () => (await owner.query('SELECT (SELECT string_agg(t::text, E\'\\n\' ORDER BY transaction_id) FROM app.transactions t WHERE owner_user_id = $1) AS transactions, (SELECT string_agg(e::text, E\'\\n\' ORDER BY transaction_id) FROM app.entries e WHERE owner_user_id = $1) AS entries', [person])).rows[0];
  const before = await entered(), values = () => as(person, async client => new Map((await client.query("SELECT account_id, balance::float8, baht_value::float8, to_char(rate_on, 'YYYY-MM-DD') AS day FROM app.account_values")).rows.map(row => [row.account_id, [row.balance, row.baht_value, row.day]])));
  let seen = await values();
  assert.equal(seen.size, 6);
  assert.deepEqual([baht, won, unused].map(account => seen.get(account)), [[12_345, 12_345, null], [45_300, null, null], [0, null, null]]);
  await as(a, client => addRate(client, {currency: 'KRW', day: '2026-01-01', amount: 1_000, baht: 100}));
  const latest = await as(b, client => addRate(client, {currency: 'KRW', day: '2026-01-20', amount: 200, baht: 4_700}));
  await as(a, client => addRate(client, {currency: 'KRW', day: '2026-01-10', amount: 1, baht: 999_999_999_900}));
  seen = await values();
  // Half a satang goes away from zero, whether it is held or owed.
  assert.deepEqual([baht, won, owed, unused].map(account => seen.get(account)), [[12_345, 12_345, null], [45_300, 1_064_550, '2026-01-20'], [-1_005, -23_618, '2026-01-20'], [0, 0, '2026-01-20']]);
  await as(a, client => client.query('UPDATE app.fx_rates SET removed_at = now(), version = version + 1 WHERE rate_id = $1', [latest]));
  seen = await values();
  // Too large to be exact in the app: there is a rate, but no value.
  assert.deepEqual([large, unused].map(account => seen.get(account)), [[999_999_999_999, null, '2026-01-10'], [0, 0, '2026-01-10']]);
  assert.deepEqual(await entered(), before);
  assert.equal((await as(a, client => client.query('SELECT 1 FROM app.account_values WHERE account_id = ANY($1)', [[baht, won]]))).rowCount, 0);
  const {rows: seenByBoss} = await as(boss, client => client.query('SELECT account_id FROM app.account_values'), {viewing: person});
  assert.equal(seenByBoss.length, 6);
});
test('only an exchange that was not estimated is real', async () => {
  const person = await addPerson(), [baht, yens, dollars] = [await addAccount(person), await addAccount(person, 'JPY'), await addAccount(person, 'USD')];
  const pairs = async (work: New) => {
    const id = await as(person, client => add(client, {person, ...work}));
    const {rows} = await as(person, client => client.query('SELECT from_currency AS from, to_currency AS to, is_real AS real FROM app.rate_pairs ORDER BY is_real DESC'));
    await as(person, client => client.query('UPDATE app.transactions SET voided_at = now(), version = version + 1 WHERE transaction_id = $1', [id]));
    return rows.map(row => [row.from, row.to, row.real]);
  };
  for (const estimate of [false, true]) {
    assert.deepEqual(await pairs({lines: [[baht, -23_500]], currency: 'JPY', amount: 1_000, estimate}), [['JPY', 'THB', !estimate]]);
    assert.deepEqual(await pairs({kind: 'transfer', lines: [[baht, -23_500], [yens, 1_000]], estimate}), [['THB', 'JPY', !estimate]]);
    // What the yen account was charged for the dollars is an exchange; what that is in baht is only a value.
    assert.deepEqual(await pairs({lines: [[yens, -1_540]], currency: 'USD', amount: 1_000, baht: 36_250, estimate}), [['USD', 'JPY', !estimate], ['JPY', 'THB', false]].sort((x, y) => Number(y[2]) - Number(x[2])));
  }
  assert.deepEqual(await pairs({lines: [[dollars, -1_000]], currency: 'USD', baht: 36_250}), [['USD', 'THB', false]]);
});
test('a budget is whole baht or none, for an expense category, once for a month and person', async () => {
  const month = '2025-01-01', make = (more: NewBudget) => as(more.person ?? a, client => addBudget(client, {month, ...more})), id = await make({});
  for (const [more, expected] of [
    [{}, {code: '23505', constraint: 'budgets_month_key'}], [{month: '2025-01-02'}, rule('budgets_starts_on_check')], [{month: '1999-12-01'}, rule('budgets_starts_on_check')],
    ...[0, -100, 50, 600_050, 1_000_000_000_000].map(amount => [{month: '2025-02-01', amount}, rule('budgets_amount_check')]),
    [{categoryId: income}, {code: '23503', constraint: 'budgets_category_fkey'}], [{categoryId: randomUUID()}, {code: '23503', constraint: 'budgets_category_fkey'}],
  ] as [NewBudget, typeof CHECK][]) await refused(make(more), expected, JSON.stringify(more));
  for (const more of [{person: b}, {month: '2025-02-01', amount: null}, {month: '2025-03-01', amount: 999_999_999_900}, {month: '2000-01-01', amount: 100}]) await assert.doesNotReject(make(more));
  const change = (set: string) => as(a, client => client.query(`UPDATE app.budgets SET ${set} WHERE budget_id = $1`, [id]));
  for (const set of ['amount = 100', 'amount = 100, version = version + 2']) await refused(change(set), GUARD, set);
  await refused(change('amount = 50, version = version + 1'), rule('budgets_amount_check'));
  await refused(as(a, client => client.query('DELETE FROM app.budgets')), DENIED);
  const requestId = randomUUID();
  await as(a, async client => {
    await client.query("SELECT set_config('app.request_id', $1, true)", [requestId]);
    assert.equal((await client.query('UPDATE app.budgets SET amount = NULL, version = version + 1 WHERE budget_id = $1', [id])).rowCount, 1);
  });
  const {rows: audit} = await owner.query("SELECT action, user_id AS person, request_id AS request, before ->> 'amount' AS before, after ->> 'amount' AS after FROM app.audit_log WHERE table_name = 'budgets' AND record_id = $1 ORDER BY audit_id", [id]);
  assert.deepEqual(audit, [{action: 'insert', person: a, request: null, before: null, after: '600000'}, {action: 'update', person: a, request: requestId, before: '600000', after: null}]);
});

/* ---------- Whose rows ---------- */

test('the default account is one of the person\'s own, and only they choose it', async () => {
  const [person, other, chief] = [await addPerson(), await addPerson(), await addPerson(true)], [mine, theirs] = [await addAccount(person), await addAccount(other)];
  const choose = (as_: string, whose: string, account: string | null, viewing = '') => as(as_, client => client.query('UPDATE app.users SET default_account_id = $2, version = version + 1 WHERE user_id = $1', [whose, account]), {viewing});
  assert.equal((await choose(person, person, mine)).rowCount, 1);
  await refused(choose(person, person, theirs), {code: '23503', constraint: 'users_default_account_fkey'});
  await refused(choose(person, person, randomUUID()), {code: '23503', constraint: 'users_default_account_fkey'});
  for (const [who, viewing] of [[other, ''], [chief, ''], [chief, person]]) assert.equal((await choose(who, person, null, viewing)).rowCount, 0);
  assert.equal((await choose(chief, chief, null, person)).rowCount, 0);
  // Archived, it stays the person's choice.
  await as(person, client => client.query('UPDATE app.accounts SET archived_at = now(), version = version + 1 WHERE account_id = $1', [mine]));
  assert.deepEqual(await one('SELECT default_account_id AS id, version FROM app.users WHERE user_id = $1', [person]), {id: mine, version: 2});
  assert.deepEqual(await one("SELECT after ->> 'default_account_id' AS id, user_id FROM app.audit_log WHERE table_name = 'users' AND record_id = $1 ORDER BY audit_id DESC LIMIT 1", [person]), {id: mine, user_id: person});
});
test('a merchant is a tidy name on what has a category, and on nothing else', async () => {
  for (const [kind, amount] of [['expense', -100], ['refund', 100], ['income', 100]] as const) for (const merchant of ['Somtum Der', 'x'.repeat(60), null]) await assert.doesNotReject(as(a, client => add(client, {kind, lines: [[cash, amount]], merchant})));
  for (const merchant of ['', ' ', ' x', 'x ', 'x'.repeat(61)]) await refused(as(a, client => add(client, {lines: [[cash, -100]], merchant})), rule('transactions_merchant_check'), merchant);
  for (const other of [{kind: 'transfer', lines: [[cash, -100], [bank, 100]]}, {kind: 'opening', lines: [[bank, 100]]}, {kind: 'adjustment', lines: [[cash, 100]]}] as New[]) await refused(as(a, client => add(client, {...other, merchant: 'Shop'})), rule('transactions_merchant_check'), other.kind);
});
test('each person has one order for a kind, of 500 categories at most, changed step by step', async () => {
  const [person, income_] = [await addPerson(), 'income'], ids = Array.from({length: 500}, () => randomUUID() as string);
  await as(person, client => setOrder(client, person));
  await as(person, client => setOrder(client, person, income_, []));
  await refused(as(person, client => client.query("INSERT INTO app.category_orders (owner_user_id, kind, category_ids) VALUES ($1, 'expense', '{}')", [person])), {code: '23505', constraint: 'category_orders_pkey'});
  await as(person, client => setOrder(client, person, 'expense', ids));
  assert.deepEqual(await one("SELECT category_ids AS ids, version FROM app.category_orders WHERE owner_user_id = $1 AND kind = 'expense'", [person]), {ids, version: 2});
  await refused(as(person, client => setOrder(client, person, 'expense', [...ids, randomUUID()])), rule('category_orders_size_check'));
  await refused(as(person, client => setOrder(client, person, 'transfer')), rule('category_orders_kind_check'));
  for (const step of [0, 2]) await refused(as(person, client => client.query("UPDATE app.category_orders SET category_ids = '{}', version = version + $2 WHERE owner_user_id = $1", [person, step])), GUARD);
  await refused(as(person, client => client.query('DELETE FROM app.category_orders')), DENIED);
  assert.deepEqual((await owner.query("SELECT action, after ->> 'kind' AS kind, user_id FROM app.audit_log WHERE table_name = 'category_orders' AND record_id = $1 ORDER BY audit_id", [person])).rows, [['insert', 'expense'], ['insert', 'income'], ['update', 'expense']].map(([action, kind]) => ({action, kind, user_id: person})));
});

const NEW_ACCOUNT = "INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) VALUES ($1::uuid, $1::uuid::text, 'bank', 'THB', $2, $3, $3)";

test('the API login owns nothing, passes by no policy, and every table it can reach has one', async () => {
  const role = await one('SELECT rolsuper, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname = $1', [apiSettings.user]);
  assert.deepEqual(role, {rolsuper: false, rolbypassrls: false, rolcreaterole: false});
  const {rows: owned} = await owner.query("SELECT relname FROM pg_class WHERE relnamespace = 'app'::regnamespace AND pg_has_role($1, relowner, 'MEMBER')", [apiSettings.user]);
  assert.deepEqual(owned, []);
  // The list of currencies is the only table without personal rows. A new table fails here until it has policies.
  const {rows: open} = await owner.query(`
    SELECT c.relname FROM pg_class c WHERE relnamespace = 'app'::regnamespace AND relkind IN ('r', 'p', 'm', 'f') AND relname <> 'currencies'
      AND (has_any_column_privilege($1, c.oid, 'SELECT, INSERT, UPDATE') OR has_table_privilege($1, c.oid, 'DELETE, TRUNCATE'))
      AND NOT (relrowsecurity AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid))`, [apiSettings.user]);
  assert.deepEqual(open, []);
  const {rows: policies} = await owner.query("SELECT tablename AS name FROM pg_policies WHERE schemaname = 'app' AND qual = 'true'");
  assert.deepEqual(policies, [{name: 'users'}]);
  // A view, or a function that runs as its owner, would pass by the policies.
  const {rows: views} = await owner.query("SELECT relname FROM pg_class WHERE relnamespace = 'app'::regnamespace AND relkind = 'v' AND NOT coalesce('security_invoker=true' = ANY (reloptions), false)");
  assert.deepEqual(views, []);
  const {rows: functions} = await owner.query("SELECT proname FROM pg_proc WHERE pronamespace = 'app'::regnamespace AND prosecdef AND has_function_privilege($1, oid, 'EXECUTE')", [apiSettings.user]);
  assert.deepEqual(functions, []);
});
const PERSONAL = ['transactions', 'entries', 'work_entries', 'budgets', 'category_orders', 'account_balances', 'rate_pairs', 'account_values'], SHARED = ['accounts', 'categories', 'fx_rates'];
let setUps = 0;
/** The other person's entry and budget have amounts, and the entry a note, that are found nowhere else. */
const setUpBoth = async (account = others) => {
  await as(a, client => add(client, {lines: [[cash, -100]], currency: 'JPY', amount: 430}));
  const theirs = await as(b, client => add(client, {person: b, lines: [[account, -86_420_975]], currency: 'JPY', amount: 97_531, note: 'Kept private', merchant: 'Shop 97531'}));
  await as(b, client => addRate(client, {currency: 'VND', day: `2010-01-0${++setUps}`}));
  for (const [person, amount] of [[a, 100], [b, 8_642_097_500]] as const) await as(person, client => addBudget(client, {person, amount, month: `2010-0${setUps}-01`}));
  for (const person of [a, b]) await as(person, client => setOrder(client, person));
  const {rows: [work]} = await owner.query("INSERT INTO app.categories (category_id, kind, name_en, work, created_by, updated_by) VALUES (gen_random_uuid(), 'income', $1, true, $2, $2) RETURNING category_id AS id", [`Work ${setUps}`, a]);
  for (const [person, place, amount] of [[a, cash, 100], [b, account, 97_531]] as const) await as(person, client => client.query("INSERT INTO app.work_entries (work_id, owner_user_id, worked_on, category_id, account_id, original_currency, original_amount, created_by, updated_by) VALUES (gen_random_uuid(), $1, '2010-01-01', $2, $3, 'THB', $4, $1, $1)", [person, work.id, place, amount]));
  for (const person of [a, b]) await as(person, client => client.query("INSERT INTO app.commands (request_id, owner_user_id, operation, payload_hash) VALUES ($1, $2, 'test', 'x')", [randomUUID(), person]));
  return theirs;
};
const ownersSeen = async (client: pg.Client): Promise<string[]> => (await client.query('SELECT owner_user_id AS id FROM app.transactions UNION SELECT unnest(ARRAY[owner_user_id, transaction_owner_user_id]) FROM app.entries UNION SELECT owner_user_id FROM app.work_entries UNION SELECT owner_user_id FROM app.budgets UNION SELECT owner_user_id FROM app.category_orders UNION SELECT owner_user_id FROM app.account_balances JOIN app.accounts USING (account_id)')).rows.map(row => row.id);
const rowsSeen = async (client: pg.Client, table: string): Promise<number> => (await client.query(`SELECT count(*)::int AS n FROM app.${table}`)).rows[0].n;

test('with nobody set, nothing is seen and nothing is written', async () => {
  await setUpBoth();
  for (const who of [null, randomUUID()]) await as(who, async client => {
    for (const table of [...PERSONAL, ...SHARED, 'commands']) assert.equal(await rowsSeen(client, table), 0, table);
  });
  await refused(as(null, client => add(client, {lines: [[cash, -100]]})), DENIED);
  await refused(as(null, client => client.query("INSERT INTO app.categories (category_id, kind, name_en) VALUES (gen_random_uuid(), 'expense', 'Nobody')")), DENIED);
  await refused(as(null, client => client.query(NEW_ACCOUNT, [randomUUID(), a, a])), DENIED);
  await refused(as(null, client => addRate(client, {})), DENIED);
  await refused(as(null, client => addBudget(client, {month: '2010-12-01'})), DENIED);
  for (const table of [...SHARED, 'budgets', 'category_orders', 'work_entries']) assert.equal((await as(null, client => client.query(`UPDATE app.${table} SET version = version + 1`))).rowCount, 0, table);
});
test('a person reads and writes only their own rows', async () => {
  const theirs = await setUpBoth();
  await as(a, async client => {
    assert.deepEqual(await ownersSeen(client), [a]);
    assert.equal((await client.query('SELECT 1 FROM app.commands WHERE owner_user_id <> $1', [a])).rowCount, 0);
    for (const sql of ['UPDATE app.transactions SET voided_at = now(), version = version + 1 WHERE owner_user_id = $1', 'UPDATE app.entries SET amount = -1 WHERE owner_user_id = $1', 'UPDATE app.budgets SET amount = 100, version = version + 1 WHERE owner_user_id = $1',
      "UPDATE app.commands SET response = '{}' WHERE owner_user_id = $1", "UPDATE app.users SET default_currency = 'USD', version = version + 1 WHERE user_id = $1",
      'UPDATE app.users SET default_account_id = NULL, version = version + 1 WHERE user_id = $1', "UPDATE app.category_orders SET category_ids = '{}', version = version + 1 WHERE owner_user_id = $1"]) assert.equal((await client.query(sql, [b])).rowCount, 0, sql);
  });
  await refused(as(a, client => add(client, {person: b, lines: [[others, -100]]})), DENIED);
  await refused(as(a, client => addBudget(client, {person: b, month: '2010-12-01'})), DENIED);
  await refused(as(a, client => setOrder(client, b)), DENIED);
  await refused(as(a, client => client.query("INSERT INTO app.commands (request_id, owner_user_id, operation, payload_hash) VALUES (gen_random_uuid(), $1, 'test', 'x')", [b])), DENIED);
  // The keys refuse a mixture of people for everybody, the owner role too.
  await refused(as(a, client => add(client, {lines: [[others, -100]]})), KEY);
  await refused(as(a, client => add(client, {kind: 'transfer', lines: [[cash, -100], [others, 100]]})), KEY);
  await refused(owner.query('UPDATE app.entries SET account_id = $2 WHERE transaction_id = $1', [theirs, cash]), KEY);
  // Nor does an account ever move to someone else with what is in it.
  for (const client of [api, owner]) await refused(client === api ? as(a, () => client.query('UPDATE app.accounts SET owner_user_id = $1, version = version + 1 WHERE account_id = $2', [b, cash])) : client.query('UPDATE app.accounts SET owner_user_id = $1, version = version + 1 WHERE account_id = $2', [b, cash]), GUARD);
  await refused(as(a, client => client.query('INSERT INTO app.entries (transaction_id, transaction_owner_user_id, owner_user_id, line_no, account_id, amount) VALUES ($1, $2, $2, 2, $3, 5)', [theirs, a, cash])), KEY);
  await refused(as(a, client => client.query('INSERT INTO app.entries (transaction_id, transaction_owner_user_id, owner_user_id, line_no, account_id, amount) VALUES ($1, $2, $2, 2, $3, 5)', [theirs, b, others])), DENIED);
});
test("nothing the API login can read shows a normal person the other's amounts, notes or use of an account", async () => {
  const [used, unused] = [await addAccount(b), await addAccount(b)];
  await setUpBoth(used);
  const {rows: readable} = await owner.query("SELECT relname AS name FROM pg_class WHERE relnamespace = 'app'::regnamespace AND relkind IN ('r', 'v', 'm') AND has_any_column_privilege($1, oid, 'SELECT')", [apiSettings.user]);
  assert.ok(readable.length >= 10);
  const traces = async (client: pg.Client) => {
    const found: string[] = [];
    // Ids and times are left out: they hold every number by chance sooner or later.
    for (const {name} of readable) if ((await client.query(`SELECT 1 FROM app.${name} AS item WHERE regexp_replace(item::text, '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|:[0-9]{2}\\.[0-9]+', '', 'g') ~ '86420975|97531|Kept private'`)).rowCount) found.push(name);
    return found.sort();
  };
  assert.deepEqual(await as(a, traces), []);
  assert.deepEqual(await as(a, traces, {viewing: b}), []);
  assert.deepEqual(await as(boss, traces), []);
  // The search does find them where they may be seen.
  for (const seen of [await as(b, traces), await as(boss, traces, {viewing: b})]) assert.deepEqual(seen, ['account_balances', 'account_values', 'budgets', 'entries', 'rate_pairs', 'transactions', 'work_entries']);
  // An account answers a super user alike, whether its owner has used it or not. Nobody can hold it to find out.
  for (const account of [used, unused]) {
    for (const person of [a, boss]) assert.deepEqual(await as(person, async client => (await client.query("SELECT app.hold_accounts($1::uuid[]) AS held, (SELECT count(*)::int FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid()) AS locks", [[account, cash]])).rows), [{held: false, locks: 0}]);
    for (const change of ["currency = 'JPY'", `owner_user_id = '${a}'`, 'account_id = gen_random_uuid()']) await refused(as(boss, client => client.query(`UPDATE app.accounts SET ${change}, version = version + 1 WHERE account_id = $1`, [account])), GUARD, change);
    for (const change of ["account_type = 'cash'", "name = name || ' new'", 'archived_at = now()', 'archived_at = NULL']) for (const [person, changed] of [[boss, 1], [a, 0]] as const) assert.equal((await as(person, client => client.query(`UPDATE app.accounts SET ${change}, version = version + 1 WHERE account_id = $1`, [account]))).rowCount, changed, change);
  }
});
test("a person keeps their own accounts, a super user everybody's, and all people the categories", async () => {
  const id = randomUUID();
  await as(boss, client => client.query(NEW_ACCOUNT, [id, b, boss]));
  assert.equal((await as(b, client => client.query('UPDATE app.accounts SET archived_at = now(), version = version + 1, updated_by = $2 WHERE account_id = $1', [id, b]))).rowCount, 1);
  await refused(as(a, client => client.query(NEW_ACCOUNT, [randomUUID(), b, a])), DENIED);
  await as(a, client => client.query("INSERT INTO app.categories (category_id, kind, name_en, created_by, updated_by) VALUES ($1::uuid, 'income', $1::uuid::text, $2, $2)", [id, a]));
  assert.equal((await as(b, client => client.query('UPDATE app.categories SET archived_at = now(), version = version + 1, updated_by = $2 WHERE category_id = $1', [id, b]))).rowCount, 1);
  for (const [person, icon] of [[a, 'gift'], [b, '']]) assert.equal((await as(person, client => client.query('UPDATE app.categories SET icon = $2, version = version + 1 WHERE category_id = $1', [id, icon]))).rowCount, 1);
});
test('a transfer to another person is entered by the sender only, and only as money coming in', async () => {
  const [sender, receiver, third] = [await addPerson(), await addPerson(), await addPerson()], [from, own, to, dollars] = [await addAccount(sender), await addAccount(sender), await addAccount(receiver), await addAccount(receiver, 'USD')];
  const send = (more: New = {}, person = sender) => as(person, client => add(client, {kind: 'transfer', person: sender, receiver, lines: [[from, -100], [to, 100, receiver]], ...more}));
  const others = rule('entries_others_account'), told = rule('transactions_counterparty');
  for (const [wrong, expected] of [
    // Nothing leaves someone else's account, whatever it is called.
    [{lines: [[from, 100], [to, -100, receiver]]}, others], [{lines: [[to, -100, receiver], [from, 100]]}, others], [{lines: [[to, 100, receiver]]}, others], [{kind: 'expense', lines: [[to, -100, receiver]], receiver: null}, others], [{kind: 'adjustment', lines: [[to, -100, receiver]], receiver: null}, others], [{kind: 'opening', lines: [[to, 100, receiver]], receiver: null}, others],
    // An account is not somebody else's than it says, and the right person is told, nobody else.
    [{lines: [[from, -100], [to, 100]]}, KEY], [{lines: [[from, -100], [to, 100, third]], receiver: third}, KEY],
    [{receiver: null}, told], [{receiver: third}, told], [{lines: [[from, -100], [own, 100]]}, told], [{receiver: sender}, rule('transactions_counterparty_kind')], [{kind: 'income', lines: [[from, 100]]}, rule('transactions_counterparty_kind')],
    // The other rules hold here too.
    [{lines: [[from, -100], [to, 99, receiver]]}, rule('transactions_entries')], [{estimate: true}, rule('transactions_estimate')],
  ] as [New, typeof KEY][]) await refused(send(wrong), expected, JSON.stringify(wrong));
  await refused(send({}, receiver), DENIED);
  await refused(send({}, boss), DENIED);

  const id = await send(), abroad = await send({lines: [[from, -7_310], [dollars, 200, receiver]], estimate: true});
  // Each sees their own balance. The sender does not see the line in the other's account as one.
  assert.deepEqual([await balance(from, sender), await balance(to, sender), await balance(from, receiver), await balance(to, receiver), await balance(dollars, receiver)], [-7_410, null, null, 100, 200]);
  const lines = (person: string, viewing = '') => as(person, async client => (await client.query('SELECT transaction_id AS id, line_no AS line, account_id AS account FROM app.entries WHERE transaction_id = ANY($1) ORDER BY transaction_id = $2, line_no', [[id, abroad], abroad])).rows.map(row => [row.id, row.line, row.account]), {viewing});
  const received = [[id, 2, to], [abroad, 2, dollars]], sent = [[id, 1, from], [id, 2, to], [abroad, 1, from], [abroad, 2, dollars]];
  assert.deepEqual([await lines(sender), await lines(receiver), await lines(third), await lines(boss), await lines(boss, receiver), await lines(boss, sender)], [sent, received, [], [], received, sent]);
  assert.equal((await as(receiver, client => client.query("SELECT 1 FROM app.transactions AS item WHERE item::text ~ '7310'"))).rowCount, 0);
  // The exchange suggests nothing to the person who only received it. In a view of the sender the account sent to has its name.
  for (const [person, seen] of [[sender, 1], [receiver, 0]] as const) assert.equal((await as(person, client => client.query('SELECT 1 FROM app.rate_pairs'))).rowCount, seen);
  assert.deepEqual((await as(boss, client => client.query('SELECT account_id AS id FROM app.accounts WHERE owner_user_id <> $1', [sender]), {viewing: sender})).rows.map(row => row.id).sort(), [to, dollars].sort());
  assert.equal((await as(boss, client => client.query('SELECT 1 FROM app.accounts WHERE owner_user_id <> $1', [receiver]), {viewing: receiver})).rowCount, 0);

  const touch = (client: pg.Client, set = 'note = note') => client.query(`UPDATE app.transactions SET ${set}, version = version + 1 WHERE transaction_id = $1`, [id]);
  for (const person of [receiver, third, boss]) await as(person, async client => {
    for (const set of ['voided_at = now()', "note = 'x'"]) assert.equal((await touch(client, set)).rowCount, 0);
    assert.equal((await client.query('UPDATE app.entries SET amount = 1 WHERE transaction_id = $1', [id])).rowCount, 0);
  });
  // The sender may change the amount or the account, but not take money out, and not to someone else.
  const line = (set: string, client = api) => as(sender, async () => {await touch(client); await client.query(`UPDATE app.entries SET ${set} WHERE transaction_id = $1 AND line_no = 2`, [id])}, {client});
  await refused(line('amount = -100'), others);
  await refused(line(`account_id = '${own}'`), KEY);
  await refused(owner.query('UPDATE app.transactions SET counterparty_user_id = $2, version = version + 1 WHERE transaction_id = $1', [id, third]), GUARD);
  await refused(line(`account_id = '${own}', owner_user_id = '${sender}'`, owner), told);
  assert.deepEqual([await balance(from, sender), await balance(to, receiver)], [-7_410, 100]);
});
test('a view works for a super user only, and never writes', async () => {
  await setUpBoth();
  await as(a, async client => assert.deepEqual(await ownersSeen(client), [a]), {viewing: b});
  await as(boss, async client => {
    assert.deepEqual(await ownersSeen(client), [b]);
    for (const table of [...PERSONAL, ...SHARED]) assert.ok(await rowsSeen(client, table) > 0, table);
    assert.equal(await rowsSeen(client, 'commands'), 0);
    for (const table of [...SHARED, 'users', 'budgets', 'category_orders']) assert.equal((await client.query(`UPDATE app.${table} SET version = version + 1`)).rowCount, 0, table);
    assert.equal((await client.query('UPDATE app.transactions SET voided_at = now(), version = version + 1')).rowCount, 0);
    assert.equal((await client.query('UPDATE app.entries SET amount = 1')).rowCount, 0);
  }, {viewing: b});
  for (const person of [boss, b]) await refused(as(boss, client => add(client, {person, lines: [[others, -100]]}), {viewing: b}), DENIED);
  await refused(as(boss, client => client.query(NEW_ACCOUNT, [randomUUID(), boss, boss]), {viewing: b}), DENIED);
  await refused(as(boss, client => client.query("INSERT INTO app.categories (category_id, kind, name_en) VALUES (gen_random_uuid(), 'expense', 'In a view')"), {viewing: b}), DENIED);
  await refused(as(boss, client => addRate(client, {person: boss}), {viewing: b}), DENIED);
  for (const person of [boss, b]) for (const write of [(client: pg.Client): Promise<unknown> => addBudget(client, {person, month: '2010-12-01'}), (client: pg.Client) => setOrder(client, person, 'income')]) await refused(as(boss, write, {viewing: b}), DENIED);
  // Without a view a super user is like everyone else.
  await as(boss, async client => assert.deepEqual(await ownersSeen(client), []));
  await refused(as(boss, client => add(client, {person: b, lines: [[others, -100]]})), DENIED);
  await refused(as(boss, client => addBudget(client, {person: b, month: '2010-12-01'})), DENIED);
  // Taken away, it stops at once.
  await owner.query('UPDATE app.users SET is_super = false, version = version + 1 WHERE user_id = $1', [boss]);
  await as(boss, async client => assert.deepEqual(await ownersSeen(client), []), {viewing: b});
  await refused(as(boss, client => client.query(NEW_ACCOUNT, [randomUUID(), b, boss])), DENIED);
});
test('nobody makes themselves a super user', async () => {
  await refused(as(a, client => client.query('UPDATE app.users SET is_super = true, version = version + 1 WHERE user_id = $1', [a])), DENIED);
});
