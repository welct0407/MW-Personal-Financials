import {createHash} from 'node:crypto';
import {type Client, type Database, failureCode} from '../lib/database.ts';
import {invalid, Refusal} from '../lib/refusal.ts';
import {isCurrency, isDate, isMonth, isUuid} from './formats.ts';
import {ICONS} from './icons.ts';
import {USER_COLUMNS, type User} from './people.ts';
import {ACCOUNT_COLUMNS, BUDGET_COLUMNS, CATEGORY_COLUMNS, RATE_COLUMNS, TRANSACTION_COLUMNS} from './reads.ts';

type Values = Record<string, unknown>;
type Parse = (value: unknown, field: string) => unknown;
type Change = {client: Client; user: User; data: Values; expectedVersion: number};
type Operation = {fields: Record<string, Parse>; creates?: true; run: (change: Change) => Promise<Values>};
export type Command = {requestId: string; operation: string; data: Values; expectedVersion: number | null};
export type CommandResult = {requestId: string; operation: string; record: Values; replayed: boolean};

/* ---------- Checks on the input. An undefined field fails unless its check allows it. ---------- */

const must = (test: (value: unknown) => boolean): Parse => (value, field) => {
  if (!test(value)) throw invalid(field);
  return value;
};
const uuid = must(isUuid), currency = must(isCurrency), day = must(isDate), month = must(isMonth), flag = must(value => typeof value === 'boolean');
// Amounts are in the currency's smallest unit, so a yen amount has no decimals. The limit is the database's own.
const MAX_AMOUNT = 999_999_999_999;
const integer = (least: number): Parse => must(value => Number.isSafeInteger(value) && Number(value) >= least && Number(value) <= MAX_AMOUNT);
// Characters nobody can see would let two names look the same. They are only right inside an emoji, so those are taken out first.
const EMOJI = /\p{RGI_Emoji}/gv, INVISIBLE = /[\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]/u;
const text = (max: number): Parse => (value, field) => {
  const clean = typeof value === 'string' && value.isWellFormed() ? value.normalize('NFC').trim() : '';
  if (!clean || [...clean].length > max || INVISIBLE.test(clean.replace(EMOJI, ''))) throw invalid(field);
  return clean;
};
const oneOf = (...values: string[]): Parse => must(value => values.includes(value as string));
const orNull = (parse: Parse): Parse => (value, field) => value === null ? null : parse(value, field);
const optional = (parse: Parse): Parse => (value, field) => value === undefined ? undefined : parse(value, field);

function onlyFields(value: unknown, allowed: string[], field: string): Values {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid(field);
  const unknown = Object.keys(value).find(key => !allowed.includes(key));
  if (unknown !== undefined) throw invalid(field);
  return value as Values;
}

/* ---------- The operations ---------- */

/** `kept` says which rows a person may be told about when a change fails, where they can read more than that. */
type Table = {name: string; id: string; columns: string; kept?: string};
const USERS: Table = {name: 'app.users', id: 'user_id', columns: USER_COLUMNS};
const ACCOUNTS: Table = {name: 'app.accounts', id: 'account_id', columns: ACCOUNT_COLUMNS, kept: '(owner_user_id = app.writer() OR app.super_writer())'};
const CATEGORIES: Table = {name: 'app.categories', id: 'category_id', columns: CATEGORY_COLUMNS};
const RATES: Table = {name: 'app.fx_rates', id: 'rate_id', columns: RATE_COLUMNS};
const BUDGETS: Table = {name: 'app.budgets', id: 'budget_id', columns: BUDGET_COLUMNS};
const TRANSACTIONS: Table = {name: 'app.transactions', id: 'transaction_id', columns: TRANSACTION_COLUMNS};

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
  run: change => update(change, table, change.data[idField], 'archived_at = coalesce(archived_at, now()), updated_by = $3', [change.user.userId]),
});
const bringBack = (table: Table, idField: string, column = 'archived_at'): Operation => ({
  fields: {[idField]: uuid},
  run: change => update(change, table, change.data[idField], `${column} = NULL, updated_by = $3`, [change.user.userId]),
});
const accountDetails = {name: text(60), accountType: oneOf('cash', 'bank', 'card', 'loan', 'other')};
const categoryName = orNull(text(40));
/** Empty for none. A screen that knows of no icons does not send it, and then the icon stays as it is. */
const icon = optional(oneOf('', ...ICONS));
/** Rates and budgets are in whole baht, but still counted in satang like every amount. */
const wholeBaht = must(value => Number.isSafeInteger(value) && Number(value) >= 100 && Number(value) <= MAX_AMOUNT && Number(value) % 100 === 0);
const rateAmounts = {currencyAmount: integer(1), bahtAmount: wholeBaht};
/** Null for no budget from that month on. */
const budgetAmount = orNull(wholeBaht);
/** One day ahead of UTC covers every place where that day has already begun, as for a transaction. */
const rateDay = must(value => isDate(value) && value <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
const needsName = ({nameEn, nameTh}: Values) => {if ((nameEn ?? null) === null && (nameTh ?? null) === null) throw invalid('nameEn')};

/* ---------- Transactions. The database checks that the amounts, accounts and category agree; see V2. ---------- */

const spendingFields = ['categoryId', 'originalCurrency', 'originalAmount', 'accountAmount', 'bahtAmount', 'isEstimate'];
const FIELDS_BY_KIND: Record<string, string[]> = {
  expense: spendingFields, refund: spendingFields, income: spendingFields,
  transfer: ['toAccountId', 'accountAmount', 'toAmount', 'isEstimate'],
  opening: ['accountAmount'], adjustment: ['accountAmount'],
};
const transactionDetails = {
  occurredOn: day, accountId: uuid, note: orNull(text(200)),
  categoryId: optional(uuid), originalCurrency: optional(currency), originalAmount: optional(integer(1)), accountAmount: optional(integer(-MAX_AMOUNT)), bahtAmount: optional(integer(0)),
  isEstimate: optional(flag), toAccountId: optional(uuid), toAmount: optional(integer(1)),
};
type Entry = {accountId: string; amount: number};
/** An account that a transfer goes to, and whose it is. */
type Target = {ownerUserId: string; open: boolean};

/** The kind decides which fields must be there; any other field is refused. Only an opening and a correction carry a sign. */
function checkFields(kind: string, data: Values, wanted = FIELDS_BY_KIND[kind]): void {
  const wrong = [...spendingFields, 'toAccountId', 'toAmount', 'targetBalance'].find(field => (data[field] !== undefined) !== wanted.includes(field));
  if (wrong) throw invalid(wrong);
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
  const {rows: [target]} = await client.query('SELECT owner_user_id AS "ownerUserId", archived_at IS NULL AND active AS open FROM app.accounts JOIN app.users ON user_id = owner_user_id WHERE account_id = $1', [toAccountId]);
  return target && (target.open || target.ownerUserId === user.userId) ? target : undefined;
}
/** Only the person who entered a transaction changes it. Whoever received the transfer can see it, and is told no more than that it is not theirs. */
async function mustBeOwn(client: Client, user: User, transactionId: unknown): Promise<void> {
  const {rows: [found]} = await client.query('SELECT owner_user_id AS owner FROM app.transactions WHERE transaction_id = $1', [transactionId]);
  if (!found) throw new Refusal(404, 'not_found');
  if (found.owner !== user.userId) throw new Refusal(403, 'not_yours');
}
const parentValues = ({occurredOn, categoryId, originalCurrency, originalAmount, bahtAmount, isEstimate = false, note}: Values) => [occurredOn, categoryId, originalCurrency, originalAmount, bahtAmount, isEstimate, note];

async function createTransaction({client, user, data}: Change): Promise<Values> {
  const kind = data.kind as string, correcting = kind === 'adjustment';
  checkFields(kind, data, correcting ? ['targetBalance'] : undefined);
  const target = kind === 'transfer' ? await findTarget(client, user, data.toAccountId) : undefined;
  if (kind === 'transfer' && !target) throw invalid('toAccountId');
  const receiver = target?.ownerUserId ?? user.userId;
  await client.query('INSERT INTO app.transactions (transaction_id, kind, owner_user_id, created_by, updated_by, counterparty_user_id, occurred_on, category_id, original_currency, original_amount, baht_amount, is_estimate, note) VALUES ($1, $2, $3, $3, $3, nullif($4::uuid, $3::uuid), $5, $6, $7, $8, $9, $10, $11)',
    [data.transactionId, kind, user.userId, receiver, ...parentValues(data)]);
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
  await update(change, TRANSACTIONS, data.transactionId, 'updated_by = $3, occurred_on = $4, category_id = $5, original_currency = $6, original_amount = $7, baht_amount = $8, is_estimate = $9, note = $10', [user.userId, ...parentValues(data)]);
  for (const [index, line] of lines.entries()) await client.query('UPDATE app.entries SET account_id = $3, amount = $4 WHERE transaction_id = $1 AND line_no = $2 AND (account_id, amount) IS DISTINCT FROM ($3::uuid, $4::bigint)', [data.transactionId, index + 1, line.accountId, line.amount]);
  return await find(client, TRANSACTIONS, data.transactionId) as Values;
}
/**
 * Says that an estimated amount is right, or takes that back. No amount is sent, so an old screen cannot put one back, and
 * no account is held, because no balance changes. Which transactions can be an estimate is for the database to say.
 */
async function confirmTransaction(change: Change): Promise<Values> {
  await openForChange(change);
  return update(change, TRANSACTIONS, change.data.transactionId, 'is_estimate = $3, updated_by = $4', [!change.data.confirmed, change.user.userId]);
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
    const changed = await update(change, TRANSACTIONS, change.data.transactionId, `${set}, updated_by = $3`, [change.user.userId]);
    await holdAccounts(change.client, changed.entries as Entry[]);
    return changed;
  },
});

const OPERATIONS = new Map<string, Operation>(Object.entries<Operation>({
  'settings.update': {
    fields: {defaultCurrency: optional(currency), language: optional(oneOf('en', 'th'))},
    run: change => {
      const {defaultCurrency, language} = change.data;
      if (defaultCurrency === undefined && language === undefined) throw invalid('data');
      return update(change, USERS, change.user.userId, 'default_currency = coalesce($3, default_currency), language = coalesce($4, language)', [defaultCurrency, language]);
    },
  },
  'account.create': {
    fields: {accountId: uuid, ...accountDetails, currency, ownerUserId: optional(uuid)}, creates: true,
    run: async ({client, user, data}) => {
      const {rows: [added]} = await client.query(`INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) SELECT $1, $2, $3, $4, user_id, $5, $5 FROM app.users WHERE user_id = $6 AND active AND (user_id = app.writer() OR app.super_writer()) RETURNING ${ACCOUNT_COLUMNS}`,
        [data.accountId, data.name, data.accountType, data.currency, user.userId, data.ownerUserId ?? user.userId]);
      // Only a super user adds one for somebody else.
      if (!added) throw user.isSuper ? invalid('ownerUserId') : new Refusal(404, 'not_found');
      return added;
    },
  },
  // The person and the currency are not sent: they never change, used or not.
  'account.update': {
    fields: {accountId: uuid, ...accountDetails},
    run: change => update(change, ACCOUNTS, change.data.accountId, 'name = $3, account_type = $4, updated_by = $5', [change.data.name, change.data.accountType, change.user.userId]),
  },
  'account.archive': putAway(ACCOUNTS, 'accountId'),
  'account.restore': bringBack(ACCOUNTS, 'accountId'),
  'category.create': {
    fields: {categoryId: uuid, kind: oneOf('income', 'expense'), nameEn: optional(categoryName), nameTh: optional(categoryName), icon}, creates: true,
    run: async ({client, user, data}) => {
      needsName(data);
      return (await client.query(`INSERT INTO app.categories (category_id, kind, name_en, name_th, icon, created_by, updated_by) VALUES ($1, $2, $3, $4, coalesce($5, ''), $6, $6) RETURNING ${CATEGORY_COLUMNS}`,
        [data.categoryId, data.kind, data.nameEn, data.nameTh, data.icon, user.userId])).rows[0];
    },
  },
  // Both names are always sent (null clears one), so leaving one out can never erase it by accident.
  'category.update': {
    fields: {categoryId: uuid, nameEn: categoryName, nameTh: categoryName, icon},
    run: change => {
      needsName(change.data);
      return update(change, CATEGORIES, change.data.categoryId, 'name_en = $3, name_th = $4, icon = coalesce($5, icon), updated_by = $6', [change.data.nameEn, change.data.nameTh, change.data.icon, change.user.userId]);
    },
  },
  'category.archive': putAway(CATEGORIES, 'categoryId'),
  'category.restore': bringBack(CATEGORIES, 'categoryId'),
  // A budget is always the person's own. Its category and month are not sent with a change: they never change.
  'budget.create': {
    fields: {budgetId: uuid, categoryId: uuid, month, amount: budgetAmount}, creates: true,
    run: async ({client, user, data}) => (await client.query(`INSERT INTO app.budgets (budget_id, owner_user_id, category_id, starts_on, amount) VALUES ($1, $2, $3, $4, $5) RETURNING ${BUDGET_COLUMNS}`,
      [data.budgetId, user.userId, data.categoryId, `${data.month}-01`, data.amount])).rows[0],
  },
  'budget.update': {
    fields: {budgetId: uuid, amount: budgetAmount},
    run: change => update(change, BUDGETS, change.data.budgetId, 'amount = $3', [change.data.amount]),
  },
  // Rates belong to everybody. The currency and the day are not sent with a correction: they never change.
  'rate.create': {
    fields: {rateId: uuid, currency, rateOn: rateDay, ...rateAmounts}, creates: true,
    run: async ({client, user, data}) => (await client.query(`INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING ${RATE_COLUMNS}`,
      [data.rateId, data.currency, data.rateOn, data.currencyAmount, data.bahtAmount, user.userId])).rows[0],
  },
  'rate.update': {
    fields: {rateId: uuid, ...rateAmounts},
    run: async change => {
      // Nobody sees a removed rate, so its correction must not look saved.
      const current = await holdRate(change);
      if (current.removedAt) throw new Refusal(409, 'rate_removed', {current});
      return update(change, RATES, change.data.rateId, 'currency_amount = $3, baht_amount = $4, updated_by = $5', [change.data.currencyAmount, change.data.bahtAmount, change.user.userId]);
    },
  },
  'rate.remove': {
    fields: {rateId: uuid},
    run: async change => {
      const current = await holdRate(change);
      return current.removedAt ? current : update(change, RATES, change.data.rateId, 'removed_at = now(), updated_by = $3', [change.user.userId]);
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
  if (operation.creates ? expectedVersion !== null : !Number.isInteger(expectedVersion) || Number(expectedVersion) < 1 || Number(expectedVersion) > 2_147_483_646) throw invalid('expectedVersion');
  const raw = onlyFields(input.data, Object.keys(operation.fields), 'data');
  const data = Object.fromEntries(Object.entries(operation.fields).map(([field, parse]) => [field, parse(raw[field], field)]));
  return {requestId, operation: input.operation as string, data, expectedVersion: expectedVersion as number | null};
}

/** What a broken database rule means to the caller, by constraint name. */
const CONSTRAINTS = new Map<string, () => Refusal>(Object.entries({
  accounts_live_name_key: () => new Refusal(409, 'name_taken', {field: 'name'}),
  categories_live_name_en_key: () => new Refusal(409, 'name_taken', {field: 'nameEn'}),
  categories_live_name_th_key: () => new Refusal(409, 'name_taken', {field: 'nameTh'}),
  accounts_pkey: () => invalid('accountId'),
  categories_pkey: () => invalid('categoryId'),
  accounts_currency_fkey: () => invalid('currency'),
  categories_icon_check: () => invalid('icon'),
  budgets_month_key: () => new Refusal(409, 'budget_exists', {field: 'month'}),
  budgets_pkey: () => invalid('budgetId'),
  budgets_category_fkey: () => invalid('categoryId'),
  budgets_starts_on_check: () => invalid('month'),
  budgets_amount_check: () => invalid('amount'),
  fx_rates_live_key: () => new Refusal(409, 'rate_exists', {field: 'rateOn'}),
  fx_rates_pkey: () => invalid('rateId'),
  fx_rates_currency_check: () => invalid('currency'),
  fx_rates_currency_fkey: () => invalid('currency'),
  users_default_currency_fkey: () => invalid('defaultCurrency'),
  transactions_pkey: () => invalid('transactionId'),
  // checkFields comes first, so these two are only a safety net.
  transactions_shape: () => invalid('data'),
  transactions_estimate_kind: () => invalid('isEstimate'),
  transactions_category_fkey: () => new Refusal(404, 'not_found', {field: 'categoryId'}),
  transactions_original_currency_fkey: () => invalid('originalCurrency'),
  // These are checked when the change is saved, by check_transaction in V2.
  transactions_one_opening: () => new Refusal(409, 'opening_exists'),
  transactions_date: () => invalid('occurredOn'),
  transactions_entries: () => invalid('toAmount'),
  transactions_amounts: () => invalid('accountAmount'),
  transactions_baht_amount: () => invalid('bahtAmount'),
  transactions_estimate: () => invalid('isEstimate'),
}));

/** Makes the change once. A repeated request id returns the first result; a refused change leaves nothing behind. */
export async function runCommand(database: Database, user: User, command: Command): Promise<CommandResult> {
  const {requestId, operation, data, expectedVersion} = command;
  // parseCommand builds data in a fixed field order, so equal requests hash alike.
  const hash = createHash('sha256').update(JSON.stringify([operation, expectedVersion, data])).digest('hex');
  try {
    return await database.write(user.userId, requestId, async client => {
      // A parallel request with the same id waits here until the first one has finished.
      const {rowCount} = await client.query('INSERT INTO app.commands (request_id, owner_user_id, operation, payload_hash) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [requestId, user.userId, operation, hash]);
      if (!rowCount) {
        const {rows: [first]} = await client.query('SELECT payload_hash, response FROM app.commands WHERE request_id = $1', [requestId]);
        // The other person's request is not visible here.
        if (first?.payload_hash !== hash) throw new Refusal(409, 'request_id_reused');
        return {requestId, operation, record: first.response.record, replayed: true};
      }
      const record = await (OPERATIONS.get(operation) as Operation).run({client, user, data, expectedVersion: expectedVersion ?? 0});
      await client.query('UPDATE app.commands SET response = $2 WHERE request_id = $1', [requestId, JSON.stringify({record})]);
      return {requestId, operation, record, replayed: false};
    });
  } catch (error) {
    const refusal = failureCode(error)?.startsWith('23') ? CONSTRAINTS.get(String((error as {constraint?: unknown}).constraint)) : undefined;
    throw refusal ? refusal() : error;
  }
}
