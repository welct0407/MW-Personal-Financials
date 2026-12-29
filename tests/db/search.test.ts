// The search in the list of transactions: what it finds, what it must never give away, and that its text is written down nowhere.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {type Answer, account, startApi} from './api-server.ts';

// Ida keeps her book, Oz sends her money and is the super user, and Pam is nobody's business.
const ida = 'ida-search@example.test', oz = 'oz-search@example.test', pam = 'pam-search@example.test';
const {logged, call, runAs, addPerson, asOwner} = await startApi(ida);
const idaId = await addPerson(ida, 'Ida'), ozId = await addPerson(oz, 'Oz', {isSuper: true});
await addPerson(pam, 'Pam');
const {categories} = (await call('/api/categories')).body, [expense, income] = ['expense', 'income'].map(kind => String(categories.find(item => item.kind === kind)?.categoryId));
const addAccount = async (name: string, currency = 'THB', email = ida) => {const data = account(name, {currency}); assert.equal((await runAs(email, 'account.create', data)).status, 200); return data.accountId};
const [bank, yen, dollars] = [await addAccount('Ida bank'), await addAccount('Ida yen', 'JPY'), await addAccount('Ida dollars', 'USD')], sender = await addAccount('Oz hidden', 'USD', oz);

let entered = 0;
/** What is entered is called by its note or merchant here, or else by `as`. */
const names = new Map<string, string>();
async function enter(name: string, more: object, email = ida): Promise<string> {
  const transactionId = randomUUID(), {status, body} = await runAs(email, 'transaction.create', {transactionId, occurredOn: `2026-02-${String(++entered).padStart(2, '0')}`, accountId: bank, note: null, ...more});
  assert.equal(status, 200, JSON.stringify(body));
  names.set(transactionId, name);
  return transactionId;
}
const spend = (name: string, amount: number, more: object = {}, email = ida) => enter(name, {kind: 'expense', categoryId: expense, originalCurrency: 'THB', originalAmount: amount, accountAmount: amount, bahtAmount: amount, isEstimate: false, ...more}, email);
const ask = (body: unknown, email = ida, query = '') => call(`/api/transactions/search${query}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)}, email);
/** What a search finds, by name, the newest first. */
async function found(search: string, more: object = {}, email = ida, query = ''): Promise<string> {
  const {status, body} = await ask({search, ...more}, email, query);
  assert.equal(status, 200, JSON.stringify(body));
  return body.transactions.map(({transactionId}) => names.get(String(transactionId)) ?? 'unknown').join(' ');
}
const number = (amount: string, more: object = {}, email = ida) => found(amount, {amount, ...more}, email);
const said = ({status, body}: Answer) => [status, body.code, body.field].filter(part => part !== undefined);

const cafe = await spend('cafe', 189_000, {merchant: 'Café Lumière', note: 'With  a\nlong friend'});
await spend('sale', 1_800, {merchant: '100% Cotton_Shop', note: 'C:\\temp'});
await spend('seven', 4_250, {merchant: '7-Eleven', note: 'ซื้อ ๒๔ ชิ้น'});
await spend('satang', 189_050);
await enter('refund', {kind: 'refund', categoryId: expense, originalCurrency: 'THB', originalAmount: 1_849, accountAmount: 1_849, bahtAmount: 1_849, isEstimate: false});
await spend('card', 45_000, {originalCurrency: 'JPY', originalAmount: 1_890});
await spend('tokyo', 45_100, {accountId: yen, originalCurrency: 'JPY', originalAmount: 2_000, accountAmount: 2_000});
await spend('york', 60_060, {accountId: dollars, originalCurrency: 'USD', originalAmount: 1_810, accountAmount: 1_810});
await enter('pay', {kind: 'income', categoryId: income, originalCurrency: 'THB', originalAmount: 777_700, accountAmount: 777_700, bahtAmount: 777_700, isEstimate: false, merchant: null, note: 'Bonus'});
await enter('moved', {kind: 'transfer', toAccountId: dollars, accountAmount: 333_300, toAmount: 9_900, isEstimate: false, note: 'Trip money'});
const deleted = await spend('deleted', 55_500, {merchant: 'Lumière again'});
assert.equal((await runAs(ida, 'transaction.void', {transactionId: deleted}, 1)).status, 200);
await spend('pams', 189_000, {accountId: await addAccount('Pam bank', 'THB', pam), merchant: 'Lumière', note: 'Bonus'}, pam);

test('a part of a merchant or a note is found, in any case, and no character in it means anything else', async () => {
  for (const [search, names] of [
    ['lumi', 'cafe'], ['LUMIÈRE', 'cafe'], ['Cafe\u0301', 'cafe'], ['  with   a long ', 'cafe'], ['a\u00a0long', 'cafe'], ['friends', ''], ['lumiere', ''],
    ['%', 'sale'], ['_', 'sale'], ['\\', 'sale'], ['0% c', 'sale'], ['n_s', 'sale'], ['c%n', ''], ['___', ''], ['\\t', 'sale'], ["'", ''], ['ซื้อ', 'seven'], ['24 ชิ้น', 'seven'], ['BONUS', 'pay'], ['trip', 'moved'],
    // Neither the account nor the kind.
    ['Ida bank', ''], ['expense', ''],
  ]) assert.equal(await found(search), names, search);
});
test('a category is found by its name in either language, with what has a merchant too', async () => {
  const categoryId = randomUUID(), other = randomUUID();
  assert.equal((await runAs(ida, 'category.create', {categoryId, kind: 'expense', nameEn: 'Quokka Pet_Care', nameTh: 'จิงโจ้แคระ'})).status, 200);
  assert.equal((await runAs(ida, 'category.create', {categoryId: other, kind: 'expense', nameTh: 'วอมแบต'})).status, 200);
  await spend('plain', 3_100, {categoryId});
  await spend('shop', 3_200, {categoryId, merchant: 'Zoo'});
  await spend('thai', 3_300, {categoryId: other});
  await enter('back', {kind: 'refund', categoryId, originalCurrency: 'THB', originalAmount: 3_400, accountAmount: 3_400, bahtAmount: 3_400, isEstimate: false});
  await spend('hers', 3_500, {categoryId, accountId: await addAccount('Pam cash', 'THB', pam)}, pam);
  for (const [search, names] of [['quokka', 'back shop plain'], ['KKA  pet_c', 'back shop plain'], ['จิงโจ้', 'back shop plain'], ['วอม', 'thai'], ['quokka%care', ''], ['quokka zoo', '']]) assert.equal(await found(search), names, search);
  assert.equal(await found('quokka', {to: '2026-02-01'}), '');
  assert.deepEqual([await found('quokka', {}, pam), await found('quokka', {}, oz), await found('quokka', {}, oz, `?as=${idaId}`)], ['hers', '', 'back shop plain']);
});
test('a number is an amount as it is shown, whole or exact, and text as well, but never a part of another number', async () => {
  for (const [amount, names] of [
    ['1890', 'card cafe'], ['1891', 'satang'], ['1890.50', 'satang'], ['1890.5', 'satang'], ['1890.00', 'card cafe'], ['1889', ''],
    ['18', 'refund sale'], ['18.49', 'refund'], ['18.00', 'sale'], ['18.10', 'york'], ['189', ''],
    // The original amount, the value in baht, and the account, each in its own currency.
    ['450', 'card'], ['451', 'tokyo'], ['2000', 'tokyo'], ['2000.50', ''], ['601', 'york'], ['600.60', 'york'], ['3333', 'moved'], ['99', 'moved'], ['7777', 'pay'],
    ['7', 'seven'], ['100', 'sale'], ['24', 'seven'], ['999999999999', ''],
  ]) assert.equal(await number(amount), names, amount);
  // As text only, when the device says that it is no number.
  assert.equal(await found('1890'), '');
});
test('it goes together with an account, a period and the deleted ones, and its pages have no gaps and no repeats', async () => {
  assert.equal(await found('lumière', {show: 'deleted'}), 'deleted');
  assert.equal(await number('555'), '');
  assert.equal(await number('1890', {accountId: bank}), 'card cafe');
  assert.equal(await number('99', {accountId: dollars}), 'moved');
  assert.equal(await number('99', {accountId: yen}), '');
  assert.equal(await number('1890', {from: '2026-02-02', to: '2026-02-28'}), 'card');
  assert.equal(await number('1890', {to: '2026-02-01'}), 'cafe');
  const pages: string[] = [];
  let before: string | undefined;
  do {
    const {body} = await ask({search: 'o', limit: '1', ...(before && {before})});
    pages.push(...body.transactions.map(({transactionId}) => names.get(String(transactionId)) ?? 'unknown'));
    before = body.nextCursor ?? undefined;
  } while (before);
  assert.equal(pages.join(' '), await found('o'));
  assert.ok(pages.length > 2);
  // The rows are those of the list, in every detail.
  const {transactions} = (await call('/api/transactions?limit=100')).body;
  assert.deepEqual((await ask({search: 'lumi'})).body, {transactions: transactions.filter(item => item.transactionId === cafe), nextCursor: null});
});
test('whoever received a transfer finds it by what they see of it, and learns nothing else about it', async () => {
  // Oz sends 432.10 dollars, and 15,000 baht arrive.
  await enter('sent', {kind: 'transfer', accountId: sender, toAccountId: bank, accountAmount: 43_210, toAmount: 1_500_000, isEstimate: false, note: 'For the roof'}, oz);
  for (const [search, forIda] of [['15000', 'sent'], ['432.10', ''], ['432.1', ''], ['432', ''], ['43210', '']]) assert.deepEqual([await number(search), await number(search, {}, oz)], [forIda, search === '43210' || search === '432' ? '' : 'sent'], search);
  for (const search of ['Oz', 'hidden', sender]) assert.equal(await found(search), '', search);
  assert.equal(await found('roof'), 'sent');
  // Neither the super user in her app, nor she by asking for an account that is not hers.
  assert.deepEqual([await found('432.10', {amount: '432.10'}, oz, `?as=${idaId}`), await number('15000', {accountId: sender})], ['', '']);
});
test('a super user finds in the other person\'s app what that person would, and it stays a read', async () => {
  // Other tests write there at the same time.
  const written = () => asOwner('SELECT count(*)::int AS n FROM app.audit_log WHERE user_id = ANY($1)', [[idaId, ozId]]), before = await written();
  const {status, body: {viewing, ...rest}} = await ask({search: 'lumi'}, oz, `?as=${idaId}`);
  assert.deepEqual([status, viewing], [200, {userId: idaId, displayName: 'Ida'}]);
  assert.deepEqual(rest, (await ask({search: 'lumi'})).body);
  assert.equal(await found('lumi', {}, oz), '');
  for (const [email, query] of [[ida, `?as=${ozId}`], [oz, '?as=x'], [oz, '?as='], [oz, `?as=${ozId}`], [oz, `?as=${idaId}&as=${idaId}`], [oz, `?as=${randomUUID()}`]]) assert.deepEqual(said(await ask({search: 'lumi'}, email, query)), [404, 'not_found'], query);
  assert.deepEqual(await written(), before);
});
test('anything else is refused, without repeating it, and the text is in no log', async () => {
  const long = 'x'.repeat(61);
  for (const [body, field] of [
    [{}, 'search'], [{search: ''}, 'search'], [{search: ' \n '}, 'search'], [{search: long}, 'search'], [{search: 5}, 'search'], [{search: 'a\u0000b'}, 'search'], [{search: '\ud800'}, 'search'], [{search: ['a']}, 'search'],
    ...['', '-5', '1,890', '1.', '.5', '1e3', '๕', '1234567890123', '1.23456'].map(amount => [{search: 'a', amount}, 'amount'] as const), [{search: 'a', limit: '0'}, 'limit'], [{search: 'a', limit: 5}, 'limit'], [{search: 'a', before: 'x'}, 'before'],
    [{search: 'a', show: 'all'}, 'show'], [{search: 'a', accountId: 'x'}, 'accountId'], [{search: 'a', from: 'x'}, 'from'], [{search: 'a', from: '2026-02-02', to: '2026-02-01'}, 'to'], [{search: 'a', categoryId: expense}, 'body'], [{search: 'a', Lumière: 'x'}, 'body'], [null, 'body'], [['a'], 'body'],
  ] as const) assert.deepEqual(said(await ask(body)), [400, 'invalid_request', field], JSON.stringify(body));
  assert.equal(await found('x'.repeat(60)), '');
  // Not in the address, not as a read of the other kind, and not as a form that any page could send.
  assert.deepEqual(said(await ask({search: 'a'}, ida, '?search=a')), [400, 'invalid_request', 'query']);
  assert.deepEqual(said(await call('/api/transactions?search=a')), [400, 'invalid_request', 'query']);
  assert.deepEqual(said(await call('/api/transactions/search?search=a')), [404, 'not_found']);
  assert.deepEqual(said(await call('/api/transactions/search', {method: 'POST', body: JSON.stringify({search: 'a'})})), [415, 'unsupported_media_type']);
  // An id can have any digits in it.
  const lines = logged.join('\n').replaceAll(/[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/g, 'id').replaceAll(/"durationMs":\d+/g, '');
  assert.ok(logged.length > 100);
  assert.doesNotMatch(lines, /lumi|bonus|roof|hidden|1890|15000|432|xxx|internal_error|example\.test/i);
});
