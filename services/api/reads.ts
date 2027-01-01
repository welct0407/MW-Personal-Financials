import type {Client} from '../lib/database.ts';
import {invalid, Refusal} from '../lib/refusal.ts';
import {isCurrency, isDate, isMonth, isUuid} from './formats.ts';
import {GOLD, withCosts, withProfits} from './gold.ts';
import type {User} from './people.ts';

export const ACCOUNT_COLUMNS = 'account_id AS "accountId", name, account_type AS "accountType", owner_user_id AS "ownerUserId", currency, logo, archived_at AS "archivedAt", version, created_at AS "createdAt", updated_at AS "updatedAt"';
export const CATEGORY_COLUMNS = 'category_id AS "categoryId", kind, name_en AS "nameEn", name_th AS "nameTh", sort_order AS "sortOrder", icon, work, archived_at AS "archivedAt", version, created_at AS "createdAt", updated_at AS "updatedAt"';
/** For use with app.users. Null while the account is archived, so it is the default again once it is back. */
export const DEFAULT_ACCOUNT = '(SELECT a.account_id FROM app.accounts a WHERE a.account_id = users.default_account_id AND a.archived_at IS NULL) AS "defaultAccountId"';
export const BUDGET_COLUMNS = 'budget_id AS "budgetId", category_id AS "categoryId", to_char(starts_on, \'YYYY-MM\') AS month, amount, version, created_at AS "createdAt", updated_at AS "updatedAt", nullif(updated_by, owner_user_id) AS "changedBy"';
export const RATE_COLUMNS = 'rate_id AS "rateId", currency, to_char(rate_on, \'YYYY-MM-DD\') AS "rateOn", currency_amount AS "currencyAmount", baht_amount AS "bahtAmount", selling_amount AS "sellingAmount", source, removed_at AS "removedAt", version, created_at AS "createdAt", updated_at AS "updatedAt"';
/** The work that a transaction pays, or paid once. Both have the same id. */
const FOR_WORK = 'FROM app.work_entries w WHERE w.work_id = transactions.transaction_id AND w.transaction_id IS NOT NULL';
// For use where the table is not renamed: the entries are looked up by its own name. Whoever receives a transfer gets only
// the line in their own account, by row policy. Whoever sent it gets the other person's account by name, because their own
// list does not have it. Who entered it and who changed it last is only said when that was not the owner, and only to them.
// The four about work are there when the income is for work (V7), for a change to that: it has its own version.
export const TRANSACTION_COLUMNS = `transaction_id AS "transactionId", kind, owner_user_id AS "ownerUserId", counterparty_user_id AS "counterpartyUserId", to_char(occurred_on, 'YYYY-MM-DD') AS "occurredOn", category_id AS "categoryId", original_currency AS "originalCurrency",
  original_amount AS "originalAmount", baht_amount AS "bahtAmount", gold_price AS "goldPrice", is_estimate AS "isEstimate", merchant, note, voided_at AS "voidedAt", version, created_at AS "createdAt", updated_at AS "updatedAt",
  CASE WHEN owner_user_id = (SELECT app.person()) THEN nullif(created_by, owner_user_id) END AS "enteredBy", CASE WHEN owner_user_id = (SELECT app.person()) THEN nullif(updated_by, owner_user_id) END AS "changedBy",
  (SELECT json_agg(json_strip_nulls(json_build_object('lineNo', e.line_no, 'accountId', e.account_id, 'amount', e.amount, 'accountName', a.name, 'currency', a.currency)) ORDER BY e.line_no)
    FROM app.entries e LEFT JOIN app.accounts a ON a.account_id = e.account_id AND a.owner_user_id <> app.person() WHERE e.transaction_id = transactions.transaction_id) AS entries,
  (SELECT w.work_id ${FOR_WORK}) AS "workId", (SELECT to_char(w.worked_on, 'YYYY-MM-DD') ${FOR_WORK}) AS "workedOn", (SELECT w.version ${FOR_WORK}) AS "workVersion", (SELECT w.created_at ${FOR_WORK}) AS "workCreatedAt"`;
/** The income of a work entry, while it is paid. For use with app.work_entries. */
const PAYMENT = 'app.transactions t WHERE t.transaction_id = work_entries.transaction_id AND t.voided_at IS NULL';
// Paid means that there is a payment. That says then which account the money went to.
export const WORK_COLUMNS = `work_id AS "workId", owner_user_id AS "ownerUserId", category_id AS "categoryId", to_char(worked_on, 'YYYY-MM-DD') AS "workedOn", (SELECT to_char(t.occurred_on, 'YYYY-MM-DD') FROM ${PAYMENT}) AS "paidOn",
  coalesce((SELECT e.account_id FROM app.entries e WHERE e.transaction_id = (SELECT t.transaction_id FROM ${PAYMENT})), account_id) AS "accountId", original_currency AS "originalCurrency", original_amount AS "originalAmount", note, voided_at AS "voidedAt", version, created_at AS "createdAt", updated_at AS "updatedAt",
  nullif(created_by, owner_user_id) AS "enteredBy", nullif(updated_by, owner_user_id) AS "changedBy"`;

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
  const {rows: [{defaultAccountId}]} = await client.query(`SELECT ${DEFAULT_ACCOUNT} FROM app.users WHERE user_id = $1`, [user.userId]);
  return {
    user: {...user, defaultAccountId}, currencies: await currencies(client),
    people: others.map(({userId, displayName}) => ({userId, displayName, canView: user.isSuper})),
    viewers: others.filter(other => other.viewer).map(({displayName}) => ({displayName})),
  };
};
/** Gold is not among them: nobody chooses it as a currency. */
const currencies = async (client: Client) => (await client.query('SELECT code, exponent, name_en AS "nameEn", name_th AS "nameTh" FROM app.currencies WHERE code <> $1 ORDER BY sort_order', [GOLD])).rows;
/** For use with app.users: what a super user gets of another person's settings. The version is for a change to them. */
export const VIEWED_COLUMNS = `user_id AS "userId", display_name AS "displayName", default_currency AS "defaultCurrency", ${DEFAULT_ACCOUNT}, version`;
/** For a view: the settings of the person that show in what they see, and nothing else about them. */
export const readViewedSession: Read = async (client, _user, query) => {
  only(query);
  const {rows: [user]} = await client.query(`SELECT ${VIEWED_COLUMNS} FROM app.users WHERE user_id = app.person()`);
  return {user, currencies: await currencies(client)};
};
/**
 * The person's own accounts. Archived ones are included; the app filters them. They come with what happened in them: the
 * balance, whether there is an opening balance, and the last use, to offer the likely account first. Last use goes by when
 * the person entered something, so a back-dated entry counts as recent, and money sent by someone else does not count. The
 * value in baht goes by the latest rate, of the day in rateOn, and is null without one. With them comes how many of the
 * person's own entries still have an estimated amount, and what all the accounts come to. Those that hold gold are apart, with
 * what was paid for it: an app from before there were any knows nothing to do with them.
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
  return {accounts: accounts.filter(({currency}) => currency !== GOLD), gold: await withCosts(client, accounts.filter(({currency}) => currency === GOLD)), estimateCount, netWorth: netWorthOf(accounts)};
};
type Worth = {accountId: string; currency: string; balance: number; bahtValue: number | null; rateOn: string | null};
/**
 * What the accounts come to in baht, archived ones too, with what is owed taken off. `withoutRate` are those that hold
 * something of unknown value, which are left out, and `rateOn` is the oldest day of a rate that counts. The sum is exact, and
 * null when it is too large for the app.
 */
export function netWorthOf(accounts: readonly Worth[]) {
  const foreign = accounts.filter(({currency, balance}) => currency !== 'THB' && balance !== 0), total = accounts.reduce((sum, {bahtValue}) => sum + BigInt(bahtValue ?? 0), 0n);
  return {
    total: Number.isSafeInteger(Number(total)) ? Number(total) : null,
    rateOn: foreign.filter(({bahtValue}) => bahtValue !== null).map(({rateOn}) => rateOn).sort()[0] ?? null,
    withoutRate: foreign.filter(({bahtValue}) => bahtValue === null).map(({accountId}) => accountId),
  };
}
/** What counts in a month is decided here only, for the sums and for the lists: the person's own, without what only moves money. */
const COUNTED = "owner_user_id = app.person() AND voided_at IS NULL AND kind IN ('expense', 'refund', 'income')";
const SPENDING = `${COUNTED} AND kind <> 'income'`;
const inMonth = (first: string) => `occurred_on >= ${first}::date AND occurred_on < (${first}::date + interval '1 month')::date`;
/**
 * A month of the person's own budgets and spending, by the date and the value in baht of each entry. Refunds take off, and
 * transfers and income are neither. The one to change is named when it starts in this very month, even if it says that there
 * is no budget; `until` is the month of the next one, which stays whatever is set now. So a category is listed for any of
 * these, or for something spent in it. `changedBy` is who set the budget that counts, or the one of this month, if that
 * was not the person.
 */
export const readBudget: Read = async (client, _user, query) => {
  const {month} = only(query, 'month');
  if (!isMonth(month)) throw invalid('month');
  const {rows} = await client.query(`
    WITH spending AS (
      SELECT category_id, sum(CASE kind WHEN 'refund' THEN -baht_amount ELSE baht_amount END)::bigint AS spent, count(*)::int AS count, count(*) FILTER (WHERE is_estimate)::int AS estimates
      FROM app.transactions WHERE ${SPENDING} AND ${inMonth('$1')} GROUP BY category_id
    ), plan AS (
      SELECT owner_user_id, category_id, max(starts_on) FILTER (WHERE starts_on <= $1::date) AS starts_on, min(starts_on) FILTER (WHERE starts_on > $1::date) AS next
      FROM app.budgets WHERE owner_user_id = app.person() GROUP BY owner_user_id, category_id
    )
    SELECT category_id AS "categoryId", b.amount AS budget, CASE WHEN starts_on = $1::date THEN b.budget_id END AS "budgetId", CASE WHEN starts_on = $1::date THEN b.version END AS version,
      CASE WHEN b.amount IS NOT NULL THEN to_char(starts_on, 'YYYY-MM') END AS from, to_char(next, 'YYYY-MM') AS until, CASE WHEN b.amount IS NOT NULL OR starts_on = $1::date THEN nullif(b.updated_by, b.owner_user_id) END AS "changedBy", coalesce(spent, 0) AS spent, coalesce(count, 0) AS count, coalesce(estimates, 0) AS estimates
    FROM plan LEFT JOIN app.budgets b USING (owner_user_id, category_id, starts_on) FULL JOIN spending USING (category_id)
    WHERE count > 0 OR b.amount IS NOT NULL OR starts_on = $1::date OR next IS NOT NULL ORDER BY category_id`, [`${month}-01`]);
  const sum = (field: string) => rows.reduce((total, row) => total + (row[field] ?? 0), 0);
  return {month, categories: rows.map(({estimates, ...category}) => category), totals: {budget: sum('budget'), spent: sum('spent')}, estimateCount: sum('estimates')};
};
/**
 * What a month came to in each category with something in it, by the date and the value in baht of each entry. Refunds take off
 * from the expenses, so one can be below zero. Income is there by the day it was paid. The app sorts.
 */
export const readMonth: Read = async (client, _user, query) => {
  const {month} = only(query, 'month');
  if (!isMonth(month)) throw invalid('month');
  const {rows} = await client.query(`
    SELECT category_id AS "categoryId", kind = 'income' AS "isIncome", sum(CASE kind WHEN 'refund' THEN -baht_amount ELSE baht_amount END)::bigint AS amount, count(*)::int AS count
    FROM app.transactions WHERE ${COUNTED} AND ${inMonth('$1')} GROUP BY 1, 2 ORDER BY 1`, [`${month}-01`]);
  const part = (income: boolean) => rows.filter(({isIncome}) => isIncome === income).map(({isIncome, ...line}) => line);
  return {month, expenses: part(false), income: part(true)};
};
/** The rates of single days, the newest first for each currency. `source` is null for one that a person typed. The prices of gold are apart, as its accounts are. */
export const readRates: Read = async (client, _user, query) => {
  only(query);
  const {rows} = await client.query(`SELECT ${RATE_COLUMNS} FROM app.fx_rates WHERE removed_at IS NULL ORDER BY currency, rate_on DESC`);
  return {rates: rows.filter(({currency}) => currency !== GOLD), gold: rows.filter(({currency}) => currency === GOLD)};
};
/**
 * Another person's accounts, to choose where money is sent, so without those that hold gold. There is nothing here about what happens in them. A super user,
 * who keeps their details, gets the archived ones too, and what a change needs.
 */
export const readOtherAccounts: Read = async (client, user, query) => {
  const {userId} = only(query, 'userId');
  if (!isUuid(userId)) throw invalid('userId');
  if (!await otherPerson(client, user, userId)) throw new Refusal(404, 'not_found');
  const [more, which] = user.isSuper ? [', archived_at AS "archivedAt", version', ''] : ['', 'AND archived_at IS NULL'];
  return {accounts: (await client.query(`SELECT account_id AS "accountId", name, account_type AS "accountType", currency${more} FROM app.accounts WHERE owner_user_id = $1 AND currency <> '${GOLD}' ${which} ORDER BY lower(name), account_id`, [userId])).rows};
};
/** With the order the person gave each kind: only what they put there, whatever became of it since. The app sorts. */
export const readCategories: Read = async (client, {language}, query) => {
  only(query);
  const names = language === 'th' ? 'name_th, name_en' : 'name_en, name_th';
  const {rows: orders} = await client.query('SELECT kind, category_ids AS ids FROM app.category_orders WHERE owner_user_id = app.person()'), orderOf = (kind: string) => orders.find(order => order.kind === kind)?.ids ?? [];
  return {order: {expense: orderOf('expense'), income: orderOf('income')}, categories: (await client.query(`
    SELECT ${CATEGORY_COLUMNS}, (SELECT count(*)::int FROM app.transactions t
      WHERE t.category_id = categories.category_id AND t.voided_at IS NULL AND t.created_at > now() - interval '90 days') AS "recentCount"
    FROM app.categories ORDER BY kind, sort_order, lower(coalesce(${names})), category_id`)).rows};
};

/**
 * The merchants the person wrote down, the last used first. One written in capitals or not is the same, in the spelling of
 * its latest day, whatever was corrected since. How often, also in each category, covers the last twelve months.
 */
export const readMerchants: Read = async (client, _user, query) => {
  only(query);
  return {merchants: (await client.query(`
    WITH own AS (
      SELECT lower(merchant) AS key, merchant, category_id, occurred_on, created_at, occurred_on > (now() AT TIME ZONE 'UTC')::date - interval '12 months' AS recent
      FROM app.transactions WHERE owner_user_id = app.person() AND voided_at IS NULL AND merchant IS NOT NULL
    )
    SELECT (array_agg(merchant ORDER BY occurred_on DESC, created_at DESC))[1] AS name, to_char(max(occurred_on), 'YYYY-MM-DD') AS "lastOn", count(*) FILTER (WHERE recent)::int AS count,
      (SELECT coalesce(json_agg(json_build_object('categoryId', category_id, 'count', n) ORDER BY n DESC, category_id), '[]') FROM (SELECT category_id, count(*) AS n FROM own o WHERE o.key = own.key AND recent GROUP BY category_id) each) AS categories
    FROM own GROUP BY key ORDER BY max(occurred_on) DESC, max(created_at) DESC, key LIMIT 300`)).rows};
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
// be corrected, so only for the person who entered them. The income of work that is there but no longer paid was not deleted.
const NOT_PAID = `EXISTS (SELECT 1 ${FOR_WORK} AND w.voided_at IS DISTINCT FROM transactions.voided_at)`;
const SHOW = new Map([[undefined, 'voided_at IS NULL'], ['deleted', `voided_at IS NOT NULL AND NOT ${NOT_PAID}`], ['estimates', 'voided_at IS NULL AND is_estimate AND owner_user_id = app.person()']]);
/** How a list is narrowed down, as it was asked for. */
type Wanted = Partial<Record<'accountId' | 'show' | 'categoryId' | 'month' | 'from' | 'to' | 'limit' | 'before' | 'search' | 'amount', string>>;
const NARROWED = ['accountId', 'show', 'from', 'to', 'limit', 'before'] as const;
/** Every character that looks like a space, for JavaScript and for the database. */
const SPACES = '[\\s\\u00a0\\u2000-\\u200a\\u202f\\u205f\\u3000]+';
/** Text as it is compared: any case, a run of spaces or a new line as one space, and Thai digits like the others. */
const plain = (text: string) => `translate(lower(regexp_replace(${text}, '${SPACES}', ' ', 'g')), '๐๑๒๓๔๕๖๗๘๙', '0123456789')`;
/**
 * Only what the answer has of an entry can be found, or a search would tell what is left out of it: the row policies give
 * whoever received a transfer their own line and not the other one. $8 is a part of a text, without any wildcards: of the
 * merchant, the note, or the name of the category in either language. $9 is an amount without its sign. Without decimals it is
 * one that looks like that: baht is shown whole (shownUnits in the app).
 */
const FOUND = `(strpos(${plain('merchant')}, ${plain('$8::text')}) > 0 OR strpos(${plain('note')}, ${plain('$8::text')}) > 0
  OR EXISTS (SELECT 1 FROM app.categories c WHERE c.category_id = transactions.category_id AND (strpos(${plain('c.name_en')}, ${plain('$8::text')}) > 0 OR strpos(${plain('c.name_th')}, ${plain('$8::text')}) > 0))
  OR ($9::text IS NOT NULL AND EXISTS (
  SELECT 1 FROM (SELECT original_amount AS amount, original_currency AS currency UNION ALL SELECT baht_amount, 'THB'
    UNION ALL SELECT e.amount, a.currency FROM app.entries e JOIN app.accounts a USING (account_id) WHERE e.transaction_id = transactions.transaction_id) seen JOIN app.currencies c ON c.code = seen.currency
  WHERE CASE WHEN seen.currency = 'THB' AND strpos($9, '.') = 0 THEN (abs(seen.amount) + 50) / 100 = $9::numeric ELSE abs(seen.amount) = $9::numeric * power(10::numeric, c.exponent) END)))`;
/**
 * Newest first, a page at a time. Each page starts after a row, not at a count, so rows added meanwhile shift nothing.
 * With a category and a month, the list is what readBudget and readMonth add up there. No screen narrows that down any further.
 * `from` and `to` are the first and the last day of the others.
 */
async function transactions(client: Client, {accountId, show, categoryId, month, from, to, limit = '50', before, search, amount}: Wanted): Promise<object> {
  if (accountId !== undefined && !isUuid(accountId)) throw invalid('accountId');
  const shown = SHOW.get(show);
  if (!shown) throw invalid('show');
  const counted = categoryId !== undefined || month !== undefined;
  if (counted && !isUuid(categoryId)) throw invalid('categoryId');
  if (counted && !isMonth(month)) throw invalid('month');
  if (counted && (accountId ?? show ?? from ?? to) !== undefined) throw invalid('query');
  if (from !== undefined && !isDate(from)) throw invalid('from');
  if (to !== undefined && (!isDate(to) || (from !== undefined && from > to))) throw invalid('to');
  if (!/^(?:[1-9]\d?|100)$/.test(limit)) throw invalid('limit');
  const size = Number(limit), [day, time, id] = before === undefined ? [null, null, null] : fromCursor(before);
  const {rows} = await client.query(`
    SELECT ${TRANSACTION_COLUMNS}, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS place FROM app.transactions
    WHERE ${counted ? `${COUNTED} AND category_id = $6 AND ${inMonth('$7')}` : `${shown} AND ($6::date IS NULL OR occurred_on >= $6) AND ($7::date IS NULL OR occurred_on <= $7)`}
      AND ($1::uuid IS NULL OR EXISTS (SELECT 1 FROM app.entries e WHERE e.transaction_id = transactions.transaction_id AND e.account_id = $1 AND e.owner_user_id = app.person()))
      AND ($2::date IS NULL OR (occurred_on, created_at, transaction_id) < ($2, $3::timestamptz, $4::uuid)) ${search === undefined ? '' : `AND ${FOUND}`}
    ORDER BY occurred_on DESC, created_at DESC, transaction_id DESC LIMIT $5`, [accountId, day, time, id, size + 1, ...(counted ? [categoryId, `${month}-01`] : [from, to]), ...(search === undefined ? [] : [search, amount])]);
  const page = rows.slice(0, size), last = page.at(-1);
  return {
    transactions: await withProfits(client, page.map(({place, ...transaction}) => transaction)),
    nextCursor: rows.length > size ? toCursor([last.occurredOn, last.place, last.transactionId]) : null,
  };
}
export const readTransactions: Read = (client, _user, query) => transactions(client, only(query, ...NARROWED, 'categoryId', 'month'));

/** The longest merchant fits. */
const MAX_SEARCH = 60;
/**
 * The same list, of what holds a text. That can be a merchant or a note, and addresses are written down in the log of the
 * server, so it comes in the body of the request. `amount` is the same text where it is a number, written like 1890.50: only the
 * device knows whether its comma is a decimal point.
 */
export function parseSearch(body: unknown): Read {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalid('body');
  const wanted = body as Wanted, names: string[] = [...NARROWED, 'search', 'amount'];
  for (const [name, value] of Object.entries(wanted)) {
    // The name of a wrong field comes from the request, so it is not repeated.
    if (!names.includes(name)) throw invalid('body');
    if (typeof value !== 'string') throw invalid(name);
  }
  const {search: typed = '', amount} = wanted, search = typed.isWellFormed() ? typed.normalize('NFC').replace(new RegExp(SPACES, 'gu'), ' ').trim() : '';
  if (!search || [...search].length > MAX_SEARCH || /\p{Cc}/u.test(search)) throw invalid('search');
  if (amount !== undefined && !/^\d{1,12}(?:\.\d{1,4})?$/.test(amount)) throw invalid('amount');
  return client => transactions(client, {...wanted, search});
}

/** The most unpaid work that is listed. */
const MOST_UNPAID = 500;
/**
 * The person's work that is not paid, of any month, and what they were paid in a month, for work or not. Both by the day of the
 * work, or their own, and then by when that was entered, the newest first.
 */
export const readIncome: Read = async (client, _user, query) => {
  const {month} = only(query, 'month');
  if (!isMonth(month)) throw invalid('month');
  const {rows: unpaid} = await client.query(`SELECT ${WORK_COLUMNS} FROM app.work_entries WHERE owner_user_id = app.person() AND voided_at IS NULL AND NOT EXISTS (SELECT 1 FROM ${PAYMENT}) ORDER BY worked_on DESC, created_at DESC, work_id DESC LIMIT ${MOST_UNPAID}`);
  const {rows: paid} = await client.query(`SELECT ${TRANSACTION_COLUMNS} FROM app.transactions WHERE owner_user_id = app.person() AND kind = 'income' AND voided_at IS NULL AND ${inMonth('$1')}
    ORDER BY coalesce((SELECT w.worked_on ${FOR_WORK}), occurred_on) DESC, coalesce((SELECT w.created_at ${FOR_WORK}), created_at) DESC, transaction_id DESC`, [`${month}-01`]);
  return {month, unpaid: unpaid.map(work => ({...work, transaction: null})), paid};
};

/**
 * What the last exchange between two currencies came to, as two amounts, or null when there was none. With a day in `on` it
 * is the last one up to that day, and says whether it is real: one that is not, because it was estimated or only valued,
 * is given when there is no other.
 */
export const readRateHint: Read = async (client, _user, query) => {
  const {from, to, on} = only(query, 'from', 'to', 'on');
  if (!isCurrency(from) || from === GOLD) throw invalid('from');
  if (!isCurrency(to) || to === GOLD) throw invalid('to');
  if (on !== undefined && !isDate(on)) throw invalid('on');
  const [more, until, first] = on === undefined ? ['', '', ''] : [', is_real AS "isReal"', 'AND occurred_on <= $3', 'is_real DESC,'];
  const {rows: [hint = null]} = await client.query(`
    SELECT CASE WHEN from_currency = $1 THEN from_amount ELSE to_amount END AS "fromAmount", CASE WHEN from_currency = $1 THEN to_amount ELSE from_amount END AS "toAmount",
      to_char(occurred_on, 'YYYY-MM-DD') AS "occurredOn"${more}
    FROM app.rate_pairs WHERE ((from_currency = $1 AND to_currency = $2) OR (from_currency = $2 AND to_currency = $1)) ${until}
    ORDER BY ${first} occurred_on DESC, created_at DESC LIMIT 1`, on === undefined ? [from, to] : [from, to, on]);
  return hint;
};
