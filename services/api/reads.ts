import type {Client} from '../lib/database.ts';
import {invalid, Refusal} from '../lib/refusal.ts';
import {isCurrency, isDate, isUuid} from './formats.ts';
import type {User} from './people.ts';

export const ACCOUNT_COLUMNS = 'account_id AS "accountId", name, account_type AS "accountType", owner_user_id AS "ownerUserId", currency, archived_at AS "archivedAt", version, created_at AS "createdAt", updated_at AS "updatedAt"';
export const CATEGORY_COLUMNS = 'category_id AS "categoryId", kind, name_en AS "nameEn", name_th AS "nameTh", sort_order AS "sortOrder", archived_at AS "archivedAt", version, created_at AS "createdAt", updated_at AS "updatedAt"';
export const RATE_COLUMNS = 'rate_id AS "rateId", currency, to_char(rate_on, \'YYYY-MM-DD\') AS "rateOn", currency_amount AS "currencyAmount", baht_amount AS "bahtAmount", removed_at AS "removedAt", version, created_at AS "createdAt", updated_at AS "updatedAt"';
// For use where the table is not renamed: the entries are looked up by its own name. Whoever receives a transfer gets only
// the line in their own account, by row policy. Whoever sent it gets the other person's account by name, because their own
// list does not have it.
export const TRANSACTION_COLUMNS = `transaction_id AS "transactionId", kind, owner_user_id AS "ownerUserId", counterparty_user_id AS "counterpartyUserId", to_char(occurred_on, 'YYYY-MM-DD') AS "occurredOn", category_id AS "categoryId", original_currency AS "originalCurrency",
  original_amount AS "originalAmount", baht_amount AS "bahtAmount", is_estimate AS "isEstimate", note, voided_at AS "voidedAt", version, created_at AS "createdAt", updated_at AS "updatedAt",
  (SELECT json_agg(json_strip_nulls(json_build_object('lineNo', e.line_no, 'accountId', e.account_id, 'amount', e.amount, 'accountName', a.name, 'currency', a.currency)) ORDER BY e.line_no)
    FROM app.entries e LEFT JOIN app.accounts a ON a.account_id = e.account_id AND a.owner_user_id <> app.person() WHERE e.transaction_id = transactions.transaction_id) AS entries`;

/* Everything here reads as the person in the transaction: the row policies leave out what other people entered, except
   transfers to this person. They let the details of all accounts through, so that money can be sent; what is meant for the
   owner of an account says so itself. */

/** A read of `person`'s data for `user`; the two differ only while a super user views someone. */
export type Read = (client: Client, user: User, query: URLSearchParams) => Promise<object | null>;

/** Someone else who still uses the app. */
export const otherPerson = async (client: Client, user: User, userId: string): Promise<object | undefined> =>
  (await client.query('SELECT user_id AS "userId", display_name AS "displayName" FROM app.users WHERE user_id = $1 AND user_id <> $2 AND active', [userId, user.userId])).rows[0];
/** `people` are the others, by name, and whether this person may view them. `viewers` are those who may view this person. */
export const readSession: Read = async (client, user, query) => {
  only(query);
  const {rows: others} = await client.query('SELECT user_id AS "userId", display_name AS "displayName", is_super AS viewer FROM app.users WHERE user_id <> $1 AND active ORDER BY display_name, user_id', [user.userId]);
  const {rows: currencies} = await client.query('SELECT code, exponent, name_en AS "nameEn", name_th AS "nameTh" FROM app.currencies ORDER BY sort_order');
  return {
    user, currencies,
    people: others.map(({userId, displayName}) => ({userId, displayName, canView: user.isSuper})),
    viewers: others.filter(other => other.viewer).map(({displayName}) => ({displayName})),
  };
};
/**
 * The person's own accounts. Archived ones are included; the app filters them. They come with what happened in them: the
 * balance, whether there is an opening balance, and the last use, to offer the likely account first. Last use goes by when
 * the person entered something, so a back-dated entry counts as recent, and money sent by someone else does not count. The
 * value in baht goes by the latest rate, of the day in rateOn, and is null without one. With them comes how many of the
 * person's own entries still have an estimated amount.
 */
export const readAccounts: Read = async (client, _user, query) => {
  only(query);
  const {rows: accounts} = await client.query(`
    SELECT ${ACCOUNT_COLUMNS}, balance, baht_value AS "bahtValue", to_char(rate_on, 'YYYY-MM-DD') AS "rateOn", latest AS "lastUsedAt", coalesce(opening, false) AS "hasOpening"
    FROM app.accounts JOIN app.account_values USING (account_id) LEFT JOIN (
      SELECT e.account_id, max(t.created_at) FILTER (WHERE t.kind NOT IN ('opening', 'adjustment')) AS latest, bool_or(t.kind = 'opening') AS opening
      FROM app.entries e JOIN app.transactions t USING (transaction_id) WHERE t.voided_at IS NULL AND t.owner_user_id = app.person() GROUP BY e.account_id) used USING (account_id)
    ORDER BY lower(name), account_id`);
  const {rows: [{estimateCount}]} = await client.query(`SELECT count(*)::int AS "estimateCount" FROM app.transactions WHERE ${SHOW.get('estimates')}`);
  return {accounts, estimateCount};
};
/** What people wrote down as the rate of a day, the newest first for each currency. */
export const readRates: Read = async (client, _user, query) => {
  only(query);
  return {rates: (await client.query(`SELECT ${RATE_COLUMNS} FROM app.fx_rates WHERE removed_at IS NULL ORDER BY currency, rate_on DESC`)).rows};
};
/**
 * Another person's accounts, to choose where money is sent. There is nothing here about what happens in them. A super user,
 * who keeps their details, gets the archived ones too, and what a change needs.
 */
export const readOtherAccounts: Read = async (client, user, query) => {
  const {userId} = only(query, 'userId');
  if (!isUuid(userId)) throw invalid('userId');
  if (!await otherPerson(client, user, userId)) throw new Refusal(404, 'not_found');
  const [more, which] = user.isSuper ? [', archived_at AS "archivedAt", version', ''] : ['', 'AND archived_at IS NULL'];
  return {accounts: (await client.query(`SELECT account_id AS "accountId", name, account_type AS "accountType", currency${more} FROM app.accounts WHERE owner_user_id = $1 ${which} ORDER BY lower(name), account_id`, [userId])).rows};
};
export const readCategories: Read = async (client, {language}, query) => {
  only(query);
  const names = language === 'th' ? 'name_th, name_en' : 'name_en, name_th';
  return {categories: (await client.query(`
    SELECT ${CATEGORY_COLUMNS}, (SELECT count(*)::int FROM app.transactions t
      WHERE t.category_id = categories.category_id AND t.voided_at IS NULL AND t.created_at > now() - interval '90 days') AS "recentCount"
    FROM app.categories ORDER BY kind, sort_order, lower(coalesce(${names})), category_id`)).rows};
};

/** The parts of the address after "?", each at most once and only these. */
function only(query: URLSearchParams, ...names: string[]): Record<string, string | undefined> {
  if ([...query.keys()].some((name, index, all) => !names.includes(name) || all.indexOf(name) !== index)) throw invalid('query');
  return Object.fromEntries(query);
}

// The place after a row in the list. The time is kept as text because a Date would drop its microseconds.
const TIME = /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{6}Z$/;
type Place = [occurredOn: string, createdAt: string, transactionId: string];
const toCursor = (place: Place) => Buffer.from(JSON.stringify(place)).toString('base64url');
function fromCursor(cursor: string): Place {
  let place: unknown;
  try { place = JSON.parse(Buffer.from(cursor, 'base64url').toString()); } catch { throw invalid('before'); }
  if (!Array.isArray(place) || place.length !== 3) throw invalid('before');
  const [occurredOn, createdAt, transactionId] = place;
  if (!isDate(occurredOn) || typeof createdAt !== 'string' || !isDate(TIME.exec(createdAt)?.[1]) || !isUuid(transactionId)) throw invalid('before');
  return [occurredOn, createdAt, transactionId];
}

// Whoever received a transfer finds it among the deleted ones too, because their balance changed. Estimates are listed to
// be corrected, so only for the person who entered them.
const SHOW = new Map([[undefined, 'voided_at IS NULL'], ['deleted', 'voided_at IS NOT NULL'], ['estimates', 'voided_at IS NULL AND is_estimate AND owner_user_id = app.person()']]);
/** Newest first, a page at a time. Each page starts after a row, not at a count, so rows added meanwhile shift nothing. */
export const readTransactions: Read = async (client, _user, query) => {
  const {accountId, show, limit = '50', before} = only(query, 'accountId', 'show', 'limit', 'before');
  if (accountId !== undefined && !isUuid(accountId)) throw invalid('accountId');
  const shown = SHOW.get(show);
  if (!shown) throw invalid('show');
  if (!/^(?:[1-9]\d?|100)$/.test(limit)) throw invalid('limit');
  const size = Number(limit), [day, time, id] = before === undefined ? [null, null, null] : fromCursor(before);
  const {rows} = await client.query(`
    SELECT ${TRANSACTION_COLUMNS}, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS place FROM app.transactions
    WHERE ${shown}
      AND ($1::uuid IS NULL OR EXISTS (SELECT 1 FROM app.entries e WHERE e.transaction_id = transactions.transaction_id AND e.account_id = $1 AND e.owner_user_id = app.person()))
      AND ($2::date IS NULL OR (occurred_on, created_at, transaction_id) < ($2, $3::timestamptz, $4::uuid))
    ORDER BY occurred_on DESC, created_at DESC, transaction_id DESC LIMIT $5`, [accountId, day, time, id, size + 1]);
  const page = rows.slice(0, size), last = page.at(-1);
  return {
    transactions: page.map(({place, ...transaction}) => transaction),
    nextCursor: rows.length > size ? toCursor([last.occurredOn, last.place, last.transactionId]) : null,
  };
};

/**
 * What the last exchange between two currencies came to, as two amounts, or null when there was none. With a day in `on` it
 * is the last one up to that day, and says whether it is real: one that is not, because it was estimated or only valued,
 * is given when there is no other.
 */
export const readRateHint: Read = async (client, _user, query) => {
  const {from, to, on} = only(query, 'from', 'to', 'on');
  if (!isCurrency(from)) throw invalid('from');
  if (!isCurrency(to)) throw invalid('to');
  if (on !== undefined && !isDate(on)) throw invalid('on');
  const [more, until, first] = on === undefined ? ['', '', ''] : [', is_real AS "isReal"', 'AND occurred_on <= $3', 'is_real DESC,'];
  const {rows: [hint = null]} = await client.query(`
    SELECT CASE WHEN from_currency = $1 THEN from_amount ELSE to_amount END AS "fromAmount", CASE WHEN from_currency = $1 THEN to_amount ELSE from_amount END AS "toAmount",
      to_char(occurred_on, 'YYYY-MM-DD') AS "occurredOn"${more}
    FROM app.rate_pairs WHERE ((from_currency = $1 AND to_currency = $2) OR (from_currency = $2 AND to_currency = $1)) ${until}
    ORDER BY ${first} occurred_on DESC, created_at DESC LIMIT 1`, on === undefined ? [from, to] : [from, to, on]);
  return hint;
};
