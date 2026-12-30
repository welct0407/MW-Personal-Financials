import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {parseCommand, runCommand} from '../../services/api/commands.ts';
import {signedInUser, type User} from '../../services/api/people.ts';
import {createDatabase} from '../../services/lib/database.ts';
import {account, startApi} from './api-server.ts';
import {apiSettings, ownerRole} from './connections.ts';
import {address, jpegHead, LOGO, png} from './pictures.ts';

// Sam is the super user, which changes nothing in what Sam may write.
const alex = 'alex@example.test', sam = 'sam@example.test';
const {database, logged, call, post, run, runAs, addPerson, count} = await startApi(alex);
const alexId = await addPerson(alex, 'Alex'), samId = await addPerson(sam, 'Sam', {isSuper: true});

test('a database login that the row policies do not bind serves nobody', async () => {
  // The migration login, turned into the owner role as the runner does.
  const login = {user: process.env.DB_MIGRATOR_USER as string, password: process.env.DB_MIGRATOR_PASSWORD, options: `-c role=${ownerRole}`};
  const unbound = createDatabase({...apiSettings, ...login});
  try {
    await assert.rejects(signedInUser(unbound, async () => ({ok: true, subject: 'uid-x', email: alex}), 'x', false), /row policies/);
  } finally { await unbound.end(); }
});
test('many first requests at once tie the person to one Google identity, once', async () => {
  const answers = await Promise.all(Array.from({length: 6}, () => call('/api/session')));
  for (const {status, body} of answers) {
    assert.equal(status, 200);
    assert.deepEqual(body.user, {userId: alexId, displayName: 'Alex', email: alex, defaultCurrency: 'THB', defaultAccountId: null, language: 'en', isSuper: false, version: 2});
  }
  assert.deepEqual(answers[0].body.currencies[0], {code: 'THB', exponent: 2, nameEn: 'Thai baht', nameTh: 'บาทไทย'});
  assert.equal(await count("audit_log WHERE record_id = $1 AND action = 'update' AND user_id = $1", [alexId]), 1);
});
test('people who are not allowed are refused and nothing is created', async () => {
  await addPerson('inactive@example.test', 'Inactive', {active: false});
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
  const as = (subject: string, email: string, checkRevoked = false) => signedInUser(database, async (_authorization, options) => {asked.push(options?.checkRevoked); return {ok: true, subject, email}}, 'x', checkRevoked);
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
  await assert.rejects(signedInUser(database, async (_authorization, options) => options?.checkRevoked ? {ok: false, status: 401, code: 'session_invalid'} : {ok: true, subject: 'uid-revoked', email: 'revoked@example.test'}, 'x', false), {status: 401});
  assert.equal(await count("users WHERE email = 'revoked@example.test' AND firebase_uid IS NULL", []), 1);
});
test('an account is added, changed, archived and restored, with its history', async () => {
  const data = account('  Main bank ');
  const added = await run('account.create', data);
  assert.equal(added.status, 200);
  assert.equal(added.body.replayed, false);
  const {createdAt, updatedAt, ...rest} = added.body.record;
  assert.deepEqual(rest, {accountId: data.accountId, name: 'Main bank', accountType: 'bank', ownerUserId: alexId, currency: 'THB', logo: '', archivedAt: null, version: 1});
  assert.ok(createdAt && updatedAt);
  const changed = await run('account.update', {accountId: data.accountId, name: 'New bank', accountType: 'card'}, 1);
  assert.deepEqual([changed.body.record.name, changed.body.record.accountType, changed.body.record.version], ['New bank', 'card', 2]);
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
  const added = async () => (await call('/api/categories')).body.categories.filter(item => item.kind === 'expense' && !item.nameEn?.toString().startsWith('Budgets')).slice(-5).map(item => item.nameEn);
  assert.deepEqual(await added(), ['Fees & taxes', 'Art', 'Pets', 'Zoo', 'Other']);
  const version = Number((await call('/api/session')).body.user.version);
  await run('settings.update', {language: 'th'}, version);
  assert.deepEqual((await added()).filter(name => name !== 'Pets'), ['Fees & taxes', 'Zoo', 'Art', 'Other']);
  await run('settings.update', {language: 'en'}, version + 1);
});
test("a super user keeps the details of other people's accounts, and everybody else only their own", async () => {
  const data = account('House card', {accountType: 'card'}), {accountId} = data;
  const own = async () => (await call('/api/accounts')).body.accounts.find(item => item.accountId === accountId);
  const seen = async () => (await call(`/api/other-accounts?userId=${alexId}`, {}, sam)).body.accounts.find(item => item.accountId === accountId);
  await run('account.create', data);
  const {ownerUserId, balance, lastUsedAt, hasOpening} = await own() ?? {};
  assert.deepEqual([ownerUserId, balance, lastUsedAt, hasOpening], [alexId, 0, null, false]);
  assert.deepEqual(await seen(), {accountId, name: 'House card', accountType: 'card', currency: 'THB', archivedAt: null, version: 1});
  assert.equal((await runAs(sam, 'account.update', {accountId, name: 'Home card', accountType: 'card'}, 1)).status, 200);
  assert.equal((await own())?.name, 'Home card');
  assert.equal(await count("audit_log WHERE record_id = $1 AND action = 'update' AND user_id = $2", [accountId, samId]), 1);
  // Both at once: one is saved, and the other person gets what was saved.
  const answers = await Promise.all([alex, sam].map((email, index) => runAs(email, 'account.update', {accountId, name: `Card ${index}`, accountType: 'card'}, 2)));
  assert.deepEqual(answers.map(answer => answer.status).sort(), [200, 409]);
  const lost = answers.find(answer => answer.status === 409)?.body, won = answers.find(answer => answer.status === 200)?.body;
  assert.deepEqual([lost?.code, lost?.current], ['version_conflict', won?.record]);
  assert.ok((await runAs(sam, 'account.archive', {accountId}, 3)).body.record.archivedAt);
  assert.ok((await own())?.archivedAt && (await seen())?.archivedAt);
  assert.equal((await run('account.restore', {accountId}, 4)).body.record.archivedAt, null);

  // For anyone else, an account of another person is like one that does not exist, whatever is asked.
  const sams = account('Sam only');
  await runAs(sam, 'account.create', sams);
  for (const id of [sams.accountId, randomUUID()]) for (const version of [1, 7]) for (const [operation, more] of [['account.update', {name: 'Mine now', accountType: 'bank'}], ['account.archive', {}], ['account.restore', {}]] as const) {
    const {requestId, ...said} = (await run(operation, {accountId: id, ...more}, version)).body as object as Record<string, unknown>;
    assert.deepEqual(said, {code: 'not_found'}, operation);
  }
  assert.equal(await count("accounts WHERE account_id = $1 AND version = 1 AND name = 'Sam only'", [sams.accountId]), 1);
});
test('an account has a logo of its own, which stays until it is changed or taken away', async () => {
  const data = account('With a logo', {logo: LOGO}), {accountId} = data, name = {accountId, name: 'With a logo', accountType: 'bank'}, second = address(jpegHead(144), 'jpeg');
  const own = async () => (await call('/api/accounts')).body.accounts.find(item => item.accountId === accountId)?.logo;
  assert.equal((await run('account.create', data)).body.record.logo, LOGO);
  assert.equal(await own(), LOGO);
  // The website of 1.0.0 sends none, and so does anyone who changes only the name.
  assert.equal((await run('account.update', {...name, name: 'With the same logo'}, 1)).body.record.logo, LOGO);
  assert.equal((await run('account.update', {...name, logo: second}, 2)).body.record.logo, second);
  // Someone else was first: what is there now comes with its logo.
  const late = await run('account.update', {...name, logo: LOGO}, 2);
  assert.deepEqual([late.status, late.body.current.logo], [409, second]);
  for (const [operation, version] of [['account.archive', 3], ['account.restore', 4]] as const) assert.equal((await run(operation, {accountId}, version)).body.record.logo, second);
  assert.equal((await run('account.update', {...name, logo: ''}, 5)).body.record.logo, '');
  assert.equal(await own(), '');
  assert.equal(await count("audit_log WHERE record_id = $1 AND after->>'logo' = $2 AND before->>'logo' = $3 AND user_id = $4", [accountId, second, LOGO, alexId]), 1);

  // A super user changes it as they change the name; for anyone else the account is not there.
  assert.equal((await runAs(sam, 'account.update', {...name, logo: LOGO}, 6)).status, 200);
  assert.equal(await own(), LOGO);
  assert.equal((await call(`/api/accounts?as=${alexId}`, {}, sam)).body.accounts.find(item => item.accountId === accountId)?.logo, LOGO);
  const listed = (await call(`/api/other-accounts?userId=${alexId}`, {}, sam)).body.accounts.find(item => item.accountId === accountId);
  assert.ok(listed && !('logo' in listed));
  const sams = account('Sam with a logo', {logo: LOGO});
  await runAs(sam, 'account.create', sams);
  assert.deepEqual((({status, body}) => [status, body.code])(await run('account.update', {accountId: sams.accountId, name: 'Mine', accountType: 'bank', logo: ''}, 1)), [404, 'not_found']);
  assert.equal(await count('accounts WHERE account_id = $1 AND version = 1 AND logo = $2', [sams.accountId, LOGO]), 1);
});
test('an account belongs to the person it was added for, for good, and each person has their own names', async () => {
  const forAlex = account('Pocket', {accountType: 'cash', ownerUserId: alexId}), added = await runAs(sam, 'account.create', forAlex);
  assert.deepEqual([added.status, added.body.record.ownerUserId], [200, alexId]);
  assert.equal(await count('accounts WHERE account_id = $1 AND owner_user_id = $2 AND created_by = $3', [forAlex.accountId, alexId, samId]), 1);
  // Both may have a "Pocket", but nobody has two, whoever adds the second.
  assert.equal((await runAs(sam, 'account.create', account('pocket'))).body.record.ownerUserId, samId);
  for (const [email, ownerUserId] of [[sam, alexId], [sam, samId], [alex, alexId]]) assert.equal((await runAs(email, 'account.create', account('POCKET', {ownerUserId}))).body.code, 'name_taken');
  // It is a listed and active person, and is never changed later.
  const inactive = await addPerson('left@example.test', 'Left', {active: false});
  for (const ownerUserId of [randomUUID(), inactive, 'x', null]) {
    const answer = await runAs(sam, 'account.create', account('Nobody', {ownerUserId}));
    assert.deepEqual([answer.status, answer.body.code, answer.body.field], [400, 'invalid_request', 'ownerUserId'], String(ownerUserId));
  }
  for (const ownerUserId of [samId, inactive, randomUUID()]) assert.deepEqual((({status, body}) => [status, body.code, body.field])(await run('account.create', account('For another', {ownerUserId}))), [404, 'not_found', undefined]);
  for (const more of [{ownerUserId: samId}, {currency: 'USD'}]) assert.equal((await run('account.update', {accountId: forAlex.accountId, name: 'Pocket', accountType: 'cash', ...more}, 1)).body.field, 'data');
});
test("another person's accounts are listed to send money to, without anything that happens in them", async () => {
  const [open, closed] = [account('Listed', {ownerUserId: samId}), account('Listed before', {currency: 'USD', ownerUserId: samId})], ask = (query: string, email = alex) => call(`/api/other-accounts${query}`, {}, email);
  for (const data of [open, closed]) await runAs(sam, 'account.create', data);
  await runAs(sam, 'account.archive', {accountId: closed.accountId}, 1);
  const {status, body} = await ask(`?userId=${samId}`), listed = body.accounts;
  assert.deepEqual([status, Object.keys(body)], [200, ['accounts']]);
  assert.deepEqual(listed.find(item => item.accountId === open.accountId), {accountId: open.accountId, name: 'Listed', accountType: 'bank', currency: 'THB'});
  assert.ok(!JSON.stringify(listed).includes(closed.accountId));
  // No other list has them.
  for (const path of ['accounts', 'session', 'categories', 'transactions', 'transactions?show=deleted']) assert.ok(!JSON.stringify((await call(`/api/${path}`)).body).includes(open.accountId), path);
  const refusals: [string, number, string, string?][] = [[`?userId=${alexId}`, 404, 'not_found'], [`?userId=${randomUUID()}`, 404, 'not_found'], ['', 400, 'invalid_request', 'userId'], ['?userId=x', 400, 'invalid_request', 'userId'], [`?userId=${samId}&as=${samId}`, 400, 'invalid_request', 'query']];
  for (const [query, ...expected] of refusals) assert.deepEqual((answer => [answer.status, answer.body.code, answer.body.field].slice(0, expected.length))(await ask(query)), expected, query);
  assert.equal((await ask(`?userId=${alexId}&as=${alexId}`, sam)).body.field, 'query');
  // Whoever may not use the app any more is no choice.
  const left = await addPerson('gone@example.test', 'Gone', {active: false});
  for (const email of [alex, sam]) assert.equal((await ask(`?userId=${left}`, email)).status, 404);
  assert.ok(!(await call('/api/session')).body.people.some(person => person.userId === left));
});
test('both people keep the one list of categories, and an entry keeps its category', async () => {
  const categoryId = randomUUID(), wallet = account('Category wallet');
  const seen = async (email: string) => (await call('/api/categories', {}, email)).body.categories.find(item => item.categoryId === categoryId);
  await run('category.create', {categoryId, kind: 'income', nameEn: 'Prizes'});
  await run('account.create', wallet);
  const entry = {transactionId: randomUUID(), kind: 'income', occurredOn: '2026-01-05', accountId: wallet.accountId, note: null, categoryId, originalCurrency: 'THB', originalAmount: 500, accountAmount: 500, bahtAmount: 500, isEstimate: false};
  assert.equal((await run('transaction.create', entry)).status, 200);
  assert.equal((await runAs(sam, 'category.update', {categoryId, nameEn: 'Winnings', nameTh: null}, 1)).status, 200);
  assert.equal((await seen(alex))?.nameEn, 'Winnings');
  assert.equal(await count("audit_log WHERE record_id = $1 AND action = 'update' AND user_id = $2", [categoryId, samId]), 1);
  // Both at once: one is saved, and the other person gets what was saved.
  const answers = await Promise.all([alex, sam].map(email => runAs(email, 'category.update', {categoryId, nameEn: `By ${email}`, nameTh: null}, 2)));
  assert.deepEqual(answers.map(answer => answer.status).sort(), [200, 409]);
  const lost = answers.find(answer => answer.status === 409)?.body, won = answers.find(answer => answer.status === 200)?.body;
  assert.deepEqual([lost?.code, lost?.current], ['version_conflict', won?.record]);
  assert.equal((await runAs(sam, 'category.archive', {categoryId}, 3)).status, 200);
  assert.equal((await call(`/api/transactions?accountId=${wallet.accountId}`)).body.transactions[0].categoryId, categoryId);
  // How often a category is used is each person's own business.
  assert.deepEqual([(await seen(alex))?.recentCount, (await seen(sam))?.recentCount], [1, 0]);
  assert.equal((await run('category.restore', {categoryId}, 4)).body.record.archivedAt, null);
});
test('settings belong to the signed-in person and are kept', async () => {
  const version = Number((await call('/api/session')).body.user.version);
  const {body} = await run('settings.update', {defaultCurrency: 'JPY'}, version);
  assert.deepEqual([body.record.defaultCurrency, body.record.language, body.record.version], ['JPY', 'en', version + 1]);
  assert.equal((await run('settings.update', {language: 'th'}, version + 1)).body.record.defaultCurrency, 'JPY');
  assert.deepEqual((await call('/api/session')).body.user, {userId: alexId, displayName: 'Alex', email: alex, defaultCurrency: 'JPY', defaultAccountId: null, language: 'th', isSuper: false, version: version + 2});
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
  const databases = Array.from({length: 5}, () => createDatabase(apiSettings));
  try {
    const user = {userId: alexId} as User, data = account('Many connections');
    const command = parseCommand({requestId: randomUUID(), operation: 'account.create', data});
    const connect = (each: typeof database) => each.beforeSignIn(client => client.query('SELECT 1'));
    await Promise.all(databases.flatMap(each => [connect(each), connect(each)]));
    const results = await Promise.all([...databases, ...databases].map(each => runCommand(each, user, command)));
    assert.equal(results.filter(result => !result.replayed).length, 1);
    assert.equal(new Set(results.map(result => result.record.accountId)).size, 1);
    assert.equal(await count('accounts WHERE account_id = $1', [data.accountId]), 1);
    assert.equal(await count('audit_log WHERE record_id = $1', [data.accountId]), 1);
  } finally {
    await Promise.all(databases.map(each => each.end()));
  }
});
test('a request id is never reused for something else, even at the same moment', async () => {
  const requestId = randomUUID(), first = account('Reuse A'), second = account('Reuse B');
  const answers = await Promise.all([first, second].map(data => post({requestId, operation: 'account.create', data})));
  assert.deepEqual(answers.map(answer => answer.status).sort(), [200, 409]);
  assert.equal(answers.find(answer => answer.status === 409)?.body.code, 'request_id_reused');
  assert.equal(await count("accounts WHERE name LIKE 'Reuse _'", []), 1);
  const winner = answers[0].status === 200 ? first : second;
  // To the other person, even exactly the same request says no more than that.
  const others = await runAs(sam, 'account.create', winner, undefined, requestId);
  assert.deepEqual([others.status, others.body.code, others.body.record], [409, 'request_id_reused', undefined]);
});
test('of two changes to the same version one wins; the other gets the current record', async () => {
  const data = account('Contested');
  await run('account.create', data);
  const answers = await Promise.all(['Left', 'Right'].map(name => run('account.update', {accountId: data.accountId, name, accountType: 'bank'}, 1)));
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
/* What an expense that waited on a device relies on: the same request is sent again, perhaps days later, until it is answered. */
test('an expense sent again, at the same moment or later, is saved once and answered with the stored record', async () => {
  const {command, transactionId, accountId} = await waitingExpense('Sent again'), [first, second] = await Promise.all([post(command), post(command)]), rows = () => count('transactions WHERE transaction_id = $1', [transactionId]);
  assert.deepEqual([first.status, second.status, [first.body.replayed, second.body.replayed].sort()], [200, 200, [false, true]]);
  assert.deepEqual(first.body.record, second.body.record);
  // Even after the transaction was changed, the answer is the first one, and the change stays.
  assert.equal((await run('transaction.void', {transactionId}, 1)).body.record.version, 2);
  const later = await post(command);
  assert.deepEqual([later.status, later.body.replayed, later.body.record], [200, true, first.body.record]);
  assert.deepEqual([await rows(), await count('entries WHERE account_id = $1', [accountId]), await count("transactions WHERE transaction_id = $1 AND version = 2 AND voided_at IS NOT NULL", [transactionId])], [1, 1, 1]);
});
test('the request id of a saved expense is no good for another one, nor its transaction id for another request', async () => {
  const {command, transactionId} = await waitingExpense('Reused'), amounts = {originalAmount: 700, accountAmount: 700, bahtAmount: 700};
  assert.equal((await post(command)).status, 200);
  const changed = await post({...command, data: {...command.data, ...amounts}});
  assert.deepEqual([changed.status, changed.body.code], [409, 'request_id_reused']);
  // The table's own key: a second guard that needs no stored request.
  const again = await post({...command, requestId: randomUUID(), data: {...command.data, ...amounts}});
  assert.deepEqual([again.status, again.body.code, again.body.field], [400, 'invalid_request', 'transactionId']);
  assert.equal(await count('transactions WHERE transaction_id = $1 AND original_amount = 12000', [transactionId]), 1);
});
test('a refused expense leaves no trace, so the same request id is free once its date is right', async () => {
  const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const {command, transactionId} = await waitingExpense('Dates'), {requestId, data} = command;
  const ahead = await post({...command, data: {...data, occurredOn: day(2)}});
  assert.deepEqual([ahead.status, ahead.body.code, ahead.body.field], [400, 'invalid_request', 'occurredOn']);
  assert.deepEqual([await count('commands WHERE request_id = $1', [requestId]), await count('transactions WHERE transaction_id = $1', [transactionId])], [0, 0]);
  // One that waited for a month is as good as any, and a day ahead is another time zone.
  const late = await post({...command, data: {...data, occurredOn: day(-30)}});
  assert.deepEqual([late.status, late.body.record.occurredOn], [200, day(-30)]);
  assert.equal((await post((await waitingExpense('Dates, east', day(1))).command)).status, 200);
});
test('an expense is accepted in an account and a category that were archived while it waited', async () => {
  const {command, accountId, categoryId} = await waitingExpense('Archived meanwhile');
  assert.equal((await run('account.archive', {accountId}, 1)).status, 200);
  assert.equal((await run('category.archive', {categoryId}, 1)).status, 200);
  assert.equal((await post(command)).status, 200);
});
/** An expense as a device keeps it, in an account and a category of its own. */
async function waitingExpense(name: string, occurredOn = new Date().toISOString().slice(0, 10)) {
  const {accountId, ...rest} = account(name), categoryId: string = randomUUID(), transactionId: string = randomUUID();
  await run('account.create', {accountId, ...rest});
  await run('category.create', {categoryId, kind: 'expense', nameEn: name, nameTh: null, icon: ''});
  return {accountId, categoryId, transactionId, command: {requestId: randomUUID() as string, operation: 'transaction.create',
    data: {transactionId, kind: 'expense', occurredOn, accountId, note: null, categoryId, originalCurrency: 'THB', originalAmount: 12_000, accountAmount: 12_000, bahtAmount: 12_000, isEstimate: false}}};
}
test('badly formed requests are refused with the field', async () => {
  const good = account('Never made'), id = {accountId: good.accountId};
  const cases: [string, unknown, string, unknown?][] = [
    ['account.create', {...good, name: ' '}, 'name'], ['account.create', {...good, name: 'x'.repeat(61)}, 'name'], ['account.create', {...good, name: 'a\nb'}, 'name'], ['account.create', {...good, name: 5}, 'name'],
    ['account.create', {...good, accountType: 'gold'}, 'accountType'], ['account.create', {...good, currency: 'thb'}, 'currency'], ['account.create', {...good, currency: 'XXX'}, 'currency'],
    ['account.create', {...good, createdBy: alexId}, 'data'], ['account.create', {...good, accountId: 'x'}, 'accountId'],
    ['account.create', {...good, version: 9}, 'data'], ['account.create', [], 'data'], ['account.create', good, 'expectedVersion', 1],
    ['account.update', {...id, name: 'A', accountType: 'bank', currency: 'USD'}, 'data', 1],
    ...[address(png(32, 31)), address(png(8)), address(png(600)), address(png(16), 'jpeg'), address(Buffer.concat([png(16), Buffer.alloc(12_300)])), `data:image/svg+xml;base64,${btoa('<svg/>')}`, 'https://example.test/logo.png', `${LOGO} `, `${LOGO}=`, null, 5]
      .flatMap((logo): [string, unknown, string, unknown?][] => [['account.create', {...good, logo}, 'logo'], ['account.update', {...id, name: 'A', accountType: 'bank', logo}, 'logo', 1]]),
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
test('the body must be JSON of at most 32 KiB, and other routes do not exist', async () => {
  const send = (body: string, type = 'application/json') => call('/api/commands', {method: 'POST', headers: {'content-type': type}, body});
  assert.equal((await send('{}', 'text/plain')).status, 415);
  assert.equal((await send('{')).body.field, 'body');
  assert.equal((await send(' '.repeat(32 * 1024 - 2) + '{}')).body.field, 'requestId');
  const large = await send(' '.repeat(32 * 1024 - 1) + '{}');
  assert.deepEqual([large.status, large.body.code], [413, 'body_too_large']);
  assert.equal((await call('/api/commands')).status, 404);
  assert.equal((await call('/api/accounts', {method: 'DELETE'})).status, 404);
});
test('the log has no emails, names or payloads', () => {
  assert.ok(logged.length > 50);
  assert.doesNotMatch(logged.join('\n'), /example\.test|Alex|Sam|Once only|Taken|Pets|synthetic:|data:|base64|iVBOR/);
  assert.doesNotMatch(logged.join('\n'), /internal_error|service_unavailable/);
});
