// Gold: what the database refuses, what the API makes of it, and the price of the day.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mock, test} from 'node:test';
import {createGoldFinder} from '../../services/api/gold-price.ts';
import type {User} from '../../services/api/people.ts';
import {type Answer, account, type Row, startApi} from './api-server.ts';
import {connectApi, connectOwner} from './connections.ts';

const ann = 'ann-gold@example.test', bo = 'bo-gold@example.test';
/** What the association says, and how often it was asked. */
let says: () => unknown = () => null, asked = 0;
const {database, logged, call, run, runAs, addPerson, asOwner, count} = await startApi(ann, undefined, undefined, async () => {asked++; return says()});
const annId = await addPerson(ann, 'Ann'), boId = await addPerson(bo, 'Bo', {isSuper: true});
const {body: {categories}} = await call('/api/categories'), [expense, income] = ['expense', 'income'].map(kind => String(categories.find(item => item.kind === kind)?.categoryId));

const said = ({status, body}: Answer) => [status, body.code, body.field].filter(part => part !== undefined), NOT_ENOUGH = [409, 'not_enough_gold'];
const invalid = (field: string) => [400, 'invalid_request', field];
const addAccount = async (name: string, more: object = {}, email = ann): Promise<string> => {
  const data = account(name, more);
  assert.equal((await runAs(email, 'account.create', data)).status, 200);
  return data.accountId;
};
const addGold = (name: string, email = ann) => addAccount(name, {accountType: 'gold', currency: 'GLD'}, email);
const bank = await addAccount('Main'), dollars = await addAccount('Travel', {currency: 'USD'}), other = await addAccount('Theirs', {}, bo);
type Details = Record<string, unknown>;
const base = (kind: string, accountId: string, occurredOn: string, more: Details): Details => ({transactionId: randomUUID(), kind, occurredOn, accountId, note: null, ...more});
/** Weights in thousandths of a baht of gold, money in satang. */
const buy = (gold: string, day: string, weight: number, money: number, more: Details = {}) => base('transfer', bank, day, {toAccountId: gold, accountAmount: money, toAmount: weight, isEstimate: false, goldPrice: 5_000_000, ...more});
const sell = (gold: string, day: string, weight: number, money: number, more: Details = {}) => base('transfer', gold, day, {toAccountId: bank, accountAmount: weight, toAmount: money, isEstimate: false, goldPrice: 5_000_000, ...more});
const owned = (gold: string, day: string, weight: number, paid: number, more: Details = {}) => base('opening', gold, day, {accountAmount: weight, bahtAmount: paid, ...more});
const create = (data: Details, email = ann) => runAs(email, 'transaction.create', data);
async function must(data: Details): Promise<string> {
  assert.deepEqual(said(await create(data)), [200], JSON.stringify(data));
  return String(data.transactionId);
}
const update = ({kind, ...data}: Details, more: Details = {}, version = 1) => run('transaction.update', {...data, ...more}, version);
const goldIn = async (id: string, query = '', email = ann): Promise<Row | undefined> => (await call(`/api/accounts${query}`, {}, email)).body.gold.find(({accountId}) => accountId === id);
const standing = async (id: string) => {const found = await goldIn(id); return [found?.balance, found?.cost]};
const profits = async (id: string, query = '', email = ann) => (await call(`/api/transactions?accountId=${id}${query}`, {}, email)).body.transactions.flatMap(({profit}) => profit === undefined ? [] : [profit]);

test('an account holds gold exactly when its unit is gold, and that never changes', async () => {
  for (const data of [account('Bars', {accountType: 'gold'}), account('Bars', {currency: 'GLD'})]) assert.deepEqual(said(await run('account.create', data)), invalid('accountType'));
  const gold = await addGold('Bars one');
  assert.deepEqual(said(await run('account.update', {accountId: gold, name: 'Bars one', accountType: 'bank'}, 1)), invalid('accountType'));
  assert.deepEqual(said(await run('account.update', {accountId: bank, name: 'Main', accountType: 'gold'}, 1)), invalid('accountType'));
  assert.equal((await run('account.update', {accountId: gold, name: 'Bars', accountType: 'gold'}, 1)).status, 200);
});
test('gold is no currency: not to choose, not for an entry, for work or as the default', async () => {
  const gold = await addGold('Bars two'), {body} = await call('/api/session');
  assert.ok(body.currencies.length > 10 && !body.currencies.some(({code}) => code === 'GLD'));
  assert.ok(!(await call(`/api/session?as=${annId}`, {}, bo)).body.currencies.some(({code}) => code === 'GLD'));
  const version = Number(body.user.version), entry = (kind: string, accountId: string, currency = 'THB') => base(kind, accountId, '2026-03-01', {categoryId: kind === 'income' ? income : expense, originalCurrency: currency, originalAmount: 1_000, accountAmount: 1_000, bahtAmount: 1_000, isEstimate: false});
  assert.deepEqual(said(await run('settings.update', {defaultCurrency: 'GLD'}, version)), invalid('defaultCurrency'));
  assert.deepEqual(said(await run('settings.update', {defaultAccountId: gold}, version)), invalid('defaultAccountId'));
  assert.deepEqual(said(await create(entry('expense', bank, 'GLD'))), invalid('originalCurrency'));
  for (const kind of ['expense', 'refund', 'income']) assert.deepEqual(said(await create(entry(kind, gold))), invalid('accountId'), kind);
  assert.deepEqual(said(await create(base('adjustment', gold, '2026-03-01', {targetBalance: 5_000}))), invalid('accountId'));
  const {body: {record: category}} = await run('category.create', {categoryId: randomUUID(), kind: 'income', nameEn: `Work ${randomUUID().slice(0, 8)}`, work: true}), work = {workId: randomUUID(), categoryId: category.categoryId, workedOn: '2026-03-01', accountId: bank, originalCurrency: 'THB', originalAmount: 1_000, note: null, paid: false};
  assert.deepEqual(said(await run('work.create', {...work, accountId: gold})), invalid('accountId'));
  assert.deepEqual(said(await run('work.create', {...work, originalCurrency: 'GLD'})), invalid('originalCurrency'));
  assert.equal((await run('work.create', work)).status, 200);
  assert.deepEqual(said(await run('work.pay', {workId: work.workId, paidOn: '2026-03-02', accountId: gold, accountAmount: 1_000, bahtAmount: 1_000}, 1)), invalid('accountId'));
});
test('gold is bought and sold for baht of the same person only, with its price', async () => {
  const gold = await addGold('Bars three'), second = await addGold('Bars four'), theirs = await addGold('Their bars', bo), day = '2026-03-01';
  await must(buy(gold, day, 1_000, 5_000_000));
  assert.deepEqual(said(await create(buy(gold, day, 1_000, 5_000_000, {goldPrice: undefined}))), invalid('goldPrice'));
  for (const goldPrice of [0, -1, 1.5, '1', 1_000_000_000_000]) assert.deepEqual(said(await create(buy(gold, day, 1_000, 5_000_000, {goldPrice}))), invalid('goldPrice'), String(goldPrice));
  assert.deepEqual(said(await create(buy(gold, day, 1_000, 5_000_000, {isEstimate: true}))), invalid('accountId'));
  for (const accountId of [dollars, second]) assert.deepEqual(said(await create(buy(gold, day, 1_000, 1_000, {accountId}))), invalid('accountId'));
  assert.deepEqual(said(await create(sell(gold, day, 1_000, 1_000, {toAccountId: dollars}))), invalid('accountId'));
  // Neither to somebody else nor from there. Their gold is like an account that is not there.
  assert.deepEqual(said(await create(sell(gold, day, 1_000, 1_000, {toAccountId: other}))), invalid('accountId'));
  assert.deepEqual(said(await create(buy(theirs, day, 1_000, 1_000))), invalid('toAccountId'));
  assert.ok((await call(`/api/other-accounts?userId=${boId}`)).body.accounts.every(({currency}) => currency !== 'GLD'));
  // A price belongs to gold alone.
  assert.deepEqual(said(await create(buy(dollars, day, 1_000, 1_000))), invalid('goldPrice'));
  assert.deepEqual(said(await create(owned(second, day, 1_000, 1_000, {goldPrice: 1}))), invalid('goldPrice'));
  assert.deepEqual(await standing(gold), [1_000, 5_000_000]);
});
test('gold already owned says what was paid, and no other opening does', async () => {
  const gold = await addGold('Bars five'), day = '2026-01-10';
  assert.deepEqual(said(await create(owned(gold, day, 2_000, 1, {bahtAmount: undefined}))), invalid('bahtAmount'));
  assert.deepEqual(said(await create(owned(gold, day, -2_000, 1))), invalid('accountId'));
  assert.deepEqual(said(await create(owned(bank, day, 2_000, 2_000))), invalid('bahtAmount'));
  const data = owned(gold, day, 2_000, 10_000_000);
  await must(data);
  assert.deepEqual(said(await create(owned(gold, day, 1_000, 1))), [409, 'opening_exists']);
  assert.deepEqual(said(await update(data, {bahtAmount: undefined})), invalid('bahtAmount'));
  assert.equal((await update(data, {accountAmount: 3_000, bahtAmount: 15_000_000})).status, 200);
  assert.deepEqual(await standing(gold), [3_000, 15_000_000]);
});
test('on no day is more sold than is held, whatever is added, changed, deleted or brought back', async () => {
  const gold = await addGold('Bars six'), second = await addGold('Bars seven'), first = buy(gold, '2026-02-10', 1_000, 5_000_000);
  assert.deepEqual(said(await create(sell(gold, '2026-02-10', 1_000, 1))), NOT_ENOUGH);
  await must(first);
  assert.deepEqual(said(await create(sell(gold, '2026-02-09', 1_000, 1))), NOT_ENOUGH);
  assert.deepEqual(said(await create(sell(gold, '2026-02-10', 1_001, 1))), NOT_ENOUGH);
  // On the day itself what was bought counts first, whichever was entered first.
  const sale = sell(gold, '2026-02-12', 1_000, 5_500_000);
  await must(sale);
  assert.deepEqual(said(await create(sell(gold, '2026-02-11', 1, 1))), NOT_ENOUGH, 'a later sale needs it');
  assert.equal((await update(sale, {occurredOn: '2026-02-10'})).status, 200);
  // The purchase is needed: as it is, on that day and in this account.
  for (const more of [{toAmount: 999}, {occurredOn: '2026-02-11'}, {toAccountId: second}]) assert.deepEqual(said(await update(first, more)), NOT_ENOUGH, JSON.stringify(more));
  assert.deepEqual(said(await run('transaction.void', {transactionId: first.transactionId}, 1)), NOT_ENOUGH);
  assert.deepEqual(await standing(gold), [0, 0]);
  // Without the sale it can go. Then the sale cannot come back before it.
  assert.equal((await run('transaction.void', {transactionId: sale.transactionId}, 2)).status, 200);
  assert.equal((await run('transaction.void', {transactionId: first.transactionId}, 1)).status, 200);
  assert.deepEqual(said(await run('transaction.restore', {transactionId: sale.transactionId}, 3)), NOT_ENOUGH);
  assert.equal((await run('transaction.restore', {transactionId: first.transactionId}, 2)).status, 200);
  assert.equal((await run('transaction.restore', {transactionId: sale.transactionId}, 3)).status, 200);
  // The same gold is never sold twice, however close together.
  await must(buy(second, '2026-02-10', 1_000, 1));
  const both = await Promise.all([1, 2, 3].map(() => create(sell(second, '2026-02-11', 600, 1))));
  assert.deepEqual(both.map(({status}) => status).sort(), [200, 409, 409]);
});
test('gold owned is needed like a purchase, and a sale and the removal of what it needs never both succeed', async () => {
  const gold = await addGold('Bars twelve'), data = owned(gold, '2026-06-01', 2_000, 1_000_000);
  await must(data);
  await must(sell(gold, '2026-06-05', 1_500, 1));
  for (const more of [{occurredOn: '2026-06-10'}, {accountAmount: 1_000}]) assert.deepEqual(said(await update(data, more)), NOT_ENOUGH, JSON.stringify(more));
  assert.deepEqual(said(await run('transaction.void', {transactionId: data.transactionId}, 1)), NOT_ENOUGH);
  // A purchase taken away while a sale of it comes in: one of the two, never both.
  for (let round = 0; round < 8; round++) {
    const bars = await addGold(`Race ${round}`), first = buy(bars, '2026-06-01', 1_000, 100), second = sell(bars, '2026-06-02', 1_000, 100);
    await must(first);
    const [voided, sold] = await Promise.all([run('transaction.void', {transactionId: first.transactionId}, 1), create(second)]);
    assert.ok([voided.status, sold.status].includes(200) && (await standing(bars))[0] as number >= 0, `round ${round}: ${voided.status} ${sold.status}`);
    if (voided.status === 200) assert.deepEqual(said(sold), NOT_ENOUGH);
  }
});
test('what was paid is all either sold or left, however the gold is sold in parts', async () => {
  // Small weights and odd money, so that every share has to be rounded.
  let seed = 7;
  const next = (most: number) => {seed = seed * 48_271 % 2_147_483_647; return 1 + seed % most};
  for (let round = 0; round < 4; round++) {
    const gold = await addGold(`Parts ${round}`);
    let held = 0, paid = 0, received = 0;
    for (let step = 0; step < 20; step++) {
      const day = `2026-03-${String(1 + Math.floor(step / 2)).padStart(2, '0')}`, weight = [1, 3, 125, 1_000, next(4_000)][next(5) - 1];
      if (held === 0 || next(2) === 1) {const money = next(900_000); await must(buy(gold, day, weight, money)); held += weight; paid += money} else {
        const sold = Math.min(weight, held), money = next(900_000); await must(sell(gold, day, sold, money)); held -= sold; received += money;
      }
    }
    if (held) {await must(sell(gold, '2026-03-28', held, 1)); received += 1}
    const taken = received - (await profits(gold)).reduce<number>((sum, profit) => sum + Number(profit), 0);
    assert.deepEqual([await standing(gold), taken], [[0, 0], paid], `round ${round}`);
  }
});
test('the database itself refuses what the API would not send', async () => {
  const gold = await addGold('Bars eight'), api = await connectApi(), owner = await connectOwner();
  const as = async (sql: string, values: unknown[], isolation = 'READ COMMITTED') => {
    await api.query(`BEGIN ISOLATION LEVEL ${isolation}`);
    try { await api.query("SELECT set_config('app.user_id', $1, true)", [annId]); await api.query(sql, values); await api.query('COMMIT'); } catch (error) { await api.query('ROLLBACK'); throw error; }
  };
  const refused = (work: Promise<unknown>, constraint: string) => assert.rejects(work, (error: {constraint?: string}) => {assert.equal(error.constraint, constraint); return true});
  try {
    await refused(owner.query("UPDATE app.users SET default_currency = 'GLD', version = version + 1 WHERE user_id = $1", [annId]), 'users_gold_check');
    await refused(as("INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) VALUES ($1, 'Odd', 'gold', 'THB', $2, $2, $2)", [randomUUID(), annId]), 'accounts_gold_check');
    const rate = (currency: string, amount: number, baht: number, selling: number | null, source: string | null) => as('INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, selling_amount, source, created_by, updated_by) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $7)', [currency, '2001-01-01', amount, baht, selling, source, annId]);
    for (const [currency, amount, baht, selling] of [['GLD', 1, 600_000, null], ['GLD', 1_000, 600_000, 599_900], ['GLD', 1_000, 600_000, 600_050], ['KRW', 1_000, 600_000, 600_000]] as const) await refused(rate(currency, amount, baht, selling, null), 'fx_rates_gold_check');
    await refused(rate('GLD', 1_000, 600_000, null, 'bot'), 'fx_rates_source_check');
    await refused(rate('KRW', 1_000, 600_000, null, 'gta'), 'fx_rates_source_check');
    // A sale that looks at the account only once, before another one is saved, would not see it.
    const id = randomUUID(), repeatable = as(`WITH added AS (INSERT INTO app.transactions (transaction_id, owner_user_id, kind, occurred_on, baht_amount, created_by, updated_by) VALUES ('${id}', $1, 'opening', '2026-01-01', 1, $1, $1))
      INSERT INTO app.entries (transaction_id, transaction_owner_user_id, owner_user_id, line_no, account_id, amount) VALUES ('${id}', $1, $1, 1, $2, 1000)`, [annId, gold], 'REPEATABLE READ');
    await assert.rejects(repeatable, {code: '55000'});
  } finally { await api.end(); await owner.end(); }
});
test('the cost that is left and the profit of each sale, for oneself and for who looks', async () => {
  const gold = await addGold('Bars nine'), worth = async () => (await call('/api/accounts')).body.netWorth.withoutRate;
  await must(owned(gold, '2026-11-10', 2_000, 10_000_000));
  await must(buy(gold, '2026-12-20', 1_000, 5_600_000));
  const sale = sell(gold, '2026-12-21', 1_000, 5_760_000, {goldPrice: 5_760_000});
  await must(sale);
  assert.deepEqual([await standing(gold), await profits(gold)], [[2_000, 10_400_000], [560_000]]);
  for (const [query, email] of [['', ann], [`?as=${annId}`, bo]] as const) assert.equal((await goldIn(gold, query, email))?.cost, 10_400_000);
  assert.deepEqual(await profits(gold, `&as=${annId}`, bo), [560_000]);
  // It moves when something before it changes.
  const late = buy(gold, '2026-11-20', 1_000, 1_000_000);
  await must(late);
  assert.deepEqual(await profits(gold), [1_610_000]);
  assert.equal((await run('transaction.void', {transactionId: late.transactionId}, 1)).status, 200);
  // Apart, so that an app that knows no gold has no account it cannot show. What it comes to counts all the same.
  const {body} = await call('/api/accounts');
  assert.ok(body.accounts.every(({currency}) => currency !== 'GLD') && body.accounts.every(item => !('cost' in item)));
  assert.ok((await worth()).includes(gold));
});
test('what a sale would take away is told for its day, and for a change without the sale itself', async () => {
  const gold = await addGold('Bars ten'), ask = async (query: string, email = ann) => (await call(`/api/gold-cost?${query}`, {}, email)), held = async (query: string) => (await ask(`accountId=${gold}&${query}`)).body as unknown;
  await must(owned(gold, '2026-11-10', 2_000, 10_000_000));
  const one = sell(gold, '2026-12-01', 500, 3_000_000), two = sell(gold, '2026-12-01', 500, 3_000_000);
  await must(one);
  await must(two);
  await must(buy(gold, '2026-12-01', 1_000, 6_000_000));
  assert.deepEqual([await held('on=2026-11-09'), await held('on=2026-11-30'), await held('on=2026-12-01')], [{weight: 0, cost: 0}, {weight: 2_000, cost: 10_000_000}, {weight: 2_000, cost: 10_666_666}]);
  assert.deepEqual([await held(`on=2026-12-01&except=${one.transactionId}`), await held(`on=2026-12-01&except=${two.transactionId}`)], [{weight: 3_000, cost: 16_000_000}, {weight: 2_500, cost: 13_333_333}]);
  assert.deepEqual((await ask(`accountId=${gold}&on=2026-11-30&as=${annId}`, bo)).body.viewing?.userId, annId);
  for (const [query, expected] of [['accountId=x&on=2026-11-30', invalid('accountId')], [`accountId=${gold}`, invalid('on')], [`accountId=${gold}&on=2026-11-30&except=x`, invalid('except')], [`accountId=${gold}&on=2026-11-30&more=1`, invalid('query')], [`accountId=${bank}&on=2026-11-30`, [404, 'not_found', 'accountId']]] as const) assert.deepEqual(said(await ask(query)), expected, query);
  assert.deepEqual(said(await ask(`accountId=${gold}&on=2026-11-30`, bo)), [404, 'not_found', 'accountId']);
});

/* ---------- The price of the day ---------- */

const MINUTE = 60_000, bangkok = (time: number) => new Date(time + 7 * 60 * MINUTE).toISOString().slice(0, 10);
const price = (time: number, buying: number, selling = buying + 200) => ({goldPriceID: 1, asTime: `${bangkok(time)}T09:01:00`, seq: 1, bL_BuyPrice: buying, bL_SellPrice: selling});
type Found = Awaited<ReturnType<ReturnType<typeof createGoldFinder>>>;
const seen = ({rates, failed}: Found) => [...rates.map(({rateOn, bahtAmount, sellingAmount, source}) => [rateOn, bahtAmount, sellingAmount, source]), ...failed ? ['failed'] : []];
const find = (body: unknown = {}, email = ann, query = '') => call(`/api/gold-price${query}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)}, email);
const user = (userId: string) => ({userId}) as User;
/** As if nobody had ever kept one: the days here are those of all the files that run beside this one, and none of them has gold. */
const clear = () => asOwner("UPDATE app.fx_rates SET removed_at = coalesce(removed_at, now()), source = NULL, version = version + 1 WHERE currency = 'GLD' AND (removed_at IS NULL OR source IS NOT NULL)");

test('the price follows the association during the day, asked every ten minutes at most, and what it says counts for everybody', async () => {
  await clear();
  const start = Date.now(), day = bangkok(start), finder = createGoldFinder(database, async () => {asked++; return says()}), since = asked;
  mock.timers.enable({apis: ['Date'], now: start});
  try {
    says = () => price(start, 57_600);
    const [one, two] = await Promise.all([finder(user(annId)), finder(user(boId))]);
    assert.deepEqual([seen(one), seen(two), asked - since], [[[day, 5_760_000, 5_780_000, 'gta']], [[day, 5_760_000, 5_780_000, 'gta']], 1]);
    says = () => price(start, 57_700);
    mock.timers.setTime(start + 9 * MINUTE);
    assert.deepEqual([seen(await finder(user(annId)))[0], asked - since], [[day, 5_760_000, 5_780_000, 'gta'], 1]);
    mock.timers.setTime(start + 10 * MINUTE);
    assert.deepEqual([seen(await finder(user(boId)))[0], asked - since], [[day, 5_770_000, 5_790_000, 'gta'], 2]);
    assert.deepEqual(await asOwner("SELECT version, updated_by FROM app.fx_rates WHERE currency = 'GLD' AND removed_at IS NULL"), [{version: 2, updated_by: boId}]);
    // The same again changes nothing, and nor does one who still remembers an older one.
    mock.timers.setTime(start + 20 * MINUTE);
    await finder(user(annId));
    says = () => price(start, 57_900);
    await createGoldFinder(database, async () => says())(user(annId));
    assert.equal(seen(await finder(user(annId)))[0][1], 5_790_000);
    assert.deepEqual(await asOwner("SELECT version FROM app.fx_rates WHERE currency = 'GLD' AND removed_at IS NULL"), [{version: 3}]);
    // Without an answer the last one stays.
    says = () => {throw new TypeError('fetch failed')};
    mock.timers.setTime(start + 40 * MINUTE);
    assert.equal(seen(await finder(user(annId)))[0][1], 5_790_000);
    const calls = asked;
    await finder(user(annId));
    assert.equal(asked, calls);
    assert.deepEqual(seen(await createGoldFinder(database, async () => ({message: 'closed'}))(user(annId))), ['failed']);
  } finally { mock.timers.reset(); }
  assert.match(logged.join('\n'), /"reason":"TypeError","severity":"WARNING","event":"gold_price_failed"/);
});
test('a price that a person typed for the day wins, and one that was removed stays away', async () => {
  await clear();
  const now = Date.now(), day = bangkok(now), fresh = () => createGoldFinder(database, async () => price(now, 57_600))(user(annId));
  const {rates: [{rateId}]} = await fresh() as unknown as {rates: {rateId: string}[]};
  const {body: {record}} = await run('rate.update', {rateId, currencyAmount: 1_000, bahtAmount: 5_800_000}, 1);
  assert.deepEqual([record.source, record.sellingAmount], [null, null]);
  assert.deepEqual(seen(await fresh()), [[day, 5_800_000, null, null]]);
  // Typed and deleted, it makes room for that of the association. Deleted as that, it does not come back.
  await run('rate.remove', {rateId}, 2);
  const {rates: [again]} = await fresh() as unknown as {rates: {rateId: string; source: string}[]};
  assert.equal(again.source, 'gta');
  await run('rate.remove', {rateId: again.rateId}, 1);
  assert.deepEqual(seen(await fresh()), []);
  assert.equal(await count("fx_rates WHERE currency = 'GLD' AND rate_on = $1 AND removed_at IS NULL", [day]), 0);
});
test('a price is typed for one baht of gold, stands apart from the rates, and values what is held by the buying price', async () => {
  await clear();
  const rate = {rateId: randomUUID(), currency: 'GLD', rateOn: '2003-05-05', currencyAmount: 1_000, bahtAmount: 700_000}, gold = await addGold('Bars eleven');
  assert.deepEqual(said(await run('rate.create', {...rate, currencyAmount: 100})), invalid('currencyAmount'));
  assert.equal((await run('rate.create', rate)).status, 200);
  const {body} = await call('/api/rates');
  assert.deepEqual([body.gold.map(({rateOn, bahtAmount}) => [rateOn, bahtAmount]), body.rates.some(({currency}) => currency === 'GLD')], [[['2003-05-05', 700_000]], false]);
  await must(owned(gold, '2003-05-05', 1_500, 1_000_000));
  says = () => price(Date.now(), 57_600, 57_800);
  assert.equal((await find()).status, 200);
  const found = await goldIn(gold);
  assert.deepEqual([found?.bahtValue, found?.rateOn], [8_640_000, bangkok(Date.now())]);
});
test('the price is asked for with nothing in the request, by who is on the list, for oneself', async () => {
  for (const body of [null, [], 'x', {on: '2026-01-01'}]) assert.deepEqual(said(await find(body)), invalid('body'), JSON.stringify(body));
  for (const query of [`?as=${annId}`, `?for=${annId}`]) assert.deepEqual(said(await find({}, bo, query)), invalid('query'));
  assert.deepEqual(said(await call('/api/gold-price')), [404, 'not_found']);
  assert.deepEqual(said(await find({}, 'nobody@example.test')), [403, 'not_allowed']);
});
test('the log has no price, weight, day or name, and nothing failed unexpectedly', () => {
  assert.doesNotMatch(logged.join('\n'), /example\.test|Ann|Bars|GLD|20\d\d-\d\d-\d\d|5760000|57600|internal_error/);
});
