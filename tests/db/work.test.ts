// Work that is done first and paid later: what the database holds to on its own (V7), and then what the API makes of it.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {after, test} from 'node:test';
import type pg from 'pg';
import {account, type Answer, type Row, startApi, type Transaction} from './api-server.ts';
import {connectApi, connectOwner} from './connections.ts';

// Wim works, and Bea is the super user.
const wim = 'wim-work@example.test', bea = 'bea-work@example.test', tim = 'tim-work@example.test';
const {logged, call, post, runAs, addPerson, asOwner, count} = await startApi(wim);
const wimId = await addPerson(wim, 'Wim'), beaId = await addPerson(bea, 'Bea', {isSuper: true}), timId = await addPerson(tim, 'Tim');
const api: pg.Client = await connectApi();
after(() => api.end());

type Work = Row & {version: number; transaction: Transaction | null};
type Income = {month: string; unpaid: Work[]; paid: Transaction[]};
const said = ({status, body}: Answer) => [status, body.code, body.field].filter(part => part !== undefined);
const refusal = (field: string) => [400, 'invalid_request', field];
const ok = async (answer: Promise<Answer>) => {const {status, body} = await answer; assert.equal(status, 200, JSON.stringify(body)); return body.record as unknown as Work};
const act = (operation: string, data: object, expectedVersion?: number, query = `for=${wimId}`, email = bea) => call(`/api/commands?${query}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({requestId: randomUUID(), operation, data, expectedVersion})}, email);
const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const day = later(-1), month = day.slice(0, 7), PAID_ON = '2025-06-15', PAID_MONTH = '2025-06';
const addAccount = async (name: string, more: object = {}, email = wim) => {const data = account(name, more); await ok(runAs(email, 'account.create', data)); return data.accountId};
const addCategory = async (nameEn: string, more: object = {}) => {const data = {categoryId: randomUUID() as string, kind: 'income', nameEn, ...more}; await ok(runAs(wim, 'category.create', data)); return data.categoryId};
const one = await addCategory('Work one', {work: true, icon: 'door'}), two = await addCategory('Work two', {work: true}), plain = await addCategory('Plain income'), spending = await addCategory('Plain spending', {kind: 'expense'});
const purse = await addAccount('Purse'), bank = await addAccount('Bank'), dollars = await addAccount('Dollars', {currency: 'USD'}), bills = await addAccount('Bills', {}, tim);
const work = (more: object = {}) => ({workId: randomUUID() as string, categoryId: one, workedOn: day, accountId: purse, originalCurrency: 'THB', originalAmount: 150_000, note: null, paid: false, ...more});
const paid = (more: object = {}) => work({paid: true, accountAmount: 150_000, bahtAmount: 150_000, ...more});
const add = (data: object, email = wim) => ok(runAs(email, 'work.create', data));
const run = (operation: string, data: object, version?: number) => runAs(wim, operation, data, version);
const paying = (workId: string, more: object = {}) => ({workId, paidOn: PAID_ON, accountId: purse, accountAmount: 150_000, bahtAmount: 150_000, ...more});
const edited = ({paid: _, ...data}: ReturnType<typeof work>, more: object = {}) => ({...data, ...more});
const income = async (when = month, email = wim, query = '') => (await call(`/api/income?month=${when}${query}`, {}, email)).body as object as Income;
const balance = async (accountId: string) => (await call('/api/accounts')).body.accounts.find(item => item.accountId === accountId)?.balance;
const listed = async (query = '') => (await call(`/api/transactions?limit=100${query}`)).body.transactions;
/** Where a piece of work is to be found: unpaid, paid in the month it was paid in, among the transactions, and among the deleted ones. */
const places = async (workId: string, when = PAID_MONTH) => {
  const {unpaid} = await income(), {paid: got} = await income(when);
  return [unpaid.some(item => item.workId === workId) && 'unpaid', got.some(item => item.workId === workId) && 'paid', (await listed()).some(item => item.transactionId === workId) && 'listed', (await listed('&show=deleted')).some(item => item.transactionId === workId) && 'deleted'].filter(Boolean).join(' ');
};
const stored = async (workId: string) => (await asOwner(`SELECT w.version, w.transaction_id IS NOT NULL AS linked, w.voided_at IS NOT NULL AS deleted, w.category_id AS category, w.original_amount::float8 AS amount, w.note, t.voided_at IS NOT NULL AS void, t.version AS paid_version
  FROM app.work_entries w LEFT JOIN app.transactions t ON t.transaction_id = w.work_id WHERE work_id = $1`, [workId]))[0];

/* ---------- The database ---------- */

/** One transaction as the API's login, for this person. */
async function as<T>(user: string, run: (client: pg.Client) => Promise<T>, {view = '', act: person = ''} = {}): Promise<T> {
  await api.query('BEGIN');
  try {
    await api.query("SELECT set_config('app.user_id', $1, true), set_config('app.view_user_id', $2, true), set_config('app.act_user_id', $3, true)", [user, view, person]);
    const result = await run(api);
    await api.query('COMMIT');
    return result;
  } catch (error) {
    await api.query('ROLLBACK');
    throw error;
  }
}
const refused = (attempt: Promise<unknown>, code: string, constraint?: string) => assert.rejects(attempt, (error: {code?: string; constraint?: string}) => {assert.deepEqual([error.code, constraint && error.constraint], [code, constraint]); return true});
const DENIED = '42501', GUARD = '23000', FOREIGN = '23503', CHECK = '23514';
const insert = (more: Partial<Record<'id' | 'owner' | 'category' | 'account' | 'link' | 'day' | 'note' | 'currency', string | null>> & {amount?: number} = {}) => (client: pg.Client) => {
  const id = more.id ?? randomUUID(), owner = more.owner ?? wimId;
  return client.query('INSERT INTO app.work_entries (work_id, owner_user_id, worked_on, category_id, account_id, original_currency, original_amount, note, transaction_id, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $2, $2)',
    [id, owner, more.day ?? day, more.category ?? one, more.account ?? purse, more.currency ?? 'THB', more.amount ?? 100, more.note ?? null, more.link ?? null]);
};
const setWork = (workId: string, set: string) => (client: pg.Client) => client.query(`UPDATE app.work_entries SET version = version + 1, ${set} WHERE work_id = $1`, [workId]);
const setPaid = (workId: string, set: string) => (client: pg.Client) => client.query(`UPDATE app.transactions SET version = version + 1, ${set} WHERE transaction_id = $1`, [workId]);

test('work has a work category and an account of its owner, and a category for work is an income one for good', async () => {
  await assert.doesNotReject(as(wimId, insert()));
  for (const category of [plain, spending, randomUUID()]) await refused(as(wimId, insert({category})), FOREIGN, 'work_entries_category_fkey');
  for (const wrong of [bills, randomUUID()]) await refused(as(wimId, insert({account: wrong})), FOREIGN, 'work_entries_account_fkey');
  await refused(as(wimId, insert({currency: 'XXX'})), FOREIGN, 'work_entries_currency_fkey');
  await refused(as(wimId, insert({day: '1999-12-31'})), CHECK, 'work_entries_worked_on_check');
  for (const amount of [0, -1, 1_000_000_000_000]) await refused(as(wimId, insert({amount})), CHECK, 'work_entries_amount_check');
  for (const note of ['', ' x', 'x'.repeat(201)]) await refused(as(wimId, insert({note})), CHECK, 'work_entries_note_check');
  await refused(as(wimId, client => client.query("INSERT INTO app.categories (category_id, kind, name_en, work, created_by, updated_by) VALUES (gen_random_uuid(), 'expense', 'Not for work', true, $1, $1)", [wimId])), CHECK, 'categories_work_check');
  for (const [category, mark] of [[one, false], [plain, true]] as const) await refused(as(wimId, client => client.query('UPDATE app.categories SET version = version + 1, work = $2 WHERE category_id = $1', [category, mark])), GUARD);
});
test('only its owner has it: nobody else sees it or changes it, a view reads it, and a super user can work for them', async () => {
  const {workId} = await add(work()), sees = (client: pg.Client) => client.query('SELECT 1 FROM app.work_entries WHERE work_id = $1', [workId]).then(({rowCount}) => rowCount), note = setWork(String(workId), "note = 'x'"), changes = (client: pg.Client) => note(client).then(({rowCount}) => rowCount);
  assert.deepEqual([await as(wimId, sees), await as(timId, sees), await as(beaId, sees), await as('', sees), await as(beaId, sees, {view: wimId}), await as(beaId, sees, {act: wimId}), await as(timId, sees, {act: wimId})], [1, 0, 0, 0, 1, 1, 0]);
  assert.deepEqual([await as(timId, changes), await as(beaId, changes), await as(beaId, changes, {view: wimId}), await as(beaId, changes, {act: wimId}), await as(wimId, changes)], [0, 0, 0, 1, 1]);
  for (const [user, more] of [[timId, {}], [beaId, {}], [beaId, {view: wimId}]] as const) await refused(as(user, insert(), more), DENIED);
  await assert.doesNotReject(as(beaId, insert(), {act: wimId}));
  await refused(as(beaId, insert({owner: beaId}), {act: wimId}), DENIED);
});
test('its id, its owner and where it came from never change, and the API role neither deletes nor dates it', async () => {
  const {workId} = await add(work()), id = String(workId);
  for (const change of ['DELETE FROM app.work_entries', 'TRUNCATE app.work_entries', ...['work_id', 'owner_user_id', 'created_at', 'updated_at', 'created_by'].map(column => `UPDATE app.work_entries SET ${column} = ${column}`), 'INSERT INTO app.work_entries (version) VALUES (2)', 'INSERT INTO app.work_entries (voided_at) VALUES (now())', 'SELECT app.follow_transaction()', 'SELECT app.check_work()']) await refused(as(wimId, client => client.query(change)), DENIED);
  for (const set of ['work_id = gen_random_uuid()', `owner_user_id = '${timId}'`, "created_at = '2000-01-01'", `created_by = '${timId}'`]) await refused(asOwner(`UPDATE app.work_entries SET version = version + 1, ${set} WHERE work_id = $1`, [id]), GUARD);
  for (const step of [0, 2]) await refused(as(wimId, client => client.query('UPDATE app.work_entries SET version = version + $2 WHERE work_id = $1', [id, step])), GUARD);
  assert.deepEqual(await asOwner("SELECT action, user_id FROM app.audit_log WHERE table_name = 'work_entries' AND record_id = $1", [id]), [{action: 'insert', user_id: wimId}]);
});
test('its payment is the transaction with its own id, for good, and the two never say different things', async () => {
  const [open, done] = [work(), paid({note: 'Late'})], other = String((await add(paid())).workId);
  await add(open);
  await add(done);
  await refused(as(wimId, setWork(open.workId, `transaction_id = '${other}'`)), CHECK, 'work_entries_transaction_check');
  await refused(as(wimId, setWork(open.workId, 'transaction_id = work_id')), FOREIGN, 'work_entries_transaction_fkey');
  await refused(as(wimId, setWork(done.workId, 'transaction_id = NULL')), CHECK, 'work_entries_transaction_kept');
  await refused(as(wimId, setWork(done.workId, 'voided_at = now()')), CHECK, 'work_entries_deleted_paid');
  for (const set of ['original_amount = 1', "original_currency = 'USD'", `category_id = '${two}'`, 'note = NULL', "note = 'Early'"]) await refused(as(wimId, setWork(done.workId, set)), CHECK, 'work_entries_agree');
  // Something that is no income cannot pay for it.
  const spent = randomUUID();
  await ok(run('transaction.create', {transactionId: spent, kind: 'expense', occurredOn: day, accountId: purse, note: null, categoryId: spending, originalCurrency: 'THB', originalAmount: 100, accountAmount: 100, bahtAmount: 100, isEstimate: false}));
  await refused(as(wimId, insert({id: spent, link: spent})), CHECK, 'work_entries_income');
  // Not paid, it can say what it likes, and so it can again when the payment is gone.
  await as(wimId, setWork(open.workId, 'original_amount = 5'));
  await as(wimId, async client => {await setPaid(done.workId, 'voided_at = now()')(client); await setWork(done.workId, 'original_amount = 5')(client)});
  assert.equal((await stored(done.workId)).amount, 5);
});
test('whatever another version of the app does to the payment, the work follows, and moves its own version', async () => {
  const data = paid(), id = data.workId, {transaction} = await add(data);
  assert.deepEqual(await stored(id), {version: 1, linked: true, deleted: false, category: one, amount: 150_000, note: null, void: false, paid_version: 1});
  assert.equal(transaction?.transactionId, id);
  const transactionId = id, change = {transactionId, occurredOn: day, accountId: bank, note: 'Said there', categoryId: two, originalCurrency: 'THB', originalAmount: 160_000, accountAmount: 160_000, bahtAmount: 160_000, isEstimate: false};
  const answer = await ok(run('transaction.update', change, 1));
  assert.deepEqual([answer.workId, answer.workedOn, answer.workVersion, answer.version], [id, day, 2, 2]);
  assert.deepEqual(await stored(id), {version: 2, linked: true, deleted: false, category: two, amount: 160_000, note: 'Said there', void: false, paid_version: 2});
  // A category that is not for work is not one for this income.
  assert.deepEqual(said(await run('transaction.update', {...change, categoryId: plain}, 2)), [404, 'not_found', 'categoryId']);
  assert.equal((await ok(run('transaction.confirm', {transactionId, confirmed: true}, 2))).workVersion, 3);
  // Deleting the income there means that the work is not paid.
  assert.equal((await ok(run('transaction.void', {transactionId}, 3))).workVersion, 4);
  assert.deepEqual([await stored(id), await places(id, month)], [{version: 4, linked: true, deleted: false, category: two, amount: 160_000, note: 'Said there', void: true, paid_version: 4}, 'unpaid']);
  assert.equal((await ok(run('transaction.restore', {transactionId}, 4))).workVersion, 5);
  assert.equal(await places(id, month), 'paid listed');
  // An income that comes back brings back the work that was deleted with it.
  await ok(run('work.void', {workId: id}, 5));
  const [gone] = (await listed('&show=deleted')).filter(item => item.transactionId === id);
  await ok(run('transaction.restore', {transactionId}, Number(gone.version)));
  assert.deepEqual([(await stored(id)).deleted, await places(id, month)], [false, 'paid listed']);
});

/* ---------- The API ---------- */

test('work that is not paid is outside every figure, and in a list of its own from any month', async () => {
  const figures = async () => JSON.stringify([(await call('/api/accounts')).body, (await call(`/api/budget?month=${month}`)).body, await listed(), (await income()).paid, await asOwner('SELECT * FROM app.account_balances ORDER BY account_id')]);
  const before = await figures(), old = work({workedOn: '2024-02-03', note: ' Early ', originalCurrency: 'USD', originalAmount: 5_000}), next = work({workedOn: '2024-02-04'});
  await add(next);
  const {createdAt, updatedAt, ...record} = await add(old);
  assert.ok(createdAt && updatedAt);
  const expected = {workId: old.workId, ownerUserId: wimId, categoryId: one, workedOn: '2024-02-03', paidOn: null, accountId: purse, originalCurrency: 'USD', originalAmount: 5_000, note: 'Early', voidedAt: null, version: 1, enteredBy: null, changedBy: null, transaction: null};
  assert.deepEqual(record, expected);
  const {unpaid} = await income(), rows = unpaid.filter(item => String(item.workedOn) < '2025');
  assert.deepEqual(rows.map(item => item.workId), [next.workId, old.workId]);
  assert.deepEqual(rows[1], {...expected, createdAt, updatedAt});
  assert.equal(await figures(), before);
  assert.deepEqual(unpaid.map(item => item.workedOn), unpaid.map(item => String(item.workedOn)).sort().reverse());
});
test('paid, it is an income with its own id on the day it was paid; not paid, that is gone; paid again, the same one is back', async () => {
  const data = work({note: 'First'}), id = data.workId, before = [Number(await balance(purse)), Number(await balance(bank))], held = async () => [Number(await balance(purse)) - before[0], Number(await balance(bank)) - before[1]];
  await add(data);
  const done = await ok(run('work.pay', paying(id), 1)), {transaction} = done;
  assert.deepEqual([done.paidOn, done.version, done.accountId, done.workedOn], [PAID_ON, 2, purse, day]);
  assert.deepEqual([transaction?.transactionId, transaction?.kind, transaction?.occurredOn, transaction?.categoryId, transaction?.note, transaction?.workId, transaction?.workVersion, transaction?.version], [id, 'income', PAID_ON, one, 'First', id, 2, 1]);
  assert.deepEqual([await places(id), await held()], ['paid listed', [150_000, 0]]);
  const [shown] = (await income(PAID_MONTH)).paid.filter(item => item.workId === id);
  assert.deepEqual([shown.workedOn, shown.workVersion, shown.entries], [day, 2, [{lineNo: 1, accountId: purse, amount: 150_000}]]);
  const undone = await ok(run('work.unpay', {workId: id}, 2));
  assert.deepEqual([undone.paidOn, undone.transaction, undone.accountId], [null, null, purse]);
  assert.deepEqual([await places(id), await held()], ['unpaid', [0, 0]]);
  // Into another account this time, and the work says so when it is taken back once more.
  const again = await ok(run('work.pay', paying(id, {accountId: bank, paidOn: '2025-06-20'}), Number(undone.version)));
  assert.deepEqual([again.paidOn, again.accountId, again.transaction?.transactionId, await held()], ['2025-06-20', bank, id, [0, 150_000]]);
  assert.equal((await ok(run('work.unpay', {workId: id}, Number(again.version)))).accountId, bank);
  assert.equal(await count('transactions WHERE transaction_id = $1', [id]), 1);
  assert.equal(await count('entries WHERE transaction_id = $1', [id]), 1);
});
test('work that is paid already is one step: both are there, or neither', async () => {
  const data = paid(), before = Number(await balance(purse)), record = await add(data);
  assert.deepEqual([record.paidOn, record.version, record.transaction?.occurredOn, Number(await balance(purse)) - before], [day, 1, day, 150_000]);
  const rows = () => count('transactions WHERE owner_user_id = $1', [wimId]), all = await rows();
  const wrong: [object, unknown[]][] = [[{categoryId: plain}, [404, 'not_found', 'categoryId']], [{accountId: bills}, [404, 'not_found', 'accountId']], [{bahtAmount: 1}, refusal('bahtAmount')], [{accountAmount: 1}, refusal('accountAmount')], [{accountAmount: undefined}, refusal('accountAmount')], [{bahtAmount: undefined}, refusal('bahtAmount')], [{paid: false}, refusal('accountAmount')]];
  for (const [more, expected] of wrong) {
    const attempt = paid(more);
    assert.deepEqual(said(await run('work.create', attempt)), expected, JSON.stringify(more));
    assert.equal(await count('work_entries WHERE work_id = $1', [attempt.workId]), 0);
  }
  assert.equal(await rows(), all);
});
test('another currency: the account gets its own amount, and the value in baht is kept', async () => {
  const data = work({originalCurrency: 'USD', originalAmount: 10_000}), id = data.workId;
  await add(data);
  const {transaction} = await ok(run('work.pay', paying(id, {accountAmount: 355_000, bahtAmount: 355_000}), 1));
  assert.deepEqual([transaction?.originalCurrency, transaction?.originalAmount, transaction?.bahtAmount, transaction?.entries[0].amount, transaction?.isEstimate], ['USD', 10_000, 355_000, 355_000, false]);
  const changed = await ok(run('work.update', edited(data, {accountId: dollars, paidOn: PAID_ON, accountAmount: 10_000, bahtAmount: 356_000, categoryId: two, note: 'Now there', workedOn: '2025-06-01'}), 2));
  assert.deepEqual([changed.accountId, changed.categoryId, changed.note, changed.workedOn, changed.transaction?.categoryId, changed.transaction?.note, changed.transaction?.bahtAmount, changed.transaction?.workedOn, changed.transaction?.entries], [dollars, two, 'Now there', '2025-06-01', two, 'Now there', 356_000, '2025-06-01', [{lineNo: 1, accountId: dollars, amount: 10_000}]]);
  assert.equal(changed.transaction?.workVersion, changed.version);
});
test('not paid, it is changed without a word about a payment; paid, only with all of it', async () => {
  const data = work(), id = data.workId;
  await add(data);
  const changed = await ok(run('work.update', edited(data, {originalAmount: 99, workedOn: '2025-05-05', accountId: bank}), 1));
  assert.deepEqual([changed.originalAmount, changed.workedOn, changed.accountId, changed.version, changed.transaction], [99, '2025-05-05', bank, 2, null]);
  for (const field of ['paidOn', 'accountAmount', 'bahtAmount']) assert.deepEqual(said(await run('work.update', edited(data, {[field]: field === 'paidOn' ? day : 150_000}), 2)), refusal(field), field);
  await ok(run('work.pay', paying(id, {accountAmount: 99, bahtAmount: 99}), 2));
  const whole = {paidOn: day, accountAmount: 150_000, bahtAmount: 150_000};
  for (const field of Object.keys(whole)) assert.deepEqual(said(await run('work.update', edited(data, {...whole, [field]: undefined}), 3)), refusal(field), field);
  assert.equal((await ok(run('work.update', edited(data, whole), 3))).transaction?.originalAmount, 150_000);
});
test('deleted, it takes its payment along; back again, only one that was still there comes back', async () => {
  const [never, before, done] = [work(), work(), paid()];
  for (const data of [never, before, done]) await add(data);
  await ok(run('work.pay', paying(before.workId), 1));
  await ok(run('work.unpay', {workId: before.workId}, 2));
  const version = async (id: string) => Number((await stored(id)).version), places_ = async () => Promise.all([never, before, done].map(({workId}) => places(workId, month)));
  assert.deepEqual(await places_(), ['unpaid', 'unpaid', 'paid listed']);
  const money = await balance(purse);
  for (const {workId} of [never, before, done]) assert.ok((await ok(run('work.void', {workId}, await version(workId)))).voidedAt);
  // Among the deleted transactions is only what was one when it was deleted.
  assert.deepEqual(await places_(), ['', '', 'deleted']);
  assert.equal(Number(money) - Number(await balance(purse)), 150_000);
  for (const {workId} of [never, before, done]) for (const [operation, data] of [['work.void', {workId}], ['work.unpay', {workId}], ['work.pay', paying(workId)], ['work.update', edited({...never, workId})]] as const) assert.deepEqual(said(await run(operation, data, await version(workId))), [409, 'voided'], operation);
  for (const {workId} of [never, before, done]) assert.equal((await ok(run('work.restore', {workId}, await version(workId)))).voidedAt, null);
  assert.deepEqual(await places_(), ['unpaid', 'unpaid', 'paid listed']);
  assert.equal(await balance(purse), money);
});
test('a wrong state, version, day or owner is refused by name', async () => {
  const data = work(), id = data.workId;
  await add(data);
  const current = async (answer: Promise<Answer>) => {const result = await answer, now = result.body.current as unknown as Work; return [...said(result), now?.workId, now?.version, now?.paidOn]};
  assert.deepEqual(await current(run('work.unpay', {workId: id}, 1)), [409, 'not_paid', id, 1, null]);
  await ok(run('work.pay', paying(id), 1));
  assert.deepEqual(await current(run('work.pay', paying(id), 2)), [409, 'already_paid', id, 2, PAID_ON]);
  assert.deepEqual(await current(run('work.pay', paying(id), 1)), [409, 'version_conflict', id, 2, PAID_ON]);
  assert.deepEqual(await current(run('work.void', {workId: id}, 1)), [409, 'version_conflict', id, 2, PAID_ON]);
  for (const workedOn of ['1999-12-31', later(2), '2026-02-30', 'x', null]) assert.deepEqual(said(await run('work.create', work({workedOn}))), refusal('workedOn'), String(workedOn));
  await add(work({workedOn: later(1)}));
  const open = work();
  await add(open);
  for (const paidOn of ['1999-12-31', later(2), null, undefined]) assert.deepEqual(said(await run('work.pay', paying(open.workId, {paidOn}), 1)), refusal('paidOn'), String(paidOn));
  assert.deepEqual(said(await run('work.pay', paying(open.workId, {accountId: bills}), 1)), [404, 'not_found', 'accountId']);
  assert.deepEqual(said(await run('work.pay', paying(open.workId, {accountAmount: 5}), 1)), refusal('accountAmount'));
  assert.deepEqual(said(await run('work.create', work({accountId: bills}))), [404, 'not_found', 'accountId']);
  for (const categoryId of [plain, spending, randomUUID()]) assert.deepEqual(said(await run('work.create', work({categoryId}))), [404, 'not_found', 'categoryId']);
  assert.deepEqual(said(await run('work.create', {...open})), refusal('workId'));
  assert.deepEqual(said(await run('work.create', work({merchant: 'x'}))), refusal('data'));
  assert.deepEqual(said(await run('category.create', {categoryId: randomUUID(), kind: 'expense', nameEn: 'Never', work: true})), refusal('work'));
  // Somebody else's is answered like one that does not exist, and nothing about it is told.
  for (const email of [tim, bea]) for (const [operation, more] of [['work.pay', paying(open.workId, {accountId: bills})], ['work.unpay', {workId: open.workId}], ['work.void', {workId: open.workId}], ['work.restore', {workId: open.workId}], ['work.update', edited(open, {accountId: bills})]] as const) {
    const answer = await runAs(email, operation, more, 1);
    assert.deepEqual([...said(answer), answer.body.current], [404, 'not_found', undefined], `${email} ${operation}`);
  }
  assert.equal((await stored(open.workId)).version, 1);
});
test('the same request pays once, however often it comes, and two at once pay once as well', async () => {
  const [first, second] = [work(), work()], before = Number(await balance(purse));
  await add(first);
  await add(second);
  const command = {requestId: randomUUID(), operation: 'work.pay', data: paying(first.workId), expectedVersion: 1}, same = await Promise.all(Array.from({length: 5}, () => post(command)));
  assert.deepEqual(same.map(({status}) => status), Array(5).fill(200));
  assert.equal(same.filter(({body}) => !body.replayed).length, 1);
  assert.deepEqual((await post(command)).body.record, same[0].body.record);
  const others = await Promise.all(Array.from({length: 5}, () => run('work.pay', paying(second.workId), 1)));
  assert.deepEqual(others.map(answer => String(said(answer))).sort(), ['200', ...Array(4).fill('409,version_conflict')]);
  assert.equal(Number(await balance(purse)) - before, 300_000);
  assert.equal(await count('transactions WHERE transaction_id = ANY($1)', [[first.workId, second.workId]]), 2);
});
test('with full control it is done for the other person, and in a view it is only read', async () => {
  const data = work();
  await ok(act('work.create', data));
  const done = await ok(act('work.pay', paying(data.workId), 1));
  assert.deepEqual([done.ownerUserId, done.enteredBy, done.changedBy, done.transaction?.enteredBy], [wimId, beaId, beaId, beaId]);
  assert.equal(await places(data.workId), 'paid listed');
  const own = await income(), {viewing, ...seen} = await income(month, bea, `&as=${wimId}`) as Income & {viewing: object};
  assert.deepEqual([viewing, seen], [{userId: wimId, displayName: 'Wim'}, own]);
  assert.ok(own.unpaid.length > 2 && own.paid.length > 0);
  assert.deepEqual(await income(month, bea), {month, unpaid: [], paid: []});
  assert.deepEqual(said(await call(`/api/income?month=${month}&as=${wimId}`, {}, tim)), [404, 'not_found']);
  assert.deepEqual(said(await act('work.void', {workId: data.workId}, 2, `for=${wimId}`, tim)), [404, 'not_found']);
});
test('the paid part has every income of the month, for work or not, the newest first', async () => {
  const early = paid({workedOn: '2023-04-02'}), late = paid({workedOn: '2023-04-20'}), next = paid({workedOn: '2023-05-01'}), gift = {transactionId: randomUUID(), kind: 'income', occurredOn: '2023-04-10', accountId: purse, note: null, categoryId: plain, originalCurrency: 'THB', originalAmount: 100, accountAmount: 100, bahtAmount: 100, isEstimate: false};
  for (const data of [early, late, next]) await add(data);
  await ok(run('transaction.create', gift));
  await ok(run('transaction.create', {...gift, transactionId: randomUUID(), kind: 'expense', categoryId: spending}));
  const rows = (await income('2023-04')).paid;
  assert.deepEqual(rows.map(item => [item.transactionId, item.workId, item.workedOn, item.workVersion]), [[late.workId, late.workId, '2023-04-20', 1], [gift.transactionId, null, null, null], [early.workId, early.workId, '2023-04-02', 1]]);
  for (const [query, field] of [['', 'month'], ['?month=2023-13', 'month'], [`?month=${month}&x=1`, 'query'], [`?month=${month}&as=x`, 'none']]) assert.deepEqual(said(await call(`/api/income${query}`)), field === 'none' ? [404, 'not_found'] : refusal(field), query);
});
test('Income is by the day of the work and then by when that was entered, the newest first, not by when it was paid', async () => {
  const [early, late, same, first] = ['2022-04-02', '2022-04-20', '2022-04-20', '2022-03-01'].map(workedOn => work({workedOn})), other = {transactionId: randomUUID(), kind: 'income', occurredOn: '2022-04-20', accountId: purse, note: null, categoryId: plain, originalCurrency: 'THB', originalAmount: 100, accountAmount: 100, bahtAmount: 100, isEstimate: false};
  for (const data of [late, early, same]) await add(data);
  await ok(run('transaction.create', other));
  await add(first);
  const names = (rows: Row[], key: 'workId' | 'transactionId') => rows.map(item => [early, late, same, first, other].findIndex(data => ('workId' in data ? data.workId : data.transactionId) === item[key])).filter(index => index >= 0);
  assert.deepEqual(names((await income()).unpaid, 'workId'), [2, 1, 0, 3]);
  // Paid in another order, and on other days of that month.
  for (const [data, paidOn] of [[same, '2022-04-21'], [first, '2022-04-30'], [late, '2022-04-25'], [early, '2022-04-28']] as const) await ok(run('work.pay', paying(data.workId, {paidOn}), 1));
  const {paid: rows} = await income('2022-04');
  assert.deepEqual(names(rows, 'transactionId'), [4, 2, 1, 0, 3]);
  const stamps = await asOwner('SELECT created_at AS at FROM app.work_entries WHERE work_id = $1', [late.workId]);
  assert.equal(rows[2].workCreatedAt, (stamps[0].at as Date).toISOString());
});

/* ---------- Several at once ---------- */

type Many = {works: Work[]};
const many = async (answer: Promise<Answer>) => await ok(answer) as unknown as Many;
const each = (workId: string, version = 1, more: object = {}) => ({workId, version, accountAmount: 150_000, bahtAmount: 150_000, ...more});
const together = (works: object[], more: object = {}) => ({paidOn: PAID_ON, accountId: purse, works, ...more});
const addSome = async (...more: object[]) => {const data = more.map(work); for (const one of data) await add(one); return data.map(({workId}) => workId)};
/** All that is stored about these, to see that nothing has changed. */
const everything = async (ids: string[]) => JSON.stringify([await asOwner('SELECT * FROM app.work_entries WHERE work_id = ANY($1) ORDER BY work_id', [ids]), await asOwner('SELECT * FROM app.transactions WHERE transaction_id = ANY($1) ORDER BY transaction_id', [ids]), await asOwner('SELECT * FROM app.entries WHERE transaction_id = ANY($1) ORDER BY transaction_id', [ids]), await count('audit_log WHERE record_id = ANY($1)', [ids])]);

test('several are paid at once, each with its own payment, and taken back at once, as if it had been done one by one', async () => {
  const rows = [{note: 'First', workedOn: '2025-06-01'}, {categoryId: two, accountId: bank}, {originalCurrency: 'USD', originalAmount: 10_000}], day_ = '2023-06-15', month_ = '2023-06', amounts = [{}, {}, {accountAmount: 355_000, bahtAmount: 355_000}];
  const [apart, at] = [await addSome(...rows), await addSome(...rows)], start = Number(await balance(purse));
  const alike = ({workId: _, createdAt: _1, updatedAt: _2, transaction, ...work}: Work) => {const {transactionId: _3, workId: _4, createdAt: _5, updatedAt: _6, workCreatedAt: _7, ...paid} = (transaction ?? {}) as Transaction; return {...work, paid}};
  const one: Work[] = [];
  for (const [index, workId] of apart.entries()) one.push(await ok(run('work.pay', paying(workId, {paidOn: day_, ...amounts[index]}), 1)));
  const middle = Number(await balance(purse)), figures = async () => (await call(`/api/month?month=${month_}`)).body as unknown as {income: {categoryId: string; amount: number; count: number}[]}, before = await figures();
  // Listed backwards, so the order of the answer is that of the question and not that of the ids.
  const order = [2, 0, 1], requestId = randomUUID(), {works, ...rest} = await many(runAs(wim, 'work.pay_all', together(order.map(index => each(at[index], 1, amounts[index])), {paidOn: day_}), undefined, requestId));
  assert.deepEqual([rest, works.map(({workId}) => workId)], [{}, order.map(index => at[index])]);
  assert.deepEqual(works.map(alike), order.map(index => alike(one[index])));
  assert.equal(Number(await balance(purse)) - middle, middle - start);
  // Each is in the audit log, under the one request.
  const audited = await asOwner('SELECT record_id AS id, table_name, action FROM app.audit_log WHERE request_id = $1 ORDER BY audit_id', [requestId]);
  for (const id of at) assert.deepEqual(audited.filter(item => item.id === id).map(({table_name, action}) => `${action} ${table_name}`), ['insert transactions', 'insert entries', 'update work_entries']);
  const sums = ({income: lines}: Awaited<ReturnType<typeof figures>>, times: number) => lines.map(({categoryId, amount, count}) => [categoryId, amount * times, count * times]).sort();
  assert.deepEqual(sums(await figures(), 1), sums(before, 2));
  for (const id of at) assert.equal(await places(id, month_), 'paid listed');
  // One of them is paid again later: the same transaction, and never a second one.
  const undone = await many(run('work.unpay_all', {works: works.map(({workId, version}) => ({workId, version}))}));
  assert.deepEqual(undone.works.map(({workId, paidOn, transaction}) => [workId, paidOn, transaction]), works.map(({workId}) => [workId, null, null]));
  assert.equal(Number(await balance(purse)), middle);
  for (const id of at) assert.equal(await places(id, month_), 'unpaid');
  const [, fresh] = await addSome({}, {}), again = await many(run('work.pay_all', together([...undone.works.slice(1).map(({workId, version}) => each(String(workId), version)), each(fresh)], {accountId: bank})));
  assert.deepEqual(again.works.map(({accountId, transaction}) => [accountId, transaction?.entries[0].accountId]), Array(3).fill([bank, bank]));
  assert.equal(await count('transactions WHERE transaction_id = ANY($1)', [[...at, fresh]]), 4);
});
test('one that cannot be paid stops all of them, and says which', async () => {
  const [good, other, done, gone, late] = await addSome({}, {}, {}, {}, {}), theirs = work({accountId: bills}), nobody = randomUUID();
  await add(theirs, tim);
  await ok(run('work.pay', paying(done), 1));
  await ok(run('work.void', {workId: gone}, 1));
  await ok(run('work.update', edited({...work(), workId: late}), 1));
  const ids = [good, other, done, gone, late, theirs.workId], saved = () => count('commands WHERE owner_user_id = $1', [wimId]), before = await everything(ids), money = await balance(purse), commands = await saved();
  const wrong: [object, unknown[], string?][] = [
    [together([each(good), each(done, 2), each(other)]), [409, 'already_paid'], done], [together([each(good), each(done, 1)]), [409, 'version_conflict'], done], [together([each(good), each(late, 1)]), [409, 'version_conflict'], late], [together([each(good), each(gone, 2)]), [409, 'voided'], gone],
    [together([each(good), each(theirs.workId)]), [404, 'not_found']], [together([each(good), each(nobody)]), [404, 'not_found']], [together([each(good), each(other)], {accountId: bills}), [404, 'not_found', 'accountId']], [together([each(good), each(other)], {accountId: randomUUID()}), [404, 'not_found', 'accountId']],
    [together([each(good), each(other, 1, {bahtAmount: 5})]), refusal('bahtAmount')], [together([each(good), each(other, 1, {accountAmount: 5})]), refusal('accountAmount')], ...['1999-12-31', later(2), null, undefined].map((paidOn): [object, unknown[]] => [together([each(good)], {paidOn}), refusal('paidOn')]),
  ];
  for (const [data, expected, which] of wrong) {
    const answer = await run('work.pay_all', data), current = answer.body.current as unknown as Work | undefined;
    assert.deepEqual(said(answer), expected, JSON.stringify(data));
    assert.equal(current?.workId, which, JSON.stringify(data));
  }
  const back: [object[], unknown[], string?][] = [[[{workId: done, version: 2}, {workId: good, version: 1}], [409, 'not_paid'], good], [[{workId: done, version: 1}], [409, 'version_conflict'], done], [[{workId: done, version: 2}, {workId: theirs.workId, version: 1}], [404, 'not_found']]];
  for (const [works, expected, which] of back) {const answer = await run('work.unpay_all', {works}); assert.deepEqual([...said(answer), (answer.body.current as unknown as Work | undefined)?.workId], [...expected, which])}
  assert.deepEqual([await everything(ids), await balance(purse), await saved()], [before, money, commands]);
});
test('what is asked for is one to a hundred, none of them twice, with nothing unknown', async () => {
  const [id] = await addSome({}), all = (count: number) => Array.from({length: count}, () => each(randomUUID()));
  for (const works of [undefined, null, {}, 'x', [], [null], ['x'], [each(id), each(id)], [each(id), each(id, 2)], all(101), [{...each(id), note: 'x'}], [{...each(id), paidOn: PAID_ON}]]) assert.deepEqual(said(await run('work.pay_all', together(works as object[]))), refusal('works'), JSON.stringify(works)?.slice(0, 80));
  for (const [field, values] of [['workId', ['x', null, undefined]], ['version', [0, 1.5, '1', null, undefined, 2_147_483_647]], ['accountAmount', [0, -1, '1', undefined]], ['bahtAmount', [-1, null, undefined]]] as const) for (const value of values) assert.deepEqual(said(await run('work.pay_all', together([each(id, 1, {[field]: value})]))), refusal(field), `${field} ${value}`);
  assert.deepEqual(said(await run('work.pay_all', together([each(id)], {note: 'x'}))), refusal('data'));
  assert.deepEqual(said(await run('work.unpay_all', {works: [each(id)]})), refusal('works'));
  assert.deepEqual(said(await run('work.pay_all', together([each(id)]), 1)), refusal('expectedVersion'));
  // A hundred is not too many, neither to read nor to look for.
  assert.deepEqual(said(await run('work.pay_all', together(all(100)))), [404, 'not_found']);
  assert.equal((await stored(id)).version, 1);
});
test('a hundred at once are paid and taken back', async () => {
  const ids = await addSome(...Array(100).fill({originalAmount: 999_999_999_999})), start = Number(await balance(bank)), {works} = await many(run('work.pay_all', together(ids.map(id => each(id, 1, {accountAmount: 999_999_999_999, bahtAmount: 999_999_999_999})), {accountId: bank})));
  assert.equal(works.length, 100);
  assert.equal(Number(await balance(bank)) - start, 99_999_999_999_900);
  await many(run('work.unpay_all', {works: works.map(({workId, version}) => ({workId, version}))}));
  assert.equal(Number(await balance(bank)), start);
});
test('the same request for several counts once, and requests that cross never wait for each other', async () => {
  const ids = await addSome({}, {}, {}, {}, {}, {}), start = Number(await balance(purse)), command = {requestId: randomUUID(), operation: 'work.pay_all', data: together(ids.map(id => each(id)))}, same = await Promise.all(Array.from({length: 4}, () => post(command)));
  assert.deepEqual(same.map(({status, body}) => [status, body.record]), Array(4).fill([200, same[0].body.record]));
  assert.equal(same.filter(({body}) => !body.replayed).length, 1);
  assert.deepEqual(said(await post({...command, data: together(ids.slice(1).map(id => each(id)))})), [409, 'request_id_reused']);
  assert.equal(Number(await balance(purse)) - start, 900_000);
  // Forwards, backwards and one alone, paid and taken back in turn, into two accounts: one of them wins each time, and none fails in another way.
  for (let version = 2, turn = 0; turn < 6; turn++) {
    const paid = turn % 2 === 1, list = ids.map(id => paid ? each(id, version) : {workId: id, version}), single = ids[turn], operation = paid ? 'work.pay_all' : 'work.unpay_all', data = (works: object[], accountId: string) => paid ? together(works, {accountId}) : {works};
    const answers = await Promise.all([run(operation, data(list, purse)), run(operation, data([...list].reverse(), bank)), paid ? run('work.pay', paying(single, {accountId: bank}), version) : run('work.unpay', {workId: single}, version)]), won = answers.filter(({status}) => status === 200);
    assert.equal(won.length, 1, JSON.stringify(answers.map(said)));
    for (const answer of answers) if (answer.status !== 200) assert.deepEqual(said(answer), [409, 'version_conflict']);
    // Where the one alone was first, the others still have to follow.
    if (won[0] === answers[2]) await many(run(operation, data(list.filter(({workId}) => workId !== single), purse)));
    const versions = new Set((await Promise.all(ids.map(stored))).map(item => Number(item.version)));
    assert.equal(versions.size, 1);
    [version] = versions;
  }
});
test('two requests that need the same work or the same accounts take them in the same order', async () => {
  const owner = await connectOwner(), hold = (accountId: string) => owner.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [accountId]);
  /** Starts them one after the other while something is held, waits until each of them waits, and lets go. */
  const whileHeld = async (accounts: string[], starts: (() => Promise<Answer>)[]) => {
    const {rows: [{pid}]} = await owner.query('SELECT pg_backend_pid() AS pid'), answers: Promise<Answer>[] = [];
    await owner.query('BEGIN');
    for (const accountId of accounts) await hold(accountId);
    for (const [index, start] of starts.entries()) {
      answers.push(start());
      for (let turn = 0; ; turn++) {
        const {rows: [{waiting}]} = await owner.query('WITH RECURSIVE behind AS (SELECT $1::int AS pid UNION SELECT a.pid FROM pg_stat_activity a JOIN behind b ON b.pid = ANY (pg_blocking_pids(a.pid))) SELECT count(*)::int - 1 AS waiting FROM behind', [pid]);
        if (waiting > index) break;
        assert.ok(turn < 200, 'it never waited');
        await new Promise(done => {setTimeout(done, 20)});
      }
    }
    await owner.query('COMMIT');
    return (await Promise.all(answers)).map(said);
  };
  try {
    // The same work, listed the other way round.
    const [a, b] = await addSome({}, {});
    assert.deepEqual(await whileHeld([purse], [() => run('work.pay_all', together([each(a), each(b)])), () => run('work.pay_all', together([each(b), each(a)]))]), [[200], [409, 'version_conflict']]);
    // One of them alone. It holds its work and waits for the account, so it is first there.
    const [c, d] = await addSome({}, {});
    assert.deepEqual(await whileHeld([purse], [() => run('work.pay_all', together([each(c), each(d)])), () => run('work.pay', paying(d), 1)]), [[200], [409, 'version_conflict']]);
    // Other work, whose payments are in the same two accounts.
    const four = await addSome({}, {}, {}, {}), paidInto = (at: number) => at % 3 ? bank : purse;
    for (const [index, id] of four.entries()) await ok(run('work.pay', paying(id, {accountId: paidInto(index)}), 1));
    const [e, f, g, h] = four.map(workId => ({workId, version: 2}));
    assert.deepEqual(await whileHeld([purse, bank], [() => run('work.unpay_all', {works: [e, f]}), () => run('work.unpay_all', {works: [g, h]})]), [[200], [200]]);
  } finally { await owner.end(); }
});
test('with full control several are paid for the other person, and nobody else can', async () => {
  const ids = await addSome({}, {}), data = together(ids.map(id => each(id)));
  for (const email of [tim, bea]) assert.deepEqual(said(await runAs(email, 'work.pay_all', {...data, accountId: bills})), [404, 'not_found'], email);
  assert.deepEqual(said(await act('work.pay_all', data, undefined, `for=${wimId}`, tim)), [404, 'not_found']);
  assert.deepEqual(said(await act('work.pay_all', data, undefined, `for=${timId}`)), [404, 'not_found']);
  const {works} = await many(act('work.pay_all', data));
  assert.deepEqual(works.map(({ownerUserId, changedBy, transaction}) => [ownerUserId, changedBy, transaction?.enteredBy]), Array(2).fill([wimId, beaId, beaId]));
  const undone = await many(act('work.unpay_all', {works: works.map(({workId, version}) => ({workId, version}))}));
  assert.deepEqual(undone.works.map(({paidOn}) => paidOn), [null, null]);
});
test('with more unpaid work than is listed, the latest is', async () => {
  const many = 'many-work@example.test', manyId = await addPerson(many, 'Many'), account = await addAccount('Many', {}, many);
  await asOwner(`INSERT INTO app.work_entries (work_id, owner_user_id, worked_on, category_id, account_id, original_currency, original_amount, created_by, updated_by) SELECT gen_random_uuid(), $1::uuid, DATE '2020-01-01' + n, $2, $3, 'THB', 100, $1::uuid, $1::uuid FROM generate_series(1, 501) n`, [manyId, one, account]);
  const {unpaid} = await income(month, many);
  assert.deepEqual([unpaid.length, unpaid[0].workedOn, unpaid[499].workedOn], [500, '2021-05-16', '2020-01-03']);
});
test('what an app without work sends and gets goes on as before', async () => {
  const categoryId = randomUUID(), added = await ok(run('category.create', {categoryId, kind: 'income', nameEn: 'As before', nameTh: null, icon: 'gift'}));
  assert.equal(added.work, false);
  // It sees a category for work as one for income, and can rename and archive it.
  assert.equal((await call('/api/categories')).body.categories.find(item => item.categoryId === two)?.work, true);
  const renamed = await ok(run('category.update', {categoryId: two, nameEn: 'Work two again', nameTh: null}, 1));
  assert.deepEqual([renamed.work, renamed.kind], [true, 'income']);
  await ok(run('transaction.create', {transactionId: randomUUID(), kind: 'income', occurredOn: day, accountId: purse, note: null, categoryId: two, originalCurrency: 'THB', originalAmount: 100, accountAmount: 100, bahtAmount: 100, isEstimate: false}));
});
test('the log has no names, notes or amounts, and nothing failed unexpectedly', () => {
  const lines = logged.join('\n');
  assert.doesNotMatch(lines, /Purse|Work one|Early|150000|Said there/);
  assert.doesNotMatch(lines, /internal_error|service_unavailable/);
});
