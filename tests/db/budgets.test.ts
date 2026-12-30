// Budgets, what is spent in a month, what the accounts come to, and icons. The other test files use other currencies for rates.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {type Answer, account, type Month, type Row, startApi, type Transaction} from './api-server.ts';

// Uma and Vic are the two people; Vic is the super user.
const uma = 'uma@example.test', vic = 'vic@example.test';
const {logged, call, post, run, runAs, addPerson, count} = await startApi(uma);
const umaId = await addPerson(uma, 'Uma'), vicId = await addPerson(vic, 'Vic', {isSuper: true});
const said = ({status, body}: Answer) => [status, body.code, body.field].filter(part => part !== undefined);
// Categories are everybody's: api.test.ts leaves those out that are named like these.
let categories = 0;
const addCategory = async (kind = 'expense', more: object = {}): Promise<string> => {
  const categoryId = randomUUID();
  assert.equal((await run('category.create', {categoryId, kind, nameEn: `Budgets ${++categories}`, ...more})).status, 200);
  return categoryId;
};
const addAccount = async (name: string, currency = 'THB', email = uma): Promise<string> => {
  const data = account(name, {currency});
  assert.equal((await runAs(email, 'account.create', data)).status, 200);
  return data.accountId;
};
const budget = (categoryId: string, month: string, amount: number | null) => ({budgetId: randomUUID() as string, categoryId, month, amount});
const setBudget = async (categoryId: string, month: string, amount: number | null, email = uma): Promise<string> => {
  const data = budget(categoryId, month, amount), {status, body} = await runAs(email, 'budget.create', data);
  assert.equal(status, 200, JSON.stringify(body));
  return data.budgetId;
};
const read = async (month: string, email = uma, more = ''): Promise<Month> => {
  const {status, body} = await call(`/api/budget?month=${month}${more}`, {}, email);
  assert.equal(status, 200, JSON.stringify(body));
  return body as unknown as Month;
};
const lineOf = async (categoryId: string, month: string, email = uma): Promise<Row | undefined> => (await read(month, email)).categories.find(item => item.categoryId === categoryId);
/** A month of one category, short: the amount, from, until, and whether there is a row to change. */
const plan = async (categoryId: string, month: string) => {const line = await lineOf(categoryId, month); return line ? [line.budget, line.from, line.until, line.budgetId !== null] : null};
const wallet = await addAccount('Budget wallet');
const spend = async (occurredOn: string, categoryId: string, amount: number, more: object = {}, email = uma): Promise<Transaction> => {
  const {status, body} = await runAs(email, 'transaction.create', {transactionId: randomUUID(), kind: 'expense', occurredOn, accountId: wallet, note: null, categoryId, originalCurrency: 'THB', originalAmount: amount, accountAmount: amount, bahtAmount: amount, isEstimate: false, ...more});
  assert.equal(status, 200, JSON.stringify(body));
  return body.record;
};

test('a budget holds from its month until the next one', async () => {
  const food = await addCategory(), november = await setBudget(food, '2026-11', 600_000);
  await setBudget(food, '2027-02', 700_000);
  // Before it there is none, but the first one is there to be seen.
  assert.deepEqual([await plan(food, '2026-10'), await plan(food, '2026-11'), await plan(food, '2026-12'), await plan(food, '2027-01'), await plan(food, '2027-02'), await plan(food, '2027-06')],
    [[null, null, '2026-11', false], [600_000, '2026-11', '2027-02', true], [600_000, '2026-11', '2027-02', false], [600_000, '2026-11', '2027-02', false], [700_000, '2027-02', null, true], [700_000, '2027-02', null, false]]);
  assert.deepEqual((({budgetId, version, spent, count}) => [budgetId, version, spent, count])(await lineOf(food, '2026-11') as Row), [november, 1, 0, 0]);
  await setBudget(food, '2027-01', 650_000);
  assert.deepEqual([await plan(food, '2026-12'), await plan(food, '2027-01'), await plan(food, '2027-02')], [[600_000, '2026-11', '2027-01', false], [650_000, '2027-01', '2027-02', true], [700_000, '2027-02', null, true]]);
  // None from March on. That month can still be changed; later ones have nothing to say.
  await setBudget(food, '2027-03', null);
  assert.deepEqual([await plan(food, '2027-02'), await plan(food, '2027-03'), await plan(food, '2027-04')], [[700_000, '2027-02', '2027-03', true], [null, null, null, true], null]);
  // An earlier month set afterwards stops at the ones that are there.
  await setBudget(food, '2026-12', 550_000);
  assert.deepEqual([await plan(food, '2026-11'), await plan(food, '2026-12'), await plan(food, '2027-01')], [[600_000, '2026-11', '2026-12', true], [550_000, '2026-12', '2027-01', true], [650_000, '2027-01', '2027-02', true]]);
});
test('a budget is saved once, changed and ended, by its owner only', async () => {
  const categoryId = await addCategory(), data = budget(categoryId, '2026-05', 120_000), requestId = randomUUID();
  const answers = await Promise.all(Array.from({length: 4}, () => post({requestId, operation: 'budget.create', data})));
  assert.deepEqual([answers.map(answer => answer.status), answers.filter(answer => !answer.body.replayed).length], [Array(4).fill(200), 1]);
  const {createdAt, updatedAt, ...record} = answers[0].body.record;
  assert.ok(createdAt && updatedAt);
  assert.deepEqual(record, {...data, version: 1, changedBy: null});
  const again = randomUUID(), changed = await run('budget.update', {budgetId: data.budgetId, amount: 130_000}, 1, again);
  assert.deepEqual([changed.body.record.amount, changed.body.record.version, changed.body.record.month], [130_000, 2, '2026-05']);
  assert.equal((await run('budget.update', {budgetId: data.budgetId, amount: 130_000}, 1, again)).body.replayed, true);
  const stale = await run('budget.update', {budgetId: data.budgetId, amount: 100}, 1);
  assert.deepEqual([...said(stale), stale.body.current], [409, 'version_conflict', changed.body.record]);
  assert.deepEqual(said(await run('budget.create', budget(categoryId, '2026-05', 100))), [409, 'budget_exists', 'month']);
  // The other person has their own for the same month, and is told nothing about this one, super user or not.
  assert.deepEqual([said(await runAs(vic, 'budget.update', {budgetId: data.budgetId, amount: 100}, 2)), said(await run('budget.update', {budgetId: randomUUID(), amount: 100}, 2))], Array(2).fill([404, 'not_found']));
  await setBudget(categoryId, '2026-05', 990_000, vic);
  assert.deepEqual([(await lineOf(categoryId, '2026-05'))?.budget, (await lineOf(categoryId, '2026-05', vic))?.budget], [130_000, 990_000]);
  assert.equal((await run('budget.update', {budgetId: data.budgetId, amount: null}, 2)).body.record.amount, null);
  assert.deepEqual(await plan(categoryId, '2026-05'), [null, null, null, true]);
  assert.equal((await run('budget.update', {budgetId: data.budgetId, amount: 130_000}, 3)).status, 200);
  assert.equal(await count("audit_log WHERE table_name = 'budgets' AND record_id = $1 AND user_id = $2 AND request_id IS NOT NULL", [data.budgetId, umaId]), 4);
});
test('of two budgets for the same month at once one is saved', async () => {
  const categoryId = await addCategory(), answers = await Promise.all([1, 2, 3].map(baht => run('budget.create', budget(categoryId, '2026-05', baht * 100))));
  assert.deepEqual(answers.map(said).sort(), [[200], [409, 'budget_exists', 'month'], [409, 'budget_exists', 'month']]);
});
test('a budget needs whole baht, an expense category and a month that can be planned', async () => {
  const categoryId = await addCategory(), good = budget(categoryId, '2026-05', 100), ahead = (months: number) => {const day = new Date(Date.now() + 86_400_000); return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + months)).toISOString().slice(0, 7)};
  const months = ['1999-12', ahead(13), '2026-13', '2026-00', '2026-5', '2026-05-01', '', 'x'];
  const wrong: [object, string][] = [...[...months, 202605, null, undefined].map(month => [{month}, 'month'] as [object, string]), ...[0, -100, 50, 150.5, 999_999_999_999, 1_000_000_000_000, '100', undefined].map(amount => [{amount}, 'amount'] as [object, string]),
    [{categoryId: await addCategory('income')}, 'categoryId'], [{categoryId: randomUUID()}, 'categoryId'], [{categoryId: null}, 'categoryId'], [{budgetId: 'x'}, 'budgetId'], [{ownerUserId: vicId}, 'data']];
  for (const [more, field] of wrong) assert.deepEqual(said(await run('budget.create', {...good, ...more})), [400, 'invalid_request', field], JSON.stringify(more));
  assert.equal(await count('budgets WHERE category_id = $1', [categoryId]), 0);
  for (const month of months) assert.deepEqual(said(await call(`/api/budget?month=${month}`)), [400, 'invalid_request', 'month'], month);
  assert.deepEqual([said(await call('/api/budget')), said(await call('/api/budget?month=2026-05&month=2026-06')), said(await call('/api/budget?month=2026-05&x=1'))], [[400, 'invalid_request', 'month'], [400, 'invalid_request', 'query'], [400, 'invalid_request', 'query']]);
  // The first and the last month there can be.
  for (const month of ['2000-01', ahead(12)]) {
    await setBudget(categoryId, month, 999_999_999_900);
    assert.equal((await lineOf(categoryId, month))?.from, month);
  }
  const {budgetId} = await lineOf(categoryId, '2000-01') as Row;
  assert.deepEqual(said(await run('budget.create', {...good, budgetId})), [400, 'invalid_request', 'budgetId']);
  for (const [more, field] of [[{amount: 50}, 'amount'], [{}, 'amount'], [{amount: 100, month: '2026-05'}, 'data'], [{amount: 100, categoryId}, 'data']] as [object, string][]) assert.deepEqual(said(await run('budget.update', {budgetId, ...more}, 1)), [400, 'invalid_request', field], JSON.stringify(more));
});
test('a month counts own expenses less refunds, estimates too, and nothing else', async () => {
  // A person of their own, so the totals are known.
  const wes = 'wes@example.test', wesId = await addPerson(wes, 'Wes'), [food, fun, pay] = [await addCategory(), await addCategory(), await addCategory('income')];
  const [cash, yens, theirs] = [await addAccount('Cash', 'THB', wes), await addAccount('Yens', 'JPY', wes), await addAccount('Theirs', 'THB', uma)];
  const make = (occurredOn: string, amount: number, more: object = {}) => spend(occurredOn, food, amount, {accountId: cash, ...more}, wes);
  const other = async (data: object) => assert.equal((await runAs(wes, 'transaction.create', {transactionId: randomUUID(), occurredOn: '2025-12-10', accountId: cash, note: null, ...data})).status, 200, JSON.stringify(data));
  await setBudget(food, '2025-12', 600_000, wes);
  await make('2025-12-01', 120_050);
  const guessed = await make('2025-12-31', 340_025, {originalCurrency: 'JPY', originalAmount: 14_469, isEstimate: true});
  await make('2025-12-20', 30_000, {kind: 'refund'});
  const {transactionId} = await make('2025-12-05', 90_000);
  await runAs(wes, 'transaction.void', {transactionId}, 1);
  await other({kind: 'opening', accountAmount: 5_000_000});
  await other({kind: 'adjustment', targetBalance: 4_000_000});
  await other({kind: 'transfer', toAccountId: theirs, accountAmount: 200_000, toAmount: 200_000, isEstimate: false});
  await other({kind: 'transfer', toAccountId: yens, accountAmount: 200_000, toAmount: 8_000, isEstimate: true});
  await make('2025-12-10', 800_000, {kind: 'income', categoryId: pay});
  // Money that someone else sends here is no spending either, and nobody else's spending is in it.
  assert.equal((await run('transaction.create', {transactionId: randomUUID(), kind: 'transfer', occurredOn: '2025-12-10', accountId: wallet, note: null, toAccountId: cash, accountAmount: 7_700, toAmount: 7_700, isEstimate: false})).status, 200);
  await spend('2025-12-10', food, 4_400);
  const month = (at: string) => read(at, wes), line = (categoryId: string, more: object) => ({categoryId, budget: null, budgetId: null, version: null, from: null, until: null, changedBy: null, spent: 0, count: 0, ...more});
  const {categories: [first, ...none], ...rest} = await month('2025-12');
  assert.deepEqual([none, rest], [[], {month: '2025-12', totals: {budget: 600_000, spent: 430_075}, estimateCount: 1}]);
  assert.deepEqual([first.categoryId, first.budget, first.spent, first.count, first.from, first.version], [food, 600_000, 430_075, 3, '2025-12', 1]);
  // A refund counts in its own month, which goes below zero. The day before and the day after a month are not in it.
  await make('2026-01-01', 50_000, {kind: 'refund'});
  await make('2025-11-30', 11_100);
  await make('2026-01-31', 22_200, {categoryId: fun});
  assert.deepEqual(await month('2026-01'), {month: '2026-01', categories: [line(food, {budget: 600_000, from: '2025-12', spent: -50_000, count: 1}), line(fun, {spent: 22_200, count: 1})].sort((x, y) => x.categoryId < y.categoryId ? -1 : 1), totals: {budget: 600_000, spent: -27_800}, estimateCount: 0});
  assert.deepEqual([(await month('2025-12')).totals.spent, (await month('2025-11')).totals.spent, (await month('2026-02')).categories.length], [430_075, 11_100, 1]);

  // The list of a category and month is what the sum is made of, page by page, for the person and for who views them.
  const list = async (query: string, email = wes) => (await call(`/api/transactions?${query}`, {}, email)).body, spent = (rows: Transaction[]) => rows.reduce((sum, {kind, bahtAmount}) => sum + Number(bahtAmount) * (kind === 'refund' ? -1 : 1), 0);
  const {transactions: whole, nextCursor} = await list(`categoryId=${food}&month=2025-12`);
  assert.deepEqual([whole.map(item => item.occurredOn), nextCursor, spent(whole)], [['2025-12-31', '2025-12-20', '2025-12-01'], null, first.spent]);
  const pages: Transaction[] = [];
  for (let before: string | null = ''; before !== null;) {
    const page: Answer['body'] = await list(`categoryId=${food}&month=2025-12&limit=1${before && `&before=${before}`}`);
    pages.push(...page.transactions);
    before = page.nextCursor;
  }
  assert.deepEqual(pages, whole);
  assert.deepEqual((await list(`categoryId=${food}&month=2025-12&as=${wesId}`, vic)).transactions, whole);
  for (const at of ['2025-11', '2025-12', '2026-01', '2026-02']) for (const {categoryId, spent: sum, count: size} of (await month(at)).categories) {
    const {transactions} = await list(`categoryId=${categoryId}&month=${at}&limit=100`);
    assert.deepEqual([spent(transactions), transactions.length], [sum, size], at);
  }
  // The month in two parts, for the person and for who views them: the expenses are the spending of the budgets, and income is beside it.
  type Parts = Record<'expenses' | 'income', {categoryId: string; amount: number; count: number}[]>;
  const parts = async (at: string, email = wes, more = '') => {const {status, body} = await call(`/api/month?month=${at}${more}`, {}, email); assert.equal(status, 200); return body as object as Parts};
  assert.deepEqual(await parts('2025-12'), {month: '2025-12', expenses: [{categoryId: food, amount: 430_075, count: 3}], income: [{categoryId: pay, amount: 800_000, count: 1}]});
  assert.deepEqual(await parts('2025-12', vic, `&as=${wesId}`), {viewing: {userId: wesId, displayName: 'Wes'}, ...await parts('2025-12')});
  assert.deepEqual(await parts('2026-01'), {month: '2026-01', expenses: [{categoryId: food, amount: -50_000, count: 1}, {categoryId: fun, amount: 22_200, count: 1}].sort((x, y) => x.categoryId < y.categoryId ? -1 : 1), income: []});
  assert.deepEqual(await parts('2026-02'), {month: '2026-02', expenses: [], income: []});
  for (const at of ['2025-11', '2025-12', '2026-01']) {
    const {expenses, income} = await parts(at);
    for (const {categoryId, amount, count: size} of [...expenses, ...income]) {
      const {transactions} = await list(`categoryId=${categoryId}&month=${at}&limit=100`);
      assert.deepEqual([spent(transactions), transactions.length], [amount, size], at);
    }
  }
  for (const [query, field] of [['', 'month'], ['?month=2025-13', 'month'], ['?month=2025-12&show=deleted', 'query']]) assert.deepEqual(said(await call(`/api/month${query}`, {}, wes)), [400, 'invalid_request', field], query);
  assert.deepEqual(said(await call(`/api/month?month=2025-12&as=${vicId}`, {}, wes)), [404, 'not_found']);
  // A category that nobody knows has nothing in it.
  assert.deepEqual((await list(`categoryId=${randomUUID()}&month=2025-12`)).transactions, []);
  for (const [query, field] of [[`categoryId=${food}`, 'month'], ['month=2025-12', 'categoryId'], [`categoryId=${food}&month=2025-13`, 'month'], ['categoryId=x&month=2025-12', 'categoryId'], [`categoryId=${food}&month=2025-12&show=estimates`, 'query'],
    [`categoryId=${food}&month=2025-12&show=deleted`, 'query'], [`categoryId=${food}&month=2025-12&accountId=${cash}`, 'query'], [`categoryId=${food}&month=2025-12&month=2025-11`, 'query']]) assert.deepEqual(said(await call(`/api/transactions?${query}`, {}, wes)), [400, 'invalid_request', field], query);

  // What a rate says today does not reach back.
  const rateId = randomUUID();
  await run('rate.create', {rateId, currency: 'TWD', rateOn: '2025-12-30', currencyAmount: 1_000, bahtAmount: 1_000});
  await run('rate.remove', {rateId}, 1);
  assert.equal((await month('2025-12')).totals.spent, 430_075);
  await runAs(wes, 'transaction.confirm', {transactionId: guessed.transactionId, confirmed: true}, 1);
  assert.deepEqual([(await month('2025-12')).estimateCount, (await month('2025-12')).totals.spent], [0, 430_075]);
  // The super user sees the same and changes nothing there; anybody else sees nothing.
  const {viewing, ...seen} = await read('2025-12', vic, `&as=${wesId}`);
  assert.deepEqual([viewing, seen], [{userId: wesId, displayName: 'Wes'}, await month('2025-12')]);
  assert.deepEqual(said(await call(`/api/budget?month=2025-12&as=${wesId}`)), [404, 'not_found']);
  for (const [operation, data, expectedVersion] of [['budget.create', budget(fun, '2025-12', 100), undefined], ['budget.update', {budgetId: first.budgetId, amount: 100}, 1]] as const) {
    const init = {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({requestId: randomUUID(), operation, data, expectedVersion})};
    assert.deepEqual(said(await call(`/api/commands?as=${wesId}`, init, vic)), [400, 'invalid_request', 'query'], operation);
  }
  assert.deepEqual((await month('2025-12')).categories.map(item => [item.budget, item.version]), [[600_000, 1]]);
});
test('an archived category keeps its budget, which can be ended, and has it back unchanged', async () => {
  const categoryId = await addCategory(), budgetId = await setBudget(categoryId, '2026-03', 100_000);
  await run('category.archive', {categoryId}, 1);
  assert.deepEqual(await plan(categoryId, '2026-04'), [100_000, '2026-03', null, false]);
  await setBudget(categoryId, '2026-05', null);
  await run('category.restore', {categoryId}, 2);
  const march = await lineOf(categoryId, '2026-03');
  assert.deepEqual([await plan(categoryId, '2026-04'), await plan(categoryId, '2026-06'), march?.budgetId, march?.version], [[100_000, '2026-03', '2026-05', false], null, budgetId, 1]);
});
test('the accounts come to one exact sum, and those of unknown value are named', async () => {
  const xia = 'xia@example.test', xiaId = await addPerson(xia, 'Xia'), worth = async (email = xia, query = '') => (await call(`/api/accounts${query}`, {}, email)).body.netWorth;
  assert.deepEqual(await worth(), {total: 0, rateOn: null, withoutRate: []});
  const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10), rate = async (currency: string, rateOn: string, currencyAmount: number, bahtAmount: number) => assert.equal((await run('rate.create', {rateId: randomUUID(), currency, rateOn, currencyAmount, bahtAmount})).status, 200);
  const add = async (name: string, currency: string, accountAmount: number) => {
    const accountId = await addAccount(name, currency, xia);
    if (accountAmount) assert.equal((await runAs(xia, 'transaction.create', {transactionId: randomUUID(), kind: 'opening', occurredOn: '2026-01-05', accountId, note: null, accountAmount})).status, 200);
    return accountId;
  };
  await add('Bank', 'THB', 100_050);
  await add('Cash', 'THB', 200_050);
  await add('Card', 'THB', -50_000);
  // No other test has rates of these days for them: dong as the example has yen, Australian dollars, and Taiwan dollars that hold nothing.
  await add('Dong', 'VND', 45_300);
  const dollars = await add('Dollars', 'AUD', 12_000);
  await add('Empty', 'TWD', 0);
  // 1,000.50 + 2,000.50 - 500.00 + 10,645.50. The newest rate counts, so it is one for tomorrow.
  await rate('VND', at(1), 1_000, 23_500);
  assert.deepEqual(await worth(), {total: 1_314_650, rateOn: at(1), withoutRate: [dollars]});
  // The oldest rate is what the sum rests on; that of the empty account does not matter.
  await rate('AUD', '2025-12-20', 100, 2_300);
  await rate('TWD', '2001-01-01', 100, 800);
  assert.deepEqual(await worth(), {total: 1_314_650 + 276_000, rateOn: '2025-12-20', withoutRate: []});
  // An archived account still holds what it holds.
  await runAs(xia, 'account.archive', {accountId: dollars}, 1);
  assert.equal((await worth()).total, 1_590_650);
  assert.deepEqual(await worth(vic, `?as=${xiaId}`), await worth());
});
test('a category has an icon from the list, or none, and one that is not sent stays', async () => {
  const categoryId = randomUUID(), seen = async () => (await call('/api/categories', {}, vic)).body.categories.find(item => item.categoryId === categoryId)?.icon;
  assert.equal((await run('category.create', {categoryId, kind: 'expense', nameEn: 'Budgets icon', icon: 'pet'})).body.record.icon, 'pet');
  assert.equal((await run('category.create', {categoryId: randomUUID(), kind: 'expense', nameEn: 'Budgets no icon'})).body.record.icon, '');
  // As the website before this one sends it.
  const renamed = (await run('category.update', {categoryId, nameEn: 'Budgets icon too', nameTh: null}, 1)).body.record;
  assert.deepEqual([renamed.icon, renamed.nameEn, await seen()], ['pet', 'Budgets icon too', 'pet']);
  const changed = await runAs(vic, 'category.update', {categoryId, nameEn: 'Budgets icon too', nameTh: null, icon: 'gift'}, 2);
  assert.equal(changed.body.record.icon, 'gift');
  const stale = await run('category.update', {categoryId, nameEn: 'Budgets icon too', nameTh: null, icon: 'coffee'}, 2);
  assert.deepEqual([...said(stale), stale.body.current], [409, 'version_conflict', changed.body.record]);
  for (const icon of ['none', 'Meal', 'toString', 'meal ', null, 5, ['meal']]) {
    assert.deepEqual(said(await run('category.update', {categoryId, nameEn: 'Budgets icon too', nameTh: null, icon}, 3)), [400, 'invalid_request', 'icon'], String(icon));
    assert.deepEqual(said(await run('category.create', {categoryId: randomUUID(), kind: 'expense', nameEn: 'Never made', icon})), [400, 'invalid_request', 'icon'], String(icon));
  }
  await run('category.archive', {categoryId}, 3);
  assert.equal(await seen(), 'gift');
  await run('category.restore', {categoryId}, 4);
  assert.equal((await run('category.update', {categoryId, nameEn: 'Budgets icon too', nameTh: null, icon: ''}, 5)).body.record.icon, '');
  assert.equal(await seen(), '');
  // A screen from before V4 has the first version of a starting category. It gets the present one and can go on.
  const {categoryId: starting, version} = (await call('/api/categories')).body.categories.find(item => item.nameEn === 'Insurance') as Row;
  const old = await run('category.archive', {categoryId: starting}, 1);
  assert.deepEqual([version, ...said(old), old.body.current.icon, old.body.current.version], [2, 409, 'version_conflict', 'insurance', 2]);
});
test('the log has no amounts or names, and nothing failed unexpectedly', () => {
  assert.ok(logged.length > 100);
  assert.doesNotMatch(logged.join('\n'), /example\.test|Uma|Vic|Wes|Xia|600000|430075|1314650|budgets_|synthetic:|internal_error/);
});
