import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {after, before, mock, test} from 'node:test';
import type pg from 'pg';
import {parseCommand, runCommand} from '../../services/api/commands.ts';
import {createHandler} from '../../services/api/handler.ts';
import {signedInUser, type User} from '../../services/api/people.ts';
import {createPool} from '../../services/lib/database.ts';
import {verifyFirebaseClaims} from '../../services/lib/firebase-claims.ts';
import {syntheticVerifyIdToken} from '../../services/test-support/synthetic-sign-in.ts';
import {apiSettings, connectOwner} from './connections.ts';

type Row = Record<string, string | number | null>;
type Body = Record<'code' | 'field', string | undefined> & Record<'record' | 'current' | 'user', Row> & Record<'accounts' | 'categories' | 'people' | 'currencies', Row[]> & {replayed?: boolean};
const alex = 'alex@example.test', sam = 'sam@example.test';
const projectId = 'test-project';
const pool = createPool(apiSettings);
const server = createServer(createHandler({origins: [], pool, verify: verifyFirebaseClaims({verifyIdToken: syntheticVerifyIdToken(projectId), projectId})}));
const logged: string[] = [];
let owner: pg.Client, base = '', alexId = '', samId = '';

const addPerson = async (email: string, name: string, active = true): Promise<string> =>
  (await owner.query('INSERT INTO app.users (email, display_name, active) VALUES ($1, $2, $3) RETURNING user_id', [email, name, active])).rows[0].user_id;
before(async () => {
  mock.method(console, 'log', (line: string) => {logged.push(line)});
  owner = await connectOwner();
  alexId = await addPerson(alex, 'Alex');
  samId = await addPerson(sam, 'Sam');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {server.close(); await pool.end(); await owner.end()});

async function call(path: string, init: RequestInit = {}, email = alex): Promise<{status: number; body: Body}> {
  const response = await fetch(`${base}${path}`, {...init, headers: {authorization: `Bearer synthetic:${email}`, ...init.headers}});
  return {status: response.status, body: await response.json() as Body};
}
const post = (command: unknown, email = alex) => call('/api/commands', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(command)}, email);
const run = (operation: string, data: object, expectedVersion?: number, requestId: string = randomUUID()) => post({requestId, operation, data, expectedVersion});
const account = (name: string, more: object = {}) => ({accountId: randomUUID(), name, accountType: 'bank', ownerUserId: null, currency: 'THB', ...more});
const count = async (sql: string, values: unknown[]): Promise<number> => (await owner.query(`SELECT count(*)::int AS n FROM app.${sql}`, values)).rows[0].n;

test('many first requests at once tie the person to one Google identity, once', async () => {
  const answers = await Promise.all(Array.from({length: 6}, () => call('/api/session')));
  for (const {status, body} of answers) {
    assert.equal(status, 200);
    assert.deepEqual(body.user, {userId: alexId, displayName: 'Alex', email: alex, defaultCurrency: 'THB', language: 'en', version: 2});
  }
  assert.deepEqual(answers[0].body.people.filter(person => [alexId, samId].includes(String(person.userId))), [{userId: alexId, displayName: 'Alex'}, {userId: samId, displayName: 'Sam'}]);
  assert.deepEqual(answers[0].body.currencies[0], {code: 'THB', exponent: 2, nameEn: 'Thai baht', nameTh: 'บาทไทย'});
  assert.equal(await count("audit_log WHERE record_id = $1 AND action = 'update' AND user_id = $1", [alexId]), 1);
});
test('people who are not allowed are refused and nothing is created', async () => {
  await addPerson('inactive@example.test', 'Inactive', false);
  const before = await count('users', []);
  for (const email of ['stranger@example.test', 'inactive@example.test']) for (const answer of [await call('/api/session', {}, email), await post({}, email)]) {
    assert.equal(answer.status, 403);
    assert.equal(answer.body.code, 'not_allowed');
  }
  assert.equal(await count('users', []), before);
  assert.equal(await count("users WHERE email = 'inactive@example.test' AND firebase_uid IS NULL", []), 1);
});
test('the first sign-in checks revocation even on a read; later the identity and the email must both match', async () => {
  await addPerson('first@example.test', 'First');
  const asked: unknown[] = [];
  const as = (subject: string, email: string, checkRevoked = false) => signedInUser(pool, async (_authorization, options) => {asked.push(options?.checkRevoked); return {ok: true, subject, email}}, 'x', checkRevoked);
  const notAllowed = {status: 403, code: 'not_allowed'};
  assert.equal((await as('uid-first', 'first@example.test')).displayName, 'First');
  assert.deepEqual(asked, [false, true]);
  await as('uid-first', 'first@example.test');
  assert.deepEqual(asked, [false, true, false]);
  await assert.rejects(as('uid-other', 'first@example.test'), notAllowed);
  await assert.rejects(as('uid-first', 'changed@example.test'), notAllowed);
  await assert.rejects(as('uid-first', sam), notAllowed);
  await assert.rejects(as('uid-first', ''), notAllowed);
  // A revoked sign-in never makes the tie.
  await addPerson('revoked@example.test', 'Revoked');
  await assert.rejects(signedInUser(pool, async (_authorization, options) => options?.checkRevoked ? {ok: false, status: 401, code: 'session_invalid'} : {ok: true, subject: 'uid-revoked', email: 'revoked@example.test'}, 'x', false), {status: 401});
  assert.equal(await count("users WHERE email = 'revoked@example.test' AND firebase_uid IS NULL", []), 1);
});
test('an account is added, changed, archived and restored, with its history', async () => {
  const data = account('  Main bank ', {ownerUserId: alexId});
  const added = await run('account.create', data);
  assert.equal(added.status, 200);
  assert.equal(added.body.replayed, false);
  const {createdAt, updatedAt, ...rest} = added.body.record;
  assert.deepEqual(rest, {accountId: data.accountId, name: 'Main bank', accountType: 'bank', ownerUserId: alexId, currency: 'THB', archivedAt: null, version: 1});
  assert.ok(createdAt && updatedAt);
  const changed = await run('account.update', {accountId: data.accountId, name: 'Joint bank', accountType: 'card', ownerUserId: null}, 1);
  assert.deepEqual([changed.body.record.name, changed.body.record.accountType, changed.body.record.ownerUserId, changed.body.record.version], ['Joint bank', 'card', null, 2]);
  const archived = await run('account.archive', {accountId: data.accountId}, 2);
  assert.ok(archived.body.record.archivedAt);
  assert.ok((await call('/api/accounts')).body.accounts.some(item => item.accountId === data.accountId && item.archivedAt));
  assert.equal((await run('account.restore', {accountId: data.accountId}, 3)).body.record.archivedAt, null);
  assert.equal(await count('audit_log WHERE record_id = $1 AND user_id = $2 AND request_id IS NOT NULL', [data.accountId, alexId]), 4);
});
test('a category is added, renamed, archived and restored', async () => {
  const categoryId = randomUUID();
  assert.equal((await run('category.create', {categoryId, kind: 'expense', nameTh: 'สัตว์เลี้ยง'})).body.record.nameEn, null);
  assert.equal((await run('category.update', {categoryId, nameEn: 'Pets', nameTh: null}, 1)).body.record.nameTh, null);
  assert.ok((await run('category.archive', {categoryId}, 2)).body.record.archivedAt);
  assert.equal((await run('category.restore', {categoryId}, 3)).body.record.version, 4);
  assert.equal((await call('/api/categories')).body.categories.find(item => item.categoryId === categoryId)?.nameEn, 'Pets');
  assert.deepEqual((await run('category.create', {categoryId: randomUUID(), kind: 'expense', nameEn: 'pets'})).body.field, 'nameEn');
  // Added ones come after the starting ones and before Other, by name in the person's language.
  await run('category.create', {categoryId: randomUUID(), kind: 'expense', nameEn: 'Zoo', nameTh: 'กขค'});
  await run('category.create', {categoryId: randomUUID(), kind: 'expense', nameEn: 'Art', nameTh: 'ศิลปะ'});
  const added = async () => (await call('/api/categories')).body.categories.filter(item => item.kind === 'expense').slice(-5).map(item => item.nameEn);
  assert.deepEqual(await added(), ['Fees & taxes', 'Art', 'Pets', 'Zoo', 'Other']);
  const version = Number((await call('/api/session')).body.user.version);
  await run('settings.update', {language: 'th'}, version);
  assert.deepEqual((await added()).filter(name => name !== 'Pets'), ['Fees & taxes', 'Zoo', 'Art', 'Other']);
  await run('settings.update', {language: 'en'}, version + 1);
});
test('settings belong to the signed-in person and are kept', async () => {
  const version = Number((await call('/api/session')).body.user.version);
  const {body} = await run('settings.update', {defaultCurrency: 'JPY'}, version);
  assert.deepEqual([body.record.defaultCurrency, body.record.language, body.record.version], ['JPY', 'en', version + 1]);
  assert.equal((await run('settings.update', {language: 'th'}, version + 1)).body.record.defaultCurrency, 'JPY');
  assert.deepEqual((await call('/api/session')).body.user, {userId: alexId, displayName: 'Alex', email: alex, defaultCurrency: 'JPY', language: 'th', version: version + 2});
  assert.equal((await call('/api/session', {}, sam)).body.user.defaultCurrency, 'THB');
});
test('the same request sent many times at once makes one change and one stored result', async () => {
  const data = account('Once only'), requestId = randomUUID(), command = {requestId, operation: 'account.create', data};
  const answers = await Promise.all(Array.from({length: 12}, () => post(command)));
  assert.deepEqual(answers.map(answer => answer.status), Array(12).fill(200));
  assert.equal(answers.filter(answer => !answer.body.replayed).length, 1);
  for (const {body} of answers) assert.deepEqual(body.record, answers[0].body.record);
  assert.equal(await count('accounts WHERE account_id = $1', [data.accountId]), 1);
  assert.equal(await count('commands WHERE request_id = $1 AND response IS NOT NULL', [requestId]), 1);
  assert.equal(await count('audit_log WHERE record_id = $1', [data.accountId]), 1);
  // Later, after another change, the first result still comes back.
  await run('account.archive', {accountId: data.accountId}, 1);
  const later = await post(command);
  assert.deepEqual([later.body.replayed, later.body.record], [true, answers[0].body.record]);
});
test('the same request on many connections, as from two running copies of the API, still makes one change', async () => {
  const pools = Array.from({length: 5}, () => createPool(apiSettings));
  try {
    const user = {userId: alexId} as User, data = account('Many connections');
    const command = parseCommand({requestId: randomUUID(), operation: 'account.create', data});
    await Promise.all(pools.flatMap(each => [each.query('SELECT 1'), each.query('SELECT 1')]));
    const results = await Promise.all([...pools, ...pools].map(each => runCommand(each, user, command)));
    assert.equal(results.filter(result => !result.replayed).length, 1);
    assert.equal(new Set(results.map(result => result.record.accountId)).size, 1);
    assert.equal(await count('accounts WHERE account_id = $1', [data.accountId]), 1);
    assert.equal(await count('audit_log WHERE record_id = $1', [data.accountId]), 1);
  } finally {
    await Promise.all(pools.map(each => each.end()));
  }
});
test('a request id is never reused for something else, even at the same moment', async () => {
  const requestId = randomUUID(), first = account('Reuse A'), second = account('Reuse B');
  const answers = await Promise.all([first, second].map(data => post({requestId, operation: 'account.create', data})));
  assert.deepEqual(answers.map(answer => answer.status).sort(), [200, 409]);
  assert.equal(answers.find(answer => answer.status === 409)?.body.code, 'request_id_reused');
  assert.equal(await count("accounts WHERE name LIKE 'Reuse _'", []), 1);
  const winner = answers[0].status === 200 ? first : second;
  assert.equal((await post({requestId, operation: 'account.create', data: winner}, sam)).body.code, 'request_id_reused');
});
test('of two changes to the same version one wins; the other gets the current record', async () => {
  const data = account('Contested');
  await run('account.create', data);
  const answers = await Promise.all(['Left', 'Right'].map(name => run('account.update', {accountId: data.accountId, name, accountType: 'bank', ownerUserId: null}, 1)));
  assert.deepEqual(answers.map(answer => answer.status).sort(), [200, 409]);
  const lost = answers.find(answer => answer.status === 409)?.body, won = answers.find(answer => answer.status === 200)?.body;
  assert.equal(lost?.code, 'version_conflict');
  assert.deepEqual(lost?.current, won?.record);
  assert.equal((await run('account.archive', {accountId: randomUUID()}, 1)).body.code, 'not_found');
});
test('a refused change leaves nothing behind, and its request id still works once corrected', async () => {
  const taken = account('Taken'), requestId = randomUUID(), again = account('TAKEN');
  await run('account.create', taken);
  const refused = await run('account.create', again, undefined, requestId);
  assert.deepEqual([refused.status, refused.body.code, refused.body.field], [409, 'name_taken', 'name']);
  assert.equal(await count('commands WHERE request_id = $1', [requestId]), 0);
  assert.equal((await run('account.create', {...again, name: 'Free'}, undefined, requestId)).status, 200);
  // An archived name can be used again; then the first cannot come back under it.
  await run('account.archive', {accountId: taken.accountId}, 1);
  assert.equal((await run('account.create', account('Taken'))).status, 200);
  assert.equal((await run('account.restore', {accountId: taken.accountId}, 2)).body.code, 'name_taken');
});
test('badly formed requests are refused with the field', async () => {
  const good = account('Never made'), id = {accountId: good.accountId};
  const cases: [string, unknown, string, unknown?][] = [
    ['account.create', {...good, name: ' '}, 'name'], ['account.create', {...good, name: 'x'.repeat(61)}, 'name'], ['account.create', {...good, name: 'a\nb'}, 'name'], ['account.create', {...good, name: 5}, 'name'],
    ['account.create', {...good, accountType: 'gold'}, 'accountType'], ['account.create', {...good, currency: 'thb'}, 'currency'], ['account.create', {...good, currency: 'XXX'}, 'currency'],
    ['account.create', {...good, ownerUserId: undefined}, 'ownerUserId'], ['account.create', {...good, ownerUserId: randomUUID()}, 'ownerUserId'], ['account.create', {...good, accountId: 'x'}, 'accountId'],
    ['account.create', {...good, version: 9}, 'data'], ['account.create', [], 'data'], ['account.create', good, 'expectedVersion', 1],
    ['account.update', {...id, name: 'A', accountType: 'bank', ownerUserId: null, currency: 'USD'}, 'data', 1],
    ['account.archive', id, 'expectedVersion'], ['account.archive', id, 'expectedVersion', '1'], ['account.archive', id, 'expectedVersion', 0],
    ['category.create', {categoryId: randomUUID(), kind: 'expense'}, 'nameEn'], ['category.update', {categoryId: randomUUID(), nameEn: 'Only one'}, 'nameTh', 1],
    ['settings.update', {}, 'data', 1], ['settings.update', {defaultCurrency: 'XXX'}, 'defaultCurrency', (await call('/api/session')).body.user.version], ['toString', {}, 'operation'], ['constructor', {}, 'operation'],
  ];
  for (const [operation, data, field, expectedVersion] of cases) {
    const {status, body} = await post({requestId: randomUUID(), operation, data, expectedVersion});
    assert.deepEqual([status, body.code, body.field], [400, 'invalid_request', field], `${operation} ${field}`);
  }
  assert.equal((await post({requestId: 'x', operation: 'account.create', data: good})).body.field, 'requestId');
  assert.equal((await post([])).body.field, 'body');
  assert.equal(await count('accounts WHERE account_id = $1', [good.accountId]), 0);
});
test('the body must be JSON of at most 16 KiB, and other routes do not exist', async () => {
  const send = (body: string, type = 'application/json') => call('/api/commands', {method: 'POST', headers: {'content-type': type}, body});
  assert.equal((await send('{}', 'text/plain')).status, 415);
  assert.equal((await send('{')).body.field, 'body');
  assert.equal((await send(' '.repeat(16 * 1024 - 2) + '{}')).body.field, 'requestId');
  const large = await send(' '.repeat(16 * 1024 - 1) + '{}');
  assert.deepEqual([large.status, large.body.code], [413, 'body_too_large']);
  assert.equal((await call('/api/commands')).status, 404);
  assert.equal((await call('/api/accounts', {method: 'DELETE'})).status, 404);
});
test('the log has no emails, names or payloads', () => {
  assert.ok(logged.length > 50);
  assert.doesNotMatch(logged.join('\n'), /example\.test|Alex|Sam|Once only|Taken|Pets|synthetic:/);
  assert.doesNotMatch(logged.join('\n'), /internal_error|service_unavailable/);
});
