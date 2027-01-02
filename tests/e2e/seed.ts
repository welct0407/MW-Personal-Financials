import {randomUUID} from 'node:crypto';
import {connectOwner} from '../db/connections.ts';
import {command, type Person, read} from './people.ts';

/** The month where the test runs, as the app in the browser sees it, or one some months later. */
export function month(later = 0): string {
  const now = new Date(), day = new Date(now.getFullYear(), now.getMonth() + later, 1);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}`;
}
export const monthName = (value: string, short = false) => new Intl.DateTimeFormat('en-GB', {month: short ? 'short' : 'long', year: 'numeric', timeZone: 'UTC'}).format(new Date(`${value}-01T00:00:00Z`));
const localToday = () => `${month()}-${String(new Date().getDate()).padStart(2, '0')}`, FOOD = 'Food & dining';

/** Puts a person's things in place at the database, for tests that are about something else. Amounts are in smallest units. */
export async function seed<T>(person: Person, use: (at: Awaited<ReturnType<typeof steps>>) => Promise<T>): Promise<T> {
  const owner = await connectOwner();
  try { return await use(await steps(owner, person)); } finally { await owner.end(); }
}
async function steps(owner: Awaited<ReturnType<typeof connectOwner>>, person: Person) {
  const {userId} = person;
  const idOf = async (name: string): Promise<string> => (await owner.query('SELECT category_id AS id FROM app.categories WHERE name_en = $1', [name])).rows[0].id;
  const record = async (kind: string, day: string, account: string, amount: number, details: {categoryId?: string; currency?: string; original?: number; baht?: number; estimate?: boolean; merchant?: string; note?: string} = {}) => {
    const id = randomUUID(), {categoryId = null, currency = null, original = null, baht = null, estimate = false, merchant = null, note = null} = details;
    await owner.query('BEGIN');
    await owner.query('INSERT INTO app.transactions (transaction_id, owner_user_id, kind, occurred_on, category_id, original_currency, original_amount, baht_amount, is_estimate, merchant, note, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $2, $2)', [id, userId, kind, day, categoryId, currency, original, baht, estimate, merchant, note]);
    await owner.query('INSERT INTO app.entries (transaction_id, owner_user_id, transaction_owner_user_id, line_no, account_id, amount) VALUES ($1, $2, $2, 1, $3, $4)', [id, userId, account, amount]);
    await owner.query('COMMIT');
  };
  return {
    idOf,
    category: async (name: string, more: {archived?: boolean; icon?: string; /** For income. */ kind?: 'income'; work?: boolean} = {}) => {
      const id = randomUUID();
      await owner.query("INSERT INTO app.categories (category_id, name_en, sort_order, icon, archived_at, created_by, updated_by, kind, work) VALUES ($1, $2, 1000, $3, CASE WHEN $4 THEN now() END, $5, $5, $6, $7)", [id, name, more.icon ?? '', more.archived ?? false, userId, more.work ? 'income' : more.kind ?? 'expense', more.work ?? false]);
      return id;
    },
    /** With an opening balance, in an account for gold what weighs so much and was `paid` for `since`. */
    account: async (name: string, {type = 'bank', currency = 'THB', opening = 0, logo = '', archived = false, paid = 0, since = '2020-01-01'} = {}) => {
      const id = randomUUID();
      await owner.query('INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by, logo, archived_at) VALUES ($1, $2, $3, $4, $5, $5, $5, $6, CASE WHEN $7 THEN now() END)', [id, name, type, currency, userId, logo, archived]);
      if (opening) await record('opening', since, id, opening, type === 'gold' ? {baht: paid} : {});
      return id;
    },
    /** Gold that was bought or, with a weight below zero, sold: thousandths of a baht of gold, and for how much each and in all. */
    gold: async (account: string, money: string, weight: number, price: number, day: string, {total = Math.abs(weight) * price / 1_000, note = null}: {total?: number; note?: string | null} = {}) => {
      const transactionId = randomUUID(), parts = weight > 0 ? {accountId: money, toAccountId: account, accountAmount: total, toAmount: weight} : {accountId: account, toAccountId: money, accountAmount: -weight, toAmount: total};
      await command(person, 'transaction.create', {transactionId, kind: 'transfer', occurredOn: day, note, isEstimate: false, goldPrice: price, ...parts});
      return transactionId;
    },
    /** The account with this name. */
    named: async (name: string): Promise<string> => (await owner.query('SELECT account_id AS id FROM app.accounts WHERE name = $1 AND owner_user_id = $2', [name, userId])).rows[0].id,
    /** An expense in baht or, below zero, a refund. */
    spend: async (account: string, amount: number, day: string, {category = FOOD, merchant, note, estimate}: {category?: string; merchant?: string; note?: string; estimate?: boolean} = {}) =>
      record(amount < 0 ? 'refund' : 'expense', day, account, -amount, {categoryId: await idOf(category), currency: estimate ? 'JPY' : 'THB', original: Math.abs(amount), baht: Math.abs(amount), estimate, merchant, note}),
    /** Income in baht that is not from work. */
    earn: async (account: string, amount: number, day: string, {category = 'Salary', merchant}: {category?: string; merchant?: string} = {}) => record('income', day, account, amount, {categoryId: await idOf(category), currency: 'THB', original: amount, baht: amount, merchant}),
    /** Work that was done, entered at the API. It is paid on the same day, unless `paid` is left out. */
    work: async (account: string, amount: number, day: string, {category, currency = 'THB', paid, note = null}: {/** Its id. */ category: string; currency?: string; /** In the account, and in baht. */ paid?: [account: number, baht: number]; note?: string | null}) => {
      const workId = randomUUID();
      await command(person, 'work.create', {workId, categoryId: category, workedOn: day, accountId: account, originalCurrency: currency, originalAmount: amount, note, paid: Boolean(paid), ...(paid && {accountAmount: paid[0], bahtAmount: paid[1]})});
      return workId;
    },
    /** What is stored of the person's work: "2026-12-24 150000 THB, paid 2026-12-28 150000". */
    works: async (): Promise<string[]> => (await owner.query(`SELECT concat_ws(' ', to_char(w.worked_on, 'YYYY-MM-DD'), w.original_amount, w.original_currency) || CASE WHEN w.voided_at IS NOT NULL THEN ', deleted' ELSE '' END
      || coalesce(', paid ' || to_char(t.occurred_on, 'YYYY-MM-DD') || ' ' || (SELECT e.amount FROM app.entries e WHERE e.transaction_id = t.transaction_id), '') AS text
      FROM app.work_entries w LEFT JOIN app.transactions t ON t.transaction_id = w.work_id AND t.voided_at IS NULL WHERE w.owner_user_id = $1 ORDER BY w.created_at, w.work_id`, [userId])).rows.map(({text}) => text),
    /** Money that came back, entered at the API: the app only shows, changes and deletes what there is. */
    refund: async (account: string, amount: number, {day = localToday(), category = FOOD, note = null}: {day?: string; category?: string; note?: string | null} = {}) =>
      command(person, 'transaction.create', {transactionId: randomUUID(), kind: 'refund', occurredOn: day, accountId: account, note, categoryId: await idOf(category), originalCurrency: 'THB', originalAmount: amount, accountAmount: amount, bahtAmount: amount, isEstimate: false}),
    /** The account that is chosen for new entries. */
    prefer: async (account: string | null) => command(person, 'settings.update', {defaultAccountId: account}, {expectedVersion: (await read<{user: {version: number}}>(person, '/api/session')).user.version}),
    budget: async (from: string, amount: number | null, category = FOOD) => {
      await owner.query('INSERT INTO app.budgets (budget_id, owner_user_id, category_id, starts_on, amount) VALUES ($1, $2, $3, $4, $5)', [randomUUID(), userId, await idOf(category), `${from}-01`, amount]);
    },
    rate: async (currency: string, day: string, amount: number, baht: number) => {
      await owner.query('INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6)', [randomUUID(), currency, day, amount, baht, userId]);
    },
    /** The person's expenses and income as they are stored, in the order they came: "2026-12-24 1200 JPY 28200 Ramen", income with its name before it. */
    entries: async (): Promise<string[]> => (await owner.query("SELECT concat_ws(' ', CASE kind WHEN 'income' THEN kind END, to_char(occurred_on, 'YYYY-MM-DD'), original_amount, original_currency, baht_amount, note) AS text FROM app.transactions WHERE owner_user_id = $1 AND kind IN ('expense', 'income') ORDER BY created_at, transaction_id", [userId])).rows.map(({text}) => text),
    /** What is stored of the person's budgets: "2026-12 800000" by category, the latest change last. */
    budgets: async (): Promise<Record<string, string[]>> => Object.fromEntries((await owner.query(`SELECT c.name_en AS name, array_agg(to_char(b.starts_on, 'YYYY-MM') || ' ' || coalesce(b.amount::text, 'none') ORDER BY b.starts_on) AS rows
      FROM app.budgets b JOIN app.categories c USING (category_id) WHERE b.owner_user_id = $1 GROUP BY 1`, [userId])).rows.map(({name, rows}) => [name, rows])),
  };
}
