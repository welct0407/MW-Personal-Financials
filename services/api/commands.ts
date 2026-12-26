import {createHash} from 'node:crypto';
import {type Client, failureCode, inTransaction, type Pool} from '../lib/database.ts';
import {invalid, Refusal} from '../lib/refusal.ts';
import {USER_COLUMNS, type User} from './people.ts';
import {ACCOUNT_COLUMNS, CATEGORY_COLUMNS} from './reads.ts';

type Values = Record<string, unknown>;
type Parse = (value: unknown, field: string) => unknown;
type Change = {client: Client; user: User; data: Values; expectedVersion: number};
type Operation = {fields: Record<string, Parse>; creates?: true; run: (change: Change) => Promise<Values>};
export type Command = {requestId: string; operation: string; data: Values; expectedVersion: number | null};
export type CommandResult = {requestId: string; operation: string; record: Values; replayed: boolean};

/* ---------- Checks on the input. An undefined field fails unless its check allows it. ---------- */

const uuid: Parse = (value, field) => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)) throw invalid(field);
  return value;
};
// Characters nobody can see would let two names look the same. They are only right inside an emoji, so those are taken out first.
const EMOJI = /\p{RGI_Emoji}/gv, INVISIBLE = /[\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]/u;
const text = (max: number): Parse => (value, field) => {
  const clean = typeof value === 'string' && value.isWellFormed() ? value.normalize('NFC').trim() : '';
  if (!clean || [...clean].length > max || INVISIBLE.test(clean.replace(EMOJI, ''))) throw invalid(field);
  return clean;
};
const oneOf = (...values: string[]): Parse => (value, field) => {
  if (typeof value !== 'string' || !values.includes(value)) throw invalid(field);
  return value;
};
const currency: Parse = (value, field) => {
  if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) throw invalid(field);
  return value;
};
const orNull = (parse: Parse): Parse => (value, field) => value === null ? null : parse(value, field);
const optional = (parse: Parse): Parse => (value, field) => value === undefined ? undefined : parse(value, field);

function onlyFields(value: unknown, allowed: string[], field: string): Values {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid(field);
  const unknown = Object.keys(value).find(key => !allowed.includes(key));
  if (unknown !== undefined) throw invalid(field);
  return value as Values;
}

/* ---------- The operations ---------- */

type Table = {name: string; id: string; columns: string};
const USERS: Table = {name: 'app.users', id: 'user_id', columns: USER_COLUMNS};
const ACCOUNTS: Table = {name: 'app.accounts', id: 'account_id', columns: ACCOUNT_COLUMNS};
const CATEGORIES: Table = {name: 'app.categories', id: 'category_id', columns: CATEGORY_COLUMNS};

/** Applies the change only to the version the person was looking at. `set` is fixed SQL; its values start at $3. */
async function update({client, expectedVersion}: Change, table: Table, id: unknown, set: string, values: unknown[] = []): Promise<Values> {
  const {rows: [changed]} = await client.query(`UPDATE ${table.name} SET version = version + 1, ${set} WHERE ${table.id} = $1 AND version = $2 RETURNING ${table.columns}`, [id, expectedVersion, ...values]);
  if (changed) return changed;
  const {rows: [current]} = await client.query(`SELECT ${table.columns} FROM ${table.name} WHERE ${table.id} = $1`, [id]);
  throw current ? new Refusal(409, 'version_conflict', {current}) : new Refusal(404, 'not_found');
}
const archive = (table: Table, idField: string): Operation => ({
  fields: {[idField]: uuid},
  run: change => update(change, table, change.data[idField], 'archived_at = coalesce(archived_at, now()), updated_by = $3', [change.user.userId]),
});
const restore = (table: Table, idField: string): Operation => ({
  fields: {[idField]: uuid},
  run: change => update(change, table, change.data[idField], 'archived_at = NULL, updated_by = $3', [change.user.userId]),
});
const accountDetails = {name: text(60), accountType: oneOf('cash', 'bank', 'card', 'loan', 'other'), ownerUserId: orNull(uuid)};
const categoryName = orNull(text(40));
const needsName = ({nameEn, nameTh}: Values) => {if ((nameEn ?? null) === null && (nameTh ?? null) === null) throw invalid('nameEn')};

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
    fields: {accountId: uuid, ...accountDetails, currency}, creates: true,
    run: async ({client, user, data}) => (await client.query(`INSERT INTO app.accounts (account_id, name, account_type, owner_user_id, currency, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING ${ACCOUNT_COLUMNS}`,
      [data.accountId, data.name, data.accountType, data.ownerUserId, data.currency, user.userId])).rows[0],
  },
  'account.update': {
    fields: {accountId: uuid, ...accountDetails},
    run: change => update(change, ACCOUNTS, change.data.accountId, 'name = $3, account_type = $4, owner_user_id = $5, updated_by = $6', [change.data.name, change.data.accountType, change.data.ownerUserId, change.user.userId]),
  },
  'account.archive': archive(ACCOUNTS, 'accountId'),
  'account.restore': restore(ACCOUNTS, 'accountId'),
  'category.create': {
    fields: {categoryId: uuid, kind: oneOf('income', 'expense'), nameEn: optional(categoryName), nameTh: optional(categoryName)}, creates: true,
    run: async ({client, user, data}) => {
      needsName(data);
      return (await client.query(`INSERT INTO app.categories (category_id, kind, name_en, name_th, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $5) RETURNING ${CATEGORY_COLUMNS}`,
        [data.categoryId, data.kind, data.nameEn, data.nameTh, user.userId])).rows[0];
    },
  },
  // Both names are always sent (null clears one), so leaving one out can never erase it by accident.
  'category.update': {
    fields: {categoryId: uuid, nameEn: categoryName, nameTh: categoryName},
    run: change => {
      needsName(change.data);
      return update(change, CATEGORIES, change.data.categoryId, 'name_en = $3, name_th = $4, updated_by = $5', [change.data.nameEn, change.data.nameTh, change.user.userId]);
    },
  },
  'category.archive': archive(CATEGORIES, 'categoryId'),
  'category.restore': restore(CATEGORIES, 'categoryId'),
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
  accounts_owner_user_id_fkey: () => invalid('ownerUserId'),
  users_default_currency_fkey: () => invalid('defaultCurrency'),
}));

/** Makes the change once. A repeated request id returns the first result; a refused change leaves nothing behind. */
export async function runCommand(pool: Pool, user: User, command: Command): Promise<CommandResult> {
  const {requestId, operation, data, expectedVersion} = command;
  // parseCommand builds data in a fixed field order, so equal requests hash alike.
  const hash = createHash('sha256').update(JSON.stringify([operation, expectedVersion, data])).digest('hex');
  try {
    return await inTransaction(pool, {userId: user.userId, requestId}, async client => {
      // A parallel request with the same id waits here until the first one has finished.
      const {rowCount} = await client.query('INSERT INTO app.commands (request_id, user_id, operation, payload_hash) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [requestId, user.userId, operation, hash]);
      if (!rowCount) {
        const {rows: [first]} = await client.query('SELECT user_id, payload_hash, response FROM app.commands WHERE request_id = $1', [requestId]);
        if (first.user_id !== user.userId || first.payload_hash !== hash) throw new Refusal(409, 'request_id_reused');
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
