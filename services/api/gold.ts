import type {Client} from '../lib/database.ts';
import {invalid, Refusal} from '../lib/refusal.ts';
import {isDate, isUuid} from './formats.ts';

/** Its unit, which stands among the currencies. One baht of gold has a thousand parts. */
export const GOLD = 'GLD';

/** Gold that came (above 0) or went, and what was paid or received for it in all. */
export type Movement = {id: string; weight: number; money: number};
/** What is left: the weight, and what was paid for that. */
export type Held = {weight: number; cost: number};

/**
 * Goes through what happened in one account, in its order: a purchase adds its weight and what was paid. A sale takes its share
 * of the cost away, by weight, and what was received above that is its profit. Everything is exact but that share, which is
 * rounded to satang, half up. When all the weight is gone nothing is left of the cost either.
 */
export function averageCost(movements: readonly Movement[]): Held & {profits: Map<string, number>} {
  const profits = new Map<string, number>();
  let weight = 0n, cost = 0n;
  for (const {id, weight: moved, money} of movements) {
    if (moved < 0) {
      const sold = BigInt(-moved), share = sold >= weight ? cost : (2n * cost * sold + weight) / (2n * weight);
      weight = sold >= weight ? 0n : weight - sold;
      cost -= share;
      profits.set(id, Number(BigInt(money) - share));
    } else {
      weight += BigInt(moved);
      cost += BigInt(money);
    }
  }
  return {weight: Number(weight), cost: Number(cost), profits};
}

// By day, what was bought before what was sold, and then by when it was entered.
const MOVEMENTS = `SELECT t.transaction_id AS id, e.account_id AS "accountId", e.amount AS weight, coalesce(t.baht_amount, abs(paid.amount)) AS money
  FROM app.accounts a JOIN app.entries e USING (account_id) JOIN app.transactions t USING (transaction_id) LEFT JOIN app.entries paid ON paid.transaction_id = e.transaction_id AND paid.line_no <> e.line_no
  WHERE a.owner_user_id = app.person() AND a.currency = '${GOLD}' AND t.voided_at IS NULL`;
const IN_ORDER = 'ORDER BY t.occurred_on, e.amount < 0, t.created_at, t.transaction_id';

/** What each of the person's gold accounts holds and cost, and the profit of each sale. */
async function goldOf(client: Client): Promise<{held: Map<string, Held>; profits: Map<string, number>}> {
  const {rows} = await client.query(`${MOVEMENTS} ${IN_ORDER}`), all = [...new Set(rows.map(({accountId}) => accountId as string))].map(id => ({id, ...averageCost(rows.filter(({accountId}) => accountId === id))}));
  return {held: new Map(all.map(({id, weight, cost}) => [id, {weight, cost}])), profits: new Map(all.flatMap(({profits}) => [...profits]))};
}
/** With what the gold that is left in each account was paid. */
export async function withCosts<T extends {accountId: string}>(client: Client, accounts: T[]): Promise<(T & {cost: number})[]> {
  if (!accounts.length) return [];
  const {held} = await goldOf(client);
  return accounts.map(account => ({...account, cost: held.get(account.accountId)?.cost ?? 0}));
}
/** With the profit of each sale of gold among them. */
export async function withProfits<T extends {transactionId: string; goldPrice: number | null}>(client: Client, transactions: T[]): Promise<T[]> {
  if (!transactions.some(({goldPrice}) => goldPrice !== null)) return transactions;
  const {profits} = await goldOf(client);
  return transactions.map(item => profits.has(item.transactionId) ? {...item, profit: profits.get(item.transactionId)} : item);
}

/** What an account holds just before a sale on the day `on`, and what was paid for that. `except` is the sale itself when it is changed. */
export async function readGoldCost(client: Client, _user: object, query: URLSearchParams): Promise<object> {
  const {accountId, on, except, ...more} = Object.fromEntries(query);
  if (Object.keys(more).length || new Set(query.keys()).size !== [...query.keys()].length) throw invalid('query');
  if (!isUuid(accountId)) throw invalid('accountId');
  if (!isDate(on)) throw invalid('on');
  if (except !== undefined && !isUuid(except)) throw invalid('except');
  if (!(await client.query(`SELECT 1 FROM app.accounts WHERE account_id = $1 AND owner_user_id = app.person() AND currency = '${GOLD}'`, [accountId])).rowCount) throw new Refusal(404, 'not_found', {field: 'accountId'});
  // One that is changed keeps its place among the sales of its day.
  const {rows} = await client.query(`${MOVEMENTS} AND e.account_id = $1 AND t.transaction_id IS DISTINCT FROM $3::uuid AND (t.occurred_on < $2::date OR (t.occurred_on = $2::date AND (e.amount > 0 OR $3::uuid IS NULL
    OR (t.created_at, t.transaction_id) < (SELECT own.created_at, own.transaction_id FROM app.transactions own WHERE own.transaction_id = $3::uuid)))) ${IN_ORDER}`, [accountId, on, except ?? null]), {weight, cost} = averageCost(rows);
  return {weight, cost};
}
