import {createHash} from 'node:crypto';
import {type Client, type Database, failureCode} from '../lib/database.ts';
import {invalid, Refusal} from '../lib/refusal.ts';
import {isCurrency, isDate, isMonth, isRateDay, isUuid} from './formats.ts';
import {GOLD} from './gold.ts';
import {ICONS} from './icons.ts';
import {isLogo} from './logo.ts';
import {USER_COLUMNS, type User} from './people.ts';
import {ACCOUNT_COLUMNS, BUDGET_COLUMNS, CATEGORY_COLUMNS, DEFAULT_ACCOUNT, RATE_COLUMNS, TRANSACTION_COLUMNS, VIEWED_COLUMNS, WORK_COLUMNS} from './reads.ts';

type Values = Record<string, unknown>;
type Parse = (value: unknown, field: string) => unknown;
/** `user` is whose app the change is made in, and `by` who makes it. They differ only when a super user works as another person. */
type Change = {client: Client; user: User; by: string; data: Values; expectedVersion: number};
type Operation = {fields: Record<string, Parse>; /** It names no version: there is none yet, or each part of it has its own. */ creates?: true; /** The fields that nobody sends for another person. */ own?: string[]; run: (change: Change) => Promise<Values>};
export type Command = {requestId: string; operation: string; data: Values; expectedVersion: number | null};
export type CommandResult = {requestId: string; operation: string; record: Values; replayed: boolean};

/* ---------- Checks on the input. An undefined field fails unless its check allows it. ---------- */

const must = (test: (value: unknown) => boolean): Parse => (value, field) => {
  if (!test(value)) throw invalid(field);
  return value;
};
const orNull = (parse: Parse): Parse => (value, field) => value === null ? null : parse(value, field);
const optional = (parse: Parse): Parse => (value, field) => value === undefined ? undefined : parse(value, field);
const uuid = must(isUuid), currency = must(isCurrency), day = must(isDate), month = must(isMonth), flag = must(value => typeof value === 'boolean');
// Amounts are in the currency's smallest unit, so a yen amount has no decimals. The limit is the database's own.
const MAX_AMOUNT = 999_999_999_999;
const integer = (least: number): Parse => must(value => Number.isSafeInteger(value) && Number(value) >= least && Number(value) <= MAX_AMOUNT);
// Characters nobody can see would let two names look the same. They are only right inside an emoji, so those are taken out first.
const EMOJI = /\p{RGI_Emoji}/gv, INVISIBLE = /[\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]/u;
/** `tidy` puts right what a person cannot see or did not mean. `allowed` is taken out before the check for characters nobody sees. */
const text = (max: number, tidy = (value: string) => value, allowed = ''): Parse => (value, field) => {
  const clean = typeof value === 'string' && value.isWellFormed() ? tidy(value.normalize('NFC')).trim() : '';
  if (!clean || [...clean].length > max || INVISIBLE.test((allowed ? clean.replaceAll(allowed, '') : clean).replace(EMOJI, ''))) throw invalid(field);
  return clean;
};
/** Several lines, with one kind of break, nothing after the end of a line and never more than one empty line. */
const note = orNull(text(200, value => value.replace(/\r\n?/g, '\n').replace(/\p{Zs}+\n/gu, '\n').replace(/\n{3,}/g, '\n\n'), '\n'));
const merchant = optional(orNull(text(60, value => value.replace(/\p{Zs}+/gu, ' '))));
const oneOf = (...values: string[]): Parse => must(value => values.includes(value as string));

function onlyFields(value: unknown, allowed: string[], field: string): Values {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid(field);
  const unknown = Object.keys(value).find(key => !allowed.includes(key));
  if (unknown !== undefined) throw invalid(field);
  return value as Values;
}
/** An object with these fields and no other. They are in this order, whatever order they came in. */
function readFields(value: unknown, fields: Record<string, Parse>, field: string): Values {
  const raw = onlyFields(value, Object.keys(fields), field);
  return Object.fromEntries(Object.entries(fields).map(([name, parse]) => [name, parse(raw[name], name)]));
}
const isVersion = (value: unknown): boolean => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 2_147_483_646;
const MANY = 100;
/** Several pieces of work, none of them twice, each at the version the person was looking at. */
const manyWorks = (fields: Record<string, Parse> = {}): Parse => (value, field) => {
  if (!Array.isArray(value) || !value.length || value.length > MANY) throw invalid(field);
  const works = value.map(item => readFields(item, {workId: uuid, version: must(isVersion), ...fields}, field));
  if (new Set(works.map(({workId}) => workId)).size !== works.length) throw invalid(field);
  return works;
};

/* ---------- The operations ---------- */

/** `kept` says which rows a person may be told about when a change fails, where they can read more than that. */
type Table = {name: string; id: string; columns: string; kept?: string};
const USERS: Table = {name: 'app.users', id: 'user_id', columns: `${USER_COLUMNS}, ${DEFAULT_ACCOUNT}`, kept: 'user_id = app.writer()'};
const ACCOUNTS: Table = {name: 'app.accounts', id: 'account_id', columns: ACCOUNT_COLUMNS, kept: '(owner_user_id = app.writer() OR app.super_writer())'};
const CATEGORIES: Table = {name: 'app.categories', id: 'category_id', columns: CATEGORY_COLUMNS};
const RATES: Table = {name: 'app.fx_rates', id: 'rate_id', columns: RATE_COLUMNS};
const BUDGETS: Table = {name: 'app.budgets', id: 'budget_id', columns: BUDGET_COLUMNS};
const TRANSACTIONS: Table = {name: 'app.transactions', id: 'transaction_id', columns: TRANSACTION_COLUMNS};
const WORK: Table = {name: 'app.work_entries', id: 'work_id', columns: WORK_COLUMNS};

const find = async (client: Client, table: Table, id: unknown): Promise<Values | undefined> =>
  (await client.query(`SELECT ${table.columns} FROM ${table.name} WHERE ${table.id} = $1 AND ${table.kept ?? 'true'}`, [id])).rows[0];
/** Applies the change only to the version the person was looking at. `set` is fixed SQL; its values start at $3. */
async function update({client, expectedVersion}: Change, table: Table, id: unknown, set: string, values: unknown[] = []): Promise<Values> {
  const {rows: [changed]} = await client.query(`UPDATE ${table.name} SET version = version + 1, ${set} WHERE ${table.id} = $1 AND version = $2 RETURNING ${table.columns}`, [id, expectedVersion, ...values]);
  if (changed) return changed;
  const current = await find(client, table, id);
  throw current ? new Refusal(409, 'version_conflict', {current}) : new Refusal(404, 'not_found');
}
/** Archives a row, or brings one back: only the time in `column` changes. */
const putAway = (table: Table, idField: string): Operation => ({
  fields: {[idField]: uuid},
  run: change => update(change, table, change.data[idField], 'archived_at = coalesce(archived_at, now()), updated_by = $3', [change.by]),
});
const bringBack = (table: Table, idField: string, column = 'archived_at'): Operation => ({
  fields: {[idField]: uuid},
  run: change => update(change, table, change.data[idField], `${column} = NULL, updated_by = $3`, [change.by]),
});
/** Empty for none. A website that knows of no logos does not send it, and then the logo stays as it is. */
const logo = optional(must(value => value === '' || isLogo(value)));
const accountDetails = {name: text(60), accountType: oneOf('cash', 'bank', 'card', 'loan', 'other', 'gold'), logo};
const categoryName = orNull(text(40));
/** Empty for none. A screen that knows of no icons does not send it, and then the icon stays as it is. */
const icon = optional(oneOf('', ...ICONS));
/** Rates and budgets are in whole baht, but still counted in satang like every amount. */
const wholeBaht = must(value => Number.isSafeInteger(value) && Number(value) >= 100 && Number(value) <= MAX_AMOUNT && Number(value) % 100 === 0);
const rateAmounts = {currencyAmount: integer(1), bahtAmount: wholeBaht};
const categoryIds = must(value => Array.isArray(value) && value.length <= 500 && value.every(isUuid) && new Set(value).size === value.length);
/** Null for no budget from that month on. */
const budgetAmount = orNull(wholeBaht);
const rateDay = must(isRateDay);
const needsName = ({nameEn, nameTh}: Values) => {if ((nameEn ?? null) === null && (nameTh ?? null) === null) throw invalid('nameEn')};

/* ---------- Transactions. The database checks that the amounts, accounts and category agree, and the rules for gold; see V2 and V9. ---------- */

const spendingFields = ['categoryId', 'originalCurrency', 'originalAmount', 'accountAmount', 'bahtAmount', 'isEstimate'];
const FIELDS_BY_KIND: Record<string, string[]> = {
  expense: spendingFields, refund: spendingFields, income: spendingFields,
  transfer: ['toAccountId', 'accountAmount', 'toAmount', 'isEstimate'],
  opening: ['accountAmount'], adjustment: ['accountAmount'],
};
const transactionDetails = {
  occurredOn: day, accountId: uuid, note,
  categoryId: optional(uuid), originalCurrency: optional(currency), originalAmount: optional(integer(1)), accountAmount: optional(integer(-MAX_AMOUNT)), bahtAmount: optional(integer(0)),
  isEstimate: optional(flag), toAccountId: optional(uuid), toAmount: optional(integer(1)), merchant, /** What one baht of gold cost, where it is bought or sold. */ goldPrice: optional(integer(1)),
};
type Entry = {accountId: string; amount: number};
/** An account that a transfer goes to, and whose it is. */
type Target = {ownerUserId: string; open: boolean};

/** The kind decides which fields must be there; any other field is refused. Only an opening and a correction carry a sign. */
function checkFields(kind: string, data: Values, wanted = FIELDS_BY_KIND[kind]): void {
  // An opening can say what was paid for it: that of a gold account does.
  const wrong = [...spendingFields, 'toAccountId', 'toAmount', 'targetBalance'].find(field => (data[field] !== undefined) !== wanted.includes(field) && !(kind === 'opening' && field === 'bahtAmount'));
  if (wrong) throw invalid(wrong);
  if (data.goldPrice !== undefined && kind !== 'transfer') throw invalid('goldPrice');
  if (data.merchant !== undefined && !wanted.includes('categoryId')) throw invalid('merchant');
  if (data.accountAmount === 0 || (Number(data.accountAmount) < 0 && kind !== 'opening' && kind !== 'adjustment')) throw invalid('accountAmount');
  if (data.toAccountId === data.accountId) throw invalid('toAccountId');
}
function linesOf(kind: string, data: Values): Entry[] {
  const amount = Number(data.accountAmount) * (kind === 'expense' || kind === 'transfer' ? -1 : 1);
  const first = {accountId: data.accountId as string, amount};
  return kind === 'transfer' ? [first, {accountId: data.toAccountId as string, amount: Number(data.toAmount)}] : [first];
}
/**
 * Everything that changes a balance holds its accounts until it is saved, so nothing slips in between reading a balance
 * and correcting it. The order is always the same, first the transaction and then its accounts, so two devices never wait
 * for each other. The next statement sees what the previous holder saved. The first line must be in one of the person's own
 * accounts: any other is answered like one that does not exist. Archiving at the same moment does no harm, because an
 * archived account only disappears from the choices.
 */
async function holdAccounts(client: Client, entries: Entry[]): Promise<void> {
  const {rows: [{held}]} = await client.query('SELECT app.hold_accounts($1::uuid[]) AS held', [entries.map(entry => entry.accountId)]);
  if (!held) throw new Refusal(404, 'not_found', {field: 'accountId'});
}
/** Whose account a transfer goes to, from the account itself. A closed one of another person is not offered, so it is refused like one that does not exist. */
async function findTarget(client: Client, user: User, toAccountId: unknown): Promise<Target | undefined> {
  const {rows: [target]} = await client.query('SELECT owner_user_id AS "ownerUserId", archived_at IS NULL AND active AND currency <> $2 AS open FROM app.accounts JOIN app.users ON user_id = owner_user_id WHERE account_id = $1', [toAccountId, GOLD]);
  return target && (target.open || target.ownerUserId === user.userId) ? target : undefined;
}
/** Only the person who entered a transaction changes it. Whoever received the transfer can see it, and is told no more than that it is not theirs. */
async function mustBeOwn(client: Client, user: User, transactionId: unknown): Promise<void> {
  const {rows: [found]} = await client.query('SELECT owner_user_id AS owner FROM app.transactions WHERE transaction_id = $1', [transactionId]);
  if (!found) throw new Refusal(404, 'not_found');
  if (found.owner !== user.userId) throw new Refusal(403, 'not_yours');
}
const parentValues = ({occurredOn, categoryId, originalCurrency, originalAmount, bahtAmount, isEstimate = false, note}: Values) => [occurredOn, categoryId, originalCurrency, originalAmount, bahtAmount, isEstimate, note];

async function createTransaction({client, user, by, data}: Change): Promise<Values> {
  const kind = data.kind as string, correcting = kind === 'adjustment';
  checkFields(kind, data, correcting ? ['targetBalance'] : undefined);
  const target = kind === 'transfer' ? await findTarget(client, user, data.toAccountId) : undefined;
  if (kind === 'transfer' && !target) throw invalid('toAccountId');
  const receiver = target?.ownerUserId ?? user.userId;
  await client.query('INSERT INTO app.transactions (transaction_id, kind, owner_user_id, created_by, updated_by, counterparty_user_id, occurred_on, category_id, original_currency, original_amount, baht_amount, is_estimate, note, merchant, gold_price) VALUES ($1, $2, $3, $13, $13, nullif($4::uuid, $3::uuid), $5, $6, $7, $8, $9, $10, $11, $12, $14)',
    [data.transactionId, kind, user.userId, receiver, ...parentValues(data), data.merchant, by, data.goldPrice]);
  const lines = linesOf(kind, data);
  await holdAccounts(client, lines);
  if (correcting) {
    const {rows: [{balance}]} = await client.query('SELECT coalesce((SELECT balance FROM app.account_balances WHERE account_id = $1), 0) AS balance', [data.accountId]);
    const difference = Number(data.targetBalance) - balance;
    if (difference === 0) throw new Refusal(409, 'no_change');
    if (Math.abs(difference) > MAX_AMOUNT) throw invalid('targetBalance');
    lines[0].amount = difference;
  }
  for (const [index, line] of lines.entries()) await client.query('INSERT INTO app.entries (transaction_id, line_no, account_id, amount, transaction_owner_user_id, owner_user_id) VALUES ($1, $2, $3, $4, $5, $6)', [data.transactionId, index + 1, line.accountId, line.amount, user.userId, index ? receiver : user.userId]);
  return await find(client, TRANSACTIONS, data.transactionId) as Values;
}
/** The person's own transaction at the version they were looking at, held until the change is saved. A deleted one is not changed. */
async function openForChange({client, user, data, expectedVersion}: Change): Promise<Values> {
  await mustBeOwn(client, user, data.transactionId);
  // Held first and read second, so the entries belong to the version that is read.
  await client.query('SELECT 1 FROM app.transactions WHERE transaction_id = $1 FOR NO KEY UPDATE', [data.transactionId]);
  const current = await find(client, TRANSACTIONS, data.transactionId) as Values;
  if (current.version !== expectedVersion) throw new Refusal(409, 'version_conflict', {current});
  if (current.voidedAt) throw new Refusal(409, 'voided', {current});
  return current;
}
async function updateTransaction(change: Change): Promise<Values> {
  const {client, user, data} = change, current = await openForChange(change);
  const kind = current.kind as string;
  checkFields(kind, data);
  const lines = linesOf(kind, data), before = current.entries as Entry[];
  // Another account to send to has to be the same person's, who has seen the transfer. The one it went to may be closed by now.
  if (kind === 'transfer' && before[1].accountId !== data.toAccountId
    && (await findTarget(client, user, data.toAccountId))?.ownerUserId !== (current.counterpartyUserId ?? user.userId)) throw invalid('toAccountId');
  await holdAccounts(client, [...lines, ...before]);
  // A screen that knows of no merchants does not send it, and then it stays.
  await update(change, TRANSACTIONS, data.transactionId, 'updated_by = $3, occurred_on = $4, category_id = $5, original_currency = $6, original_amount = $7, baht_amount = $8, is_estimate = $9, note = $10, merchant = $11, gold_price = $12', [change.by, ...parentValues(data), data.merchant === undefined ? current.merchant : data.merchant, data.goldPrice]);
  for (const [index, line] of lines.entries()) await client.query('UPDATE app.entries SET account_id = $3, amount = $4 WHERE transaction_id = $1 AND line_no = $2 AND (account_id, amount) IS DISTINCT FROM ($3::uuid, $4::bigint)', [data.transactionId, index + 1, line.accountId, line.amount]);
  return await find(client, TRANSACTIONS, data.transactionId) as Values;
}
/**
 * Says that an estimated amount is right, or takes that back. No amount is sent, so an old screen cannot put one back, and
 * no account is held, because no balance changes. Which transactions can be an estimate is for the database to say.
 */
async function confirmTransaction(change: Change): Promise<Values> {
  await openForChange(change);
  await update(change, TRANSACTIONS, change.data.transactionId, 'is_estimate = $3, updated_by = $4', [!change.data.confirmed, change.by]);
  return await find(change.client, TRANSACTIONS, change.data.transactionId) as Values;
}
/** A rate, held until the change is saved, so that nobody else removes it in between. */
async function holdRate({client, data}: Change): Promise<Values> {
  await client.query('SELECT 1 FROM app.fx_rates WHERE rate_id = $1 FOR NO KEY UPDATE', [data.rateId]);
  const current = await find(client, RATES, data.rateId);
  if (!current) throw new Refusal(404, 'not_found');
  return current;
}
const setVoided = (set: string): Operation => ({
  fields: {transactionId: uuid},
  run: async change => {
    await mustBeOwn(change.client, change.user, change.data.transactionId);
    const changed = await update(change, TRANSACTIONS, change.data.transactionId, `${set}, updated_by = $3`, [change.by]);
    await holdAccounts(change.client, changed.entries as Entry[]);
    // The work that it pays follows only once it is changed, so its version is read after that.
    return await find(change.client, TRANSACTIONS, change.data.transactionId) as Values;
  },
});

/* ---------- Work. Once paid it has an income transaction with its own id, for as long as it lives; see V7. ---------- */

const workDetails = {categoryId: uuid, workedOn: rateDay, accountId: uuid, originalCurrency: currency, originalAmount: integer(1), note};
/** What the account gets, and the value in baht. They are only there with the payment. */
const paidAmounts = {accountAmount: optional(integer(1)), bahtAmount: optional(integer(0))};
/** With the payment, while there is one. */
async function findWork(client: Client, workId: unknown): Promise<Values | undefined> {
  const work = await find(client, WORK, workId);
  return work && {...work, transaction: work.paidOn === null ? null : await find(client, TRANSACTIONS, workId)};
}
/** Holds work until the change is saved. The payments are held before it, because whoever changes a payment comes to its work after that, too. */
async function holdWork(client: Client, workIds: unknown[]): Promise<void> {
  await client.query('SELECT 1 FROM app.transactions WHERE transaction_id = ANY($1::uuid[]) AND owner_user_id = app.writer() ORDER BY transaction_id FOR NO KEY UPDATE', [workIds]);
  await client.query('SELECT 1 FROM app.work_entries WHERE work_id = ANY($1::uuid[]) ORDER BY work_id FOR NO KEY UPDATE', [workIds]);
}
/** The person's work, once it is held, at the version they were looking at. */
async function currentWork({client, data: {workId}, expectedVersion}: Change, deletedToo = false): Promise<Values & {transaction: Values | null}> {
  const current = await findWork(client, workId) as Values & {transaction: Values | null} | undefined;
  if (!current) throw new Refusal(404, 'not_found');
  if (current.version !== expectedVersion) throw new Refusal(409, 'version_conflict', {current});
  if (current.voidedAt && !deletedToo) throw new Refusal(409, 'voided', {current});
  return current;
}
async function openWork(change: Change, deletedToo = false): Promise<Values & {transaction: Values | null}> {
  await holdWork(change.client, [change.data.workId]);
  return currentWork(change, deletedToo);
}
/**
 * Does the same with several pieces of work, all or none. Everything is held first, each kind in a fixed order, so that two
 * requests about the same work or accounts never wait for each other. Nothing is held for one that is not as it was: its
 * payment may have come after that.
 */
async function withEach(change: Change, operation: string, more: Values = {}): Promise<Values> {
  const {client} = change, steps = (change.data.works as Values[]).map(({version, ...data}): Change => ({...change, data: {...data, ...more}, expectedVersion: version as number})), workIds = steps.map(({data}) => data.workId), works: Values[] = [];
  await holdWork(client, workIds);
  for (const step of steps) await currentWork(step);
  const {rows: before} = await client.query('SELECT DISTINCT account_id AS "accountId" FROM app.entries WHERE transaction_id = ANY($1::uuid[])', [workIds]), accounts = [...(more.accountId ? [more] : []), ...before] as Entry[];
  if (accounts.length) await holdAccounts(client, accounts);
  for (const step of steps) works.push(await WORK_OPERATIONS[operation].run(step));
  return {works};
}
/** Changes the work itself. That comes before its payment, which moves the version once more. */
const setWork = ({client, by, data}: Change, set: string, values: unknown[] = []) => client.query(`UPDATE app.work_entries SET version = version + 1, updated_by = $2, ${set} WHERE work_id = $1`, [data.workId, by, ...values]);
/** Deletes the payment, or brings it back as it was. */
async function setPayment({client, by, data}: Change, set: string): Promise<void> {
  await client.query(`UPDATE app.transactions SET version = version + 1, updated_by = $2, ${set} WHERE transaction_id = $1`, [data.workId, by]);
  await holdAccounts(client, (await client.query('SELECT account_id AS "accountId" FROM app.entries WHERE transaction_id = $1', [data.workId])).rows);
}
/** The payment of this work with everything in it. `paid` are all fields of an income. */
async function savePayment({client, by}: Change, paid: Values): Promise<void> {
  checkFields('income', paid);
  const [line] = linesOf('income', paid), {rows: before} = await client.query('SELECT account_id AS "accountId" FROM app.entries WHERE transaction_id = $1', [paid.transactionId]);
  await holdAccounts(client, [line, ...before]);
  await client.query(`UPDATE app.transactions SET version = version + 1, voided_at = NULL, updated_by = $2, occurred_on = $3, category_id = $4, original_currency = $5, original_amount = $6, baht_amount = $7, is_estimate = $8, note = $9 WHERE transaction_id = $1`, [paid.transactionId, by, ...parentValues(paid)]);
  await client.query('UPDATE app.entries SET account_id = $2, amount = $3 WHERE transaction_id = $1 AND (account_id, amount) IS DISTINCT FROM ($2::uuid, $3::bigint)', [paid.transactionId, line.accountId, line.amount]);
}
/** The fields of the payment: what the work brings, where it went and when. */
const paymentOf = (work: Values, {accountId, accountAmount, bahtAmount}: Values, occurredOn: unknown): Values => ({
  transactionId: work.workId, kind: 'income', occurredOn, accountId, note: work.note, categoryId: work.categoryId, originalCurrency: work.originalCurrency, originalAmount: work.originalAmount, accountAmount, bahtAmount, isEstimate: false,
});
/** Which fields belong to a payment that is there, or is not. */
function checkPayment(data: Values, fields: string[], paid: boolean): void {
  const wrong = fields.find(field => (data[field] !== undefined) !== paid);
  if (wrong) throw invalid(wrong);
}
const readWork = async ({client, data}: Change) => await findWork(client, data.workId) as Values;

const WORK_OPERATIONS: Record<string, Operation> = {
  'work.create': {
    fields: {workId: uuid, ...workDetails, paid: flag, ...paidAmounts}, creates: true,
    run: async change => {
      const {client, user, by, data} = change;
      checkPayment(data, ['accountAmount', 'bahtAmount'], data.paid === true);
      // Money for work that is paid already came on the day of the work.
      if (data.paid) await createTransaction({...change, data: paymentOf(data, data, data.workedOn)});
      await client.query('INSERT INTO app.work_entries (work_id, owner_user_id, worked_on, category_id, account_id, original_currency, original_amount, note, transaction_id, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)',
        [data.workId, user.userId, data.workedOn, data.categoryId, data.accountId, data.originalCurrency, data.originalAmount, data.note, data.paid ? data.workId : null, by]);
      return readWork(change);
    },
  },
  'work.update': {
    fields: {workId: uuid, ...workDetails, paidOn: optional(rateDay), ...paidAmounts},
    run: async change => {
      const {data} = change, {transaction} = await openWork(change);
      checkPayment(data, ['paidOn', 'accountAmount', 'bahtAmount'], transaction !== null);
      await setWork(change, 'worked_on = $3, category_id = $4, account_id = $5, original_currency = $6, original_amount = $7, note = $8', [data.workedOn, data.categoryId, data.accountId, data.originalCurrency, data.originalAmount, data.note]);
      if (transaction) await savePayment(change, paymentOf(data, data, data.paidOn));
      return readWork(change);
    },
  },
  'work.pay': {
    fields: {workId: uuid, paidOn: rateDay, accountId: uuid, accountAmount: integer(1), bahtAmount: integer(0)},
    run: async change => {
      const {client, data} = change, current = await openWork(change), payment = paymentOf(current, data, data.paidOn);
      if (current.transaction) throw new Refusal(409, 'already_paid', {current});
      // One that was paid before gets the same payment back, so that no second one can ever be there.
      const {rows: [{before}]} = await client.query('SELECT transaction_id IS NOT NULL AS before FROM app.work_entries WHERE work_id = $1', [data.workId]);
      if (!before) await createTransaction({...change, data: payment});
      await setWork(change, 'account_id = $3, transaction_id = work_id', [data.accountId]);
      if (before) await savePayment(change, payment);
      return readWork(change);
    },
  },
  'work.unpay': {
    fields: {workId: uuid},
    run: async change => {
      const current = await openWork(change);
      if (!current.transaction) throw new Refusal(409, 'not_paid', {current});
      await setWork(change, 'account_id = $3', [current.accountId]);
      await setPayment(change, 'voided_at = now()');
      return readWork(change);
    },
  },
  // Money that came in one sum for several of them. Each has its own payment, as if it had come alone.
  'work.pay_all': {
    fields: {paidOn: rateDay, accountId: uuid, works: manyWorks({accountAmount: integer(1), bahtAmount: integer(0)})}, creates: true,
    run: change => withEach(change, 'work.pay', {paidOn: change.data.paidOn, accountId: change.data.accountId}),
  },
  'work.unpay_all': {fields: {works: manyWorks()}, creates: true, run: change => withEach(change, 'work.unpay')},
  'work.void': {
    fields: {workId: uuid},
    run: async change => {
      const {transaction} = await openWork(change);
      await setWork(change, 'voided_at = now()');
      if (transaction) await setPayment(change, 'voided_at = now()');
      return readWork(change);
    },
  },
  'work.restore': {
    fields: {workId: uuid},
    run: async change => {
      const {client, data} = change;
      await openWork(change, true);
      // Deleted in one go, they come back in one go. A payment that was gone before that stays so.
      const {rowCount: together} = await client.query('SELECT 1 FROM app.work_entries w JOIN app.transactions t ON t.transaction_id = w.transaction_id WHERE w.work_id = $1 AND t.voided_at = w.voided_at', [data.workId]);
      await setWork(change, 'voided_at = NULL');
      if (together) await setPayment(change, 'voided_at = NULL');
      return readWork(change);
    },
  },
};

const OPERATIONS = new Map<string, Operation>(Object.entries<Operation>({
  ...WORK_OPERATIONS,
  'settings.update': {
    // Null for no default account.
    fields: {defaultCurrency: optional(currency), language: optional(oneOf('en', 'th')), defaultAccountId: optional(orNull(uuid))}, own: ['language'],
    run: async change => {
      const {client, data: {defaultCurrency, language, defaultAccountId}} = change;
      if (defaultCurrency === undefined && language === undefined && defaultAccountId === undefined) throw invalid('data');
      if (defaultAccountId && !(await client.query('SELECT 1 FROM app.accounts WHERE account_id = $1 AND owner_user_id = app.writer() AND archived_at IS NULL AND currency <> $2', [defaultAccountId, GOLD])).rowCount) throw invalid('defaultAccountId');
      return update(change, change.by === change.user.userId ? USERS : {...USERS, columns: VIEWED_COLUMNS}, change.user.userId, 'default_currency = coalesce($3, default_currency), language = coalesce($4, language), default_account_id = CASE WHEN $5 THEN $6::uuid ELSE default_account_id END',
        [defaultCurrency, language, defaultAccountId !== undefined, defaultAccountId]);
    },
  },
  'account.create': {
    fields: {accountId: uuid, ...accountDetails, currency, ownerUserId: optional(uuid)}, own: ['ownerUserId'], creates: true,
    run: async ({client, user, by, data}) => {
      const {rows: [added]} = await client.query(`INSERT INTO app.accounts (account_id, name, account_type, currency, logo, owner_user_id, created_by, updated_by) SELECT $1, $2, $3, $4, coalesce($7, ''), user_id, $5, $5 FROM app.users WHERE user_id = $6 AND active AND (user_id = app.writer() OR app.super_writer()) RETURNING ${ACCOUNT_COLUMNS}`,
        [data.accountId, data.name, data.accountType, data.currency, by, data.ownerUserId ?? user.userId, data.logo]);
      // Only a super user adds one for somebody else.
      if (!added) throw user.isSuper ? invalid('ownerUserId') : new Refusal(404, 'not_found');
      return added;
    },
  },
  // The person and the currency are not sent: they never change, used or not.
  'account.update': {
    fields: {accountId: uuid, ...accountDetails},
    run: change => update(change, ACCOUNTS, change.data.accountId, 'name = $3, account_type = $4, logo = coalesce($5, logo), updated_by = $6', [change.data.name, change.data.accountType, change.data.logo, change.by]),
  },
  'account.archive': putAway(ACCOUNTS, 'accountId'),
  'account.restore': bringBack(ACCOUNTS, 'accountId'),
  'category.create': {
    // Only an income category can be one for work, and it stays what it is. An app that knows of no work does not say so.
    fields: {categoryId: uuid, kind: oneOf('income', 'expense'), nameEn: optional(categoryName), nameTh: optional(categoryName), icon, work: optional(flag)}, creates: true,
    run: async ({client, by, data}) => {
      needsName(data);
      return (await client.query(`INSERT INTO app.categories (category_id, kind, name_en, name_th, icon, work, created_by, updated_by) VALUES ($1, $2, $3, $4, coalesce($5, ''), coalesce($7, false), $6, $6) RETURNING ${CATEGORY_COLUMNS}`,
        [data.categoryId, data.kind, data.nameEn, data.nameTh, data.icon, by, data.work])).rows[0];
    },
  },
  // Both names are always sent (null clears one), so leaving one out can never erase it by accident.
  'category.update': {
    fields: {categoryId: uuid, nameEn: categoryName, nameTh: categoryName, icon},
    run: change => {
      needsName(change.data);
      return update(change, CATEGORIES, change.data.categoryId, 'name_en = $3, name_th = $4, icon = coalesce($5, icon), updated_by = $6', [change.data.nameEn, change.data.nameTh, change.data.icon, change.by]);
    },
  },
  'category.archive': putAway(CATEGORIES, 'categoryId'),
  'category.restore': bringBack(CATEGORIES, 'categoryId'),
  // The whole list of a kind each time, and the last one counts: it is a preference, so no version is asked for.
  'categoryOrder.set': {
    fields: {kind: oneOf('income', 'expense'), categoryIds}, creates: true,
    run: async ({client, user, data}) => (await client.query(`INSERT INTO app.category_orders (owner_user_id, kind, category_ids) VALUES ($1, $2, $3)
      ON CONFLICT (owner_user_id, kind) DO UPDATE SET category_ids = excluded.category_ids, version = category_orders.version + 1 RETURNING kind, category_ids AS "categoryIds", version`, [user.userId, data.kind, data.categoryIds])).rows[0],
  },
  // A budget is always the person's own. Its category and month are not sent with a change: they never change.
  'budget.create': {
    fields: {budgetId: uuid, categoryId: uuid, month, amount: budgetAmount}, creates: true,
    run: async ({client, user, by, data}) => (await client.query(`INSERT INTO app.budgets (budget_id, owner_user_id, category_id, starts_on, amount, updated_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${BUDGET_COLUMNS}`,
      [data.budgetId, user.userId, data.categoryId, `${data.month}-01`, data.amount, by])).rows[0],
  },
  'budget.update': {
    fields: {budgetId: uuid, amount: budgetAmount},
    run: change => update(change, BUDGETS, change.data.budgetId, 'amount = $3, updated_by = $4', [change.data.amount, change.by]),
  },
  // Rates belong to everybody. The currency and the day are not sent with a correction: they never change. Corrected, a rate
  // from the bank is one that a person typed.
  'rate.create': {
    fields: {rateId: uuid, currency, rateOn: rateDay, ...rateAmounts}, creates: true,
    run: async ({client, by, data}) => (await client.query(`INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING ${RATE_COLUMNS}`,
      [data.rateId, data.currency, data.rateOn, data.currencyAmount, data.bahtAmount, by])).rows[0],
  },
  'rate.update': {
    fields: {rateId: uuid, ...rateAmounts},
    run: async change => {
      // Nobody sees a removed rate, so its correction must not look saved.
      const current = await holdRate(change);
      if (current.removedAt) throw new Refusal(409, 'rate_removed', {current});
      return update(change, RATES, change.data.rateId, 'currency_amount = $3, baht_amount = $4, selling_amount = NULL, source = NULL, updated_by = $5', [change.data.currencyAmount, change.data.bahtAmount, change.by]);
    },
  },
  'rate.remove': {
    fields: {rateId: uuid},
    run: async change => {
      const current = await holdRate(change);
      return current.removedAt ? current : update(change, RATES, change.data.rateId, 'removed_at = now(), updated_by = $3', [change.by]);
    },
  },
  'rate.restore': bringBack(RATES, 'rateId', 'removed_at'),
  'transaction.create': {fields: {transactionId: uuid, kind: oneOf(...Object.keys(FIELDS_BY_KIND)), ...transactionDetails, targetBalance: optional(integer(-MAX_AMOUNT))}, creates: true, run: createTransaction},
  // The kind is not sent: it never changes.
  'transaction.update': {fields: {transactionId: uuid, ...transactionDetails}, run: updateTransaction},
  'transaction.confirm': {fields: {transactionId: uuid, confirmed: flag}, run: confirmTransaction},
  'transaction.void': setVoided('voided_at = coalesce(voided_at, now())'),
  'transaction.restore': setVoided('voided_at = NULL'),
}));

/* ---------- Running a command ---------- */

export function parseCommand(body: unknown): Command {
  const input = onlyFields(body, ['requestId', 'operation', 'data', 'expectedVersion'], 'body');
  const requestId = uuid(input.requestId, 'requestId') as string;
  const operation = typeof input.operation === 'string' ? OPERATIONS.get(input.operation) : undefined;
  if (!operation) throw invalid('operation');
  const {expectedVersion = null} = input;
  if (operation.creates ? expectedVersion !== null : !isVersion(expectedVersion)) throw invalid('expectedVersion');
  return {requestId, operation: input.operation as string, data: readFields(input.data, operation.fields, 'data'), expectedVersion: expectedVersion as number | null};
}

/** What a broken database rule means to the caller, by constraint name. */
const CONSTRAINTS = new Map<string, () => Refusal>(Object.entries({
  accounts_live_name_key: () => new Refusal(409, 'name_taken', {field: 'name'}),
  categories_live_name_en_key: () => new Refusal(409, 'name_taken', {field: 'nameEn'}),
  categories_live_name_th_key: () => new Refusal(409, 'name_taken', {field: 'nameTh'}),
  accounts_pkey: () => invalid('accountId'),
  categories_pkey: () => invalid('categoryId'),
  accounts_currency_fkey: () => invalid('currency'),
  // Gold is held in an account for gold, and nothing else is.
  accounts_gold_check: () => invalid('accountType'),
  categories_icon_check: () => invalid('icon'),
  categories_work_check: () => invalid('work'),
  budgets_month_key: () => new Refusal(409, 'budget_exists', {field: 'month'}),
  budgets_pkey: () => invalid('budgetId'),
  budgets_category_fkey: () => invalid('categoryId'),
  budgets_starts_on_check: () => invalid('month'),
  budgets_amount_check: () => invalid('amount'),
  fx_rates_live_key: () => new Refusal(409, 'rate_exists', {field: 'rateOn'}),
  fx_rates_pkey: () => invalid('rateId'),
  fx_rates_currency_check: () => invalid('currency'),
  fx_rates_currency_fkey: () => invalid('currency'),
  fx_rates_gold_check: () => invalid('currencyAmount'),
  users_default_currency_fkey: () => invalid('defaultCurrency'),
  users_gold_check: () => invalid('defaultCurrency'),
  users_default_account_fkey: () => invalid('defaultAccountId'),
  category_orders_size_check: () => invalid('categoryIds'),
  transactions_pkey: () => invalid('transactionId'),
  // checkFields comes first, so these three are only a safety net.
  transactions_shape: () => invalid('data'),
  transactions_estimate_kind: () => invalid('isEstimate'),
  transactions_merchant_check: () => invalid('merchant'),
  transactions_category_fkey: () => new Refusal(404, 'not_found', {field: 'categoryId'}),
  transactions_original_currency_fkey: () => invalid('originalCurrency'),
  transactions_gold_currency: () => invalid('originalCurrency'),
  // These are checked when the change is saved, by check_transaction in V9.
  transactions_gold: () => invalid('accountId'),
  transactions_gold_price: () => invalid('goldPrice'),
  transactions_gold_weight: () => new Refusal(409, 'not_enough_gold'),
  transactions_one_opening: () => new Refusal(409, 'opening_exists'),
  transactions_date: () => invalid('occurredOn'),
  transactions_entries: () => invalid('toAmount'),
  transactions_amounts: () => invalid('accountAmount'),
  transactions_baht_amount: () => invalid('bahtAmount'),
  transactions_estimate: () => invalid('isEstimate'),
  work_entries_pkey: () => invalid('workId'),
  work_entries_category_fkey: () => new Refusal(404, 'not_found', {field: 'categoryId'}),
  work_entries_account_fkey: () => new Refusal(404, 'not_found', {field: 'accountId'}),
  work_entries_currency_fkey: () => invalid('originalCurrency'),
  work_entries_gold_currency: () => invalid('originalCurrency'),
  work_entries_gold: () => invalid('accountId'),
  // A safety net: work and its payment always say the same. See check_work in V7.
  work_entries_agree: () => invalid('data'),
  work_entries_deleted_paid: () => invalid('data'),
  work_entries_income: () => invalid('data'),
  work_entries_transaction_kept: () => invalid('data'),
}));

/** The person that a super user works as. The database says who that is; anything it does not allow is a person who does not exist. */
async function actedFor(client: Client): Promise<User> {
  const {rows: [person]} = await client.query(`SELECT ${USER_COLUMNS} FROM app.users WHERE user_id = app.acting_for()`);
  if (!person) throw new Refusal(404, 'not_found');
  return person;
}
/**
 * Makes the change once. A repeated request id returns the first result; a refused change leaves nothing behind. With
 * `forId` a super user makes it as that person, and `known` hears that this is allowed.
 */
export async function runCommand(database: Database, caller: User, command: Command, forId?: string, known?: () => void): Promise<CommandResult> {
  const {requestId, operation, data, expectedVersion} = command, {run, own = []} = OPERATIONS.get(operation) as Operation, denied = own.find(field => data[field] !== undefined);
  if (forId && denied) throw invalid(denied);
  // parseCommand builds data in a fixed field order, so equal requests hash alike. The same request from the two people does not.
  const hash = createHash('sha256').update(JSON.stringify([operation, expectedVersion, data, ...(forId ? [caller.userId] : [])])).digest('hex');
  try {
    return await database.write(caller.userId, requestId, async client => {
      const user = forId ? await actedFor(client) : caller;
      known?.();
      // A parallel request with the same id waits here until the first one has finished.
      const {rowCount} = await client.query('INSERT INTO app.commands (request_id, owner_user_id, operation, payload_hash) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [requestId, user.userId, operation, hash]);
      if (!rowCount) {
        const {rows: [first]} = await client.query('SELECT payload_hash, response FROM app.commands WHERE request_id = $1', [requestId]);
        // The other person's request is not visible here.
        if (first?.payload_hash !== hash) throw new Refusal(409, 'request_id_reused');
        return {requestId, operation, record: first.response.record, replayed: true};
      }
      const record = await run({client, user, by: caller.userId, data, expectedVersion: expectedVersion ?? 0});
      const {rowCount: kept} = await client.query('UPDATE app.commands SET response = $2 WHERE request_id = $1', [requestId, JSON.stringify({record})]);
      // The super user lost the role while this was running.
      if (!kept) throw new Refusal(404, 'not_found');
      return {requestId, operation, record, replayed: false};
    }, forId);
  } catch (error) {
    const code = failureCode(error);
    // The same, at a moment when a row policy noticed it.
    if (forId && code === '42501') throw new Refusal(404, 'not_found');
    const refusal = code?.startsWith('23') ? CONSTRAINTS.get(String((error as {constraint?: unknown}).constraint)) : undefined;
    throw refusal ? refusal() : error;
  }
}
