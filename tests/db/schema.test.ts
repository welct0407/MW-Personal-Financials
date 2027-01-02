import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {after, afterEach, before, beforeEach, test} from 'node:test';
import type pg from 'pg';
import {apiSettings, connectApi, connectOwner} from './connections.ts';

// Each test runs in transactions that are rolled back, so nothing here is seen by the API tests.
let owner: pg.Client, api: pg.Client;
before(async () => {owner = await connectOwner(); api = await connectApi()});
after(async () => {await owner.end(); await api.end()});
beforeEach(async () => {await owner.query('BEGIN'); await api.query('BEGIN')});
afterEach(async () => {await owner.query('ROLLBACK'); await api.query('ROLLBACK')});

/** The statement must fail with this SQLSTATE; the transaction goes on. */
async function refused(client: pg.Client, code: string, sql: string, values: unknown[] = []) {
  await client.query('SAVEPOINT before_refusal');
  await assert.rejects(client.query(sql, values), (error: {code?: string}) => error.code === code, sql);
  await client.query('ROLLBACK TO SAVEPOINT before_refusal');
}
const DENIED = '42501', BROKEN_RULE = '23000', DUPLICATE = '23505', CHECK = '23514';
const addPerson = async (email = `${randomUUID()}@example.test`): Promise<string> =>
  (await owner.query('INSERT INTO app.users (email, display_name) VALUES ($1, $2) RETURNING user_id', [email, 'Test person'])).rows[0].user_id;
const addAccount = async (person: string, name = `Wallet ${randomUUID()}`): Promise<string> =>
  (await owner.query("INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) VALUES ($1, $2, 'cash', 'THB', $3, $3, $3) RETURNING account_id", [randomUUID(), name, person])).rows[0].account_id;

test('the first currencies and categories are there', async () => {
  const {rows: currencies} = await api.query('SELECT code, exponent FROM app.currencies');
  assert.equal(currencies.length, 14);
  assert.deepEqual(currencies.filter(row => row.exponent === 0).map(row => row.code).sort(), ['JPY', 'KRW', 'VND']);
  const {rows} = await owner.query('SELECT kind, count(*)::int AS n FROM app.categories WHERE created_by IS NULL AND name_en IS NOT NULL AND name_th IS NOT NULL GROUP BY kind ORDER BY kind');
  assert.deepEqual(rows, [{kind: 'expense', n: 14}, {kind: 'income', n: 5}]);
  // V4 gave each its icon, which is a change like any other: one step of the version and one audit row, by nobody.
  const {rows: icons} = await owner.query("SELECT string_agg(name_en || ': ' || icon, ', ' ORDER BY kind, sort_order) AS list, min(version) AS least, max(version) AS most FROM app.categories WHERE created_by IS NULL");
  assert.deepEqual(icons, [{least: 2, most: 2, list: 'Food & dining: meal, Groceries: groceries, Transport: transport, Housing: home, Utilities: utilities, Phone & internet: phone, Health: health, Shopping: shopping, Entertainment: entertainment, Travel: travel, Insurance: insurance, Family: family, Fees & taxes: fees, Other: other, Salary: salary, Business: business, Interest & dividends: interest, Gifts: gift, Other income: money'}]);
  const {rows: audit} = await owner.query("SELECT count(*)::int AS n, count(DISTINCT record_id)::int AS categories, count(user_id)::int AS people, count(request_id)::int AS requests FROM app.audit_log JOIN app.categories ON category_id = record_id WHERE created_by IS NULL");
  assert.deepEqual(audit, [{n: 19, categories: 19, people: 0, requests: 0}]);
});
test('the API role cannot delete, add people, change the audit log or change the schema', async () => {
  for (const table of ['currencies', 'users', 'accounts', 'categories', 'commands', 'audit_log', 'transactions', 'entries', 'fx_rates', 'budgets', 'category_orders', 'work_entries']) {
    await refused(api, DENIED, `DELETE FROM app.${table}`);
    await refused(api, DENIED, `TRUNCATE app.${table}`);
  }
  await refused(api, DENIED, "INSERT INTO app.users (email, display_name) VALUES ('new@example.test', 'New')");
  await refused(api, DENIED, 'SELECT * FROM app.audit_log');
  for (const column of ['email', 'display_name', 'active', 'is_super']) await refused(api, DENIED, `UPDATE app.users SET ${column} = ${column}`);
  await refused(api, DENIED, 'UPDATE app.commands SET payload_hash = payload_hash');
  for (const column of ['rate_id', 'currency', 'rate_on', 'created_at', 'created_by', 'updated_at']) await refused(api, DENIED, `UPDATE app.fx_rates SET ${column} = ${column}`);
  for (const column of ['budget_id', 'owner_user_id', 'category_id', 'starts_on', 'created_at', 'updated_at']) await refused(api, DENIED, `UPDATE app.budgets SET ${column} = ${column}`);
  for (const column of ['owner_user_id', 'kind', 'created_at', 'updated_at']) await refused(api, DENIED, `UPDATE app.category_orders SET ${column} = ${column}`);
  await refused(api, DENIED, 'UPDATE app.currencies SET exponent = 2');
  await refused(api, DENIED, 'UPDATE app.audit_log SET action = action');
  await refused(api, DENIED, "INSERT INTO app.audit_log (table_name, record_id, action, after) VALUES ('users', gen_random_uuid(), 'insert', '{}')");
  await refused(api, DENIED, 'CREATE TABLE app.extra (id int)');
  await refused(api, DENIED, 'CREATE TABLE public.extra (id int)');
  await refused(api, DENIED, 'SELECT * FROM public.flyway_schema_history');
  await refused(api, DENIED, 'SELECT app.write_audit()');
});
test('PUBLIC has no rights on the database, the schemas or anything in them', async () => {
  const {rows} = await owner.query(`
    SELECT 'database' AS what, datname::text AS name FROM pg_database, aclexplode(datacl) WHERE datname = current_database() AND grantee = 0
    UNION ALL SELECT 'schema', nspname FROM pg_namespace, aclexplode(coalesce(nspacl, acldefault('n', nspowner))) WHERE nspname IN ('app', 'public') AND grantee = 0
    UNION ALL SELECT 'relation', relname FROM pg_class, aclexplode(coalesce(relacl, acldefault('r', relowner))) WHERE relnamespace IN ('app'::regnamespace, 'public'::regnamespace) AND relkind IN ('r', 'v') AND grantee = 0
    UNION ALL SELECT 'function', proname FROM pg_proc, aclexplode(coalesce(proacl, acldefault('f', proowner))) WHERE pronamespace = 'app'::regnamespace AND grantee = 0`);
  assert.deepEqual(rows, []);
});
test('functions of later migrations start closed too', async () => {
  await owner.query('CREATE FUNCTION app.later() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$');
  const {rows} = await owner.query("SELECT has_function_privilege($1, 'app.later()', 'EXECUTE') AS allowed", [apiSettings.user]);
  assert.equal(rows[0].allowed, false);
});
test('an update must move the version up by exactly one', async () => {
  const person = await addPerson(), account = await addAccount(person);
  for (const change of ['version', 'version + 2', 'version - 1']) await refused(owner, BROKEN_RULE, `UPDATE app.accounts SET version = ${change} WHERE account_id = $1`, [account]);
  await refused(owner, BROKEN_RULE, "UPDATE app.accounts SET name = 'Other' WHERE account_id = $1", [account]);
  const {rows} = await owner.query("UPDATE app.accounts SET name = 'Other', version = version + 1, updated_at = '2000-01-01' WHERE account_id = $1 RETURNING version, updated_at > '2001-01-01' AS stamped", [account]);
  assert.deepEqual(rows, [{version: 2, stamped: true}]);
});
test('ids, currency, kind and origin never change', async () => {
  const person = await addPerson(), other = await addPerson(), account = await addAccount(person);
  const {rows: [{category_id: category}]} = await owner.query("SELECT category_id FROM app.categories WHERE name_en = 'Travel'");
  const {rows: [{rate_id: rate}]} = await owner.query("INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, created_by, updated_by) VALUES (gen_random_uuid(), 'TWD', '2026-01-01', 1000, 110000, $1, $1) RETURNING rate_id", [person]);
  const {rows: [{budget_id: budget}]} = await owner.query("INSERT INTO app.budgets (budget_id, owner_user_id, category_id, starts_on, amount) VALUES (gen_random_uuid(), $1, $2, '2026-01-01', 100) RETURNING budget_id", [person, category]);
  const tables = {
    budgets: {id: budget, key: 'budget_id', changes: ['budget_id = gen_random_uuid()', `owner_user_id = '${other}'`, "category_id = (SELECT category_id FROM app.categories WHERE name_en = 'Health')", "starts_on = '2026-02-01'", "created_at = '2000-01-01'"]},
    fx_rates: {id: rate, key: 'rate_id', changes: ['rate_id = gen_random_uuid()', "currency = 'JPY'", "rate_on = '2026-01-02'", "created_at = '2000-01-01'", `created_by = '${other}'`]},
    accounts: {id: account, key: 'account_id', changes: ['account_id = gen_random_uuid()', `owner_user_id = '${other}'`, "currency = 'JPY'", "created_at = '2000-01-01'", `created_by = '${other}'`]},
    categories: {id: category, key: 'category_id', changes: ['category_id = gen_random_uuid()', "kind = 'income'", "created_at = '2000-01-01'", `created_by = '${other}'`]},
    users: {id: person, key: 'user_id', changes: ['user_id = gen_random_uuid()', "created_at = '2000-01-01'"]},
  };
  await owner.query("INSERT INTO app.category_orders (owner_user_id, kind, category_ids) VALUES ($1, 'expense', $2)", [person, [category]]);
  for (const change of [`owner_user_id = '${other}'`, "kind = 'income'", "created_at = '2000-01-01'"]) await refused(owner, BROKEN_RULE, `UPDATE app.category_orders SET version = version + 1, ${change} WHERE owner_user_id = $1`, [person]);
  for (const [table, {id, key, changes}] of Object.entries(tables)) for (const change of changes) await refused(owner, BROKEN_RULE, `UPDATE app.${table} SET version = version + 1, ${change} WHERE ${key} = $1`, [id]);
});
test('only the owner role repairs the email or a used Google identity, with the version step and an audit row', async () => {
  // Committed, so that the API role sees the person.
  await owner.query('COMMIT');
  const person = await addPerson(), changed = `${randomUUID()}@example.test`;
  await api.query("SELECT set_config('app.user_id', $1, true)", [person]);
  await api.query('UPDATE app.users SET version = version + 1, firebase_uid = $2 WHERE user_id = $1', [person, `uid-${person}`]);
  for (const value of ["'uid-2'", 'NULL']) await refused(api, BROKEN_RULE, `UPDATE app.users SET version = version + 1, firebase_uid = ${value} WHERE user_id = $1`, [person]);
  await refused(api, DENIED, 'UPDATE app.users SET version = version + 1, email = $2 WHERE user_id = $1', [person, changed]);
  await api.query('COMMIT');
  await owner.query('BEGIN');
  await refused(owner, BROKEN_RULE, 'UPDATE app.users SET email = $2 WHERE user_id = $1', [person, changed]);
  await refused(owner, BROKEN_RULE, 'UPDATE app.users SET firebase_uid = NULL WHERE user_id = $1', [person]);
  await owner.query("UPDATE app.users SET version = version + 1, email = $2, firebase_uid = 'uid-3' WHERE user_id = $1", [person, changed]);
  await owner.query('UPDATE app.users SET version = version + 1, firebase_uid = NULL WHERE user_id = $1', [person]);
  const {rows} = await owner.query("SELECT after ->> 'email' = $2 AS changed, after ->> 'firebase_uid' AS uid FROM app.audit_log WHERE record_id = $1 ORDER BY audit_id DESC LIMIT 2", [person, changed]);
  assert.deepEqual(rows, [{changed: true, uid: null}, {changed: true, uid: 'uid-3'}]);
});
test('every write leaves an audit row with the person and the request', async () => {
  const person = await addPerson(), request = randomUUID();
  await owner.query("SELECT set_config('app.user_id', $1, true), set_config('app.request_id', $2, true)", [person, request]);
  const account = await addAccount(person, 'Audited');
  await owner.query("UPDATE app.accounts SET name = 'Safe', version = version + 1 WHERE account_id = $1", [account]);
  const {rows} = await owner.query("SELECT table_name, action, before ->> 'name' AS before, after ->> 'name' AS after, user_id, request_id FROM app.audit_log WHERE record_id = $1 ORDER BY audit_id", [account]);
  assert.deepEqual(rows, [
    {table_name: 'accounts', action: 'insert', before: null, after: 'Audited', user_id: person, request_id: request},
    {table_name: 'accounts', action: 'update', before: 'Audited', after: 'Safe', user_id: person, request_id: request},
  ]);
});
test('not even the owner changes the audit log', async () => {
  await addPerson();
  await refused(owner, BROKEN_RULE, 'UPDATE app.audit_log SET user_id = NULL');
  await refused(owner, BROKEN_RULE, 'DELETE FROM app.audit_log');
  await refused(owner, BROKEN_RULE, 'TRUNCATE app.audit_log');
});
test('a person has a live name once, whoever adds it; an archived name is free again', async () => {
  const person = await addPerson(), first = await addAccount(person, 'Holiday');
  await assert.doesNotReject(addAccount(person, 'Holiday fund'));
  await assert.doesNotReject(addAccount(await addPerson(), 'Holiday'));
  await refused(owner, DUPLICATE, "INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) VALUES (gen_random_uuid(), 'HOLIDAY', 'bank', 'USD', $1, $2, $2)", [person, await addPerson()]);
  await owner.query('UPDATE app.accounts SET archived_at = now(), version = version + 1 WHERE account_id = $1', [first]);
  await assert.doesNotReject(addAccount(person, 'holiday'));
  await refused(owner, DUPLICATE, 'UPDATE app.accounts SET archived_at = NULL, version = version + 1 WHERE account_id = $1', [first]);
  await refused(owner, DUPLICATE, "INSERT INTO app.categories (category_id, kind, name_en) VALUES (gen_random_uuid(), 'expense', 'travel')");
  await refused(owner, DUPLICATE, "INSERT INTO app.categories (category_id, kind, name_th) VALUES (gen_random_uuid(), 'expense', 'ท่องเที่ยว')");
  await owner.query("INSERT INTO app.categories (category_id, kind, name_en) VALUES (gen_random_uuid(), 'income', 'Travel')");
});
test('badly formed values are refused', async () => {
  await refused(owner, CHECK, "INSERT INTO app.users (email, display_name) VALUES ('Upper@example.test', 'A')");
  await refused(owner, CHECK, "INSERT INTO app.users (email, display_name) VALUES (' a@example.test', 'A')");
  await refused(owner, CHECK, "INSERT INTO app.users (email, display_name, language) VALUES ('a@example.test', 'A', 'de')");
  await refused(owner, CHECK, "INSERT INTO app.categories (category_id, kind) VALUES (gen_random_uuid(), 'expense')");
  await refused(owner, CHECK, "INSERT INTO app.categories (category_id, kind, name_en) VALUES (gen_random_uuid(), 'expense', repeat('x', 41))");
  const {rows: [{category_id: health}]} = await owner.query("SELECT category_id FROM app.categories WHERE name_en = 'Health'"), draw = 'UPDATE app.categories SET icon = $2, version = version + 1 WHERE category_id = $1';
  for (const icon of ['Meal', 'two words', '2nd', '-x', ' meal', 'meal\n', 'x'.repeat(33), 'อาหาร']) await refused(owner, CHECK, draw, [health, icon]);
  await refused(owner, '23502', draw, [health, null]);
  for (const icon of ['x'.repeat(32), 'a-2', '']) await owner.query(draw, [health, icon]);
  await refused(owner, BROKEN_RULE, "UPDATE app.categories SET icon = 'meal' WHERE category_id = $1", [health]);
  // Of a logo the database checks what its address looks like, and how long it is.
  const holder = await addPerson(), {rows: [{logo, account_id: held}]} = await owner.query("INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) VALUES (gen_random_uuid(), 'Held', 'bank', 'THB', $1, $1, $1) RETURNING account_id, logo", [holder]);
  assert.equal(logo, '');
  const show = 'UPDATE app.accounts SET logo = $2, version = version + 1 WHERE account_id = $1', start = 'data:image/png;base64,';
  for (const wrong of [' ', 'x', 'https://example.test/x.png', start, `${start}AAA\n`, `${start}AA A`, `${start}A===`, `${start}A-_A`, 'data:image/svg+xml;base64,AAAA', 'data:text/html;base64,AAAA', `x${start}AAAA`, `${start}${'A'.repeat(16_385 - start.length)}`]) await refused(owner, CHECK, show, [held, wrong]);
  await refused(owner, '23502', show, [held, null]);
  for (const right of [`${start}${'A'.repeat(16_384 - start.length)}`, 'data:image/jpeg;base64,AA==', '']) await owner.query(show, [held, right]);
  // A rate comes from the bank, or nothing is said about it.
  const typist = await addPerson(), add = (day: string, source: string | null): [string, unknown[]] => ["INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, source, created_by, updated_by) VALUES (gen_random_uuid(), 'TWD', $1, 1000, 110000, $2, $3, $3)", [day, source, typist]];
  // On days of its own: the other test files store rates at the same time.
  await owner.query(...add('2000-02-01', 'bot'));
  await owner.query(...add('2000-02-02', null));
  for (const source of ['BOT', '', 'me']) await refused(owner, CHECK, ...add('2000-02-03', source));
  await refused(owner, CHECK, "INSERT INTO app.currencies VALUES ('usd', 2, 'x', 'x', 1)");
});
