import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {after, mock} from 'node:test';
import type {GoldSource} from '../../services/api/gold-price.ts';
import {createHandler} from '../../services/api/handler.ts';
import {createLoanReader, type LoanReader} from '../../services/api/loan-profit.ts';
import type {RateSource} from '../../services/api/online-rates.ts';
import {createDatabase} from '../../services/lib/database.ts';
import {verifyFirebaseClaims} from '../../services/lib/firebase-claims.ts';
import {syntheticVerifyIdToken} from '../../services/test-support/synthetic-sign-in.ts';
import {apiSettings, connectOwner} from './connections.ts';

export type Row = Record<string, string | number | boolean | null>;
export type Transaction = Row & {entries: {lineNo: number; accountId: string; amount: number}[]};
export type Month = Row & {categories: Row[]; totals: {budget: number; spent: number}};
export type Body = Record<'code' | 'field', string | undefined> & Record<'record' | 'current', Transaction> & Record<'user' | 'viewing', Row>
  & Record<'accounts' | 'gold' | 'categories' | 'rates' | 'people' | 'viewers' | 'currencies', Row[]> & {transactions: Transaction[]; nextCursor: string | null; replayed?: boolean; estimateCount: number; netWorth: {total: number | null; rateOn: string | null; withoutRate: string[]}};
export type Answer = {status: number; body: Body};

/** The real API on a free port with the test database. The test files run side by side, so each uses its own emails. */
export async function startApi(mainEmail: string, rateSource: RateSource = async () => [], readLoan: LoanReader = createLoanReader(null), goldSource: GoldSource = async () => null) {
  const projectId = 'test-project', database = createDatabase(apiSettings), logged: string[] = [];
  const server = createServer(createHandler({origins: [], database, rateSource, goldSource, readLoan, verify: verifyFirebaseClaims({verifyIdToken: syntheticVerifyIdToken(projectId), projectId})}));
  // Without the request's own random id: now and then its digits are those of an amount that must not be there.
  mock.method(console, 'log', (line: string) => {logged.push(line.replace(/(?<=^\{"requestId":")[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}(?=")/, 'id'))});
  const owner = await connectOwner();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  after(async () => {server.close(); await database.end(); await owner.end()});

  async function call(path: string, init: RequestInit = {}, email = mainEmail): Promise<Answer> {
    const response = await fetch(`${base}${path}`, {...init, headers: {authorization: `Bearer synthetic:${email}`, ...init.headers}});
    return {status: response.status, body: await response.json() as Body};
  }
  const post = (command: unknown, email = mainEmail) => call('/api/commands', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(command)}, email);
  const runAs = (email: string, operation: string, data: object, expectedVersion?: number, requestId: string = randomUUID()) => post({requestId, operation, data, expectedVersion}, email);
  return {
    database, logged, call, post, runAs,
    run: (operation: string, data: object, expectedVersion?: number, requestId?: string) => runAs(mainEmail, operation, data, expectedVersion, requestId),
    find: (body: unknown, email = mainEmail, query = '') => call(`/api/rates/find${query}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)}, email),
    addPerson: async (email: string, name: string, more: {active?: boolean; isSuper?: boolean} = {}): Promise<string> =>
      (await owner.query('INSERT INTO app.users (email, display_name, active, is_super) VALUES ($1, $2, $3, $4) RETURNING user_id', [email, name, more.active ?? true, more.isSuper ?? false])).rows[0].user_id,
    /** Counts rows as the owner role, behind the API. */
    count: async (sql: string, values: unknown[] = []): Promise<number> => (await owner.query(`SELECT count(*)::int AS n FROM app.${sql}`, values)).rows[0].n,
    asOwner: async (sql: string, values: unknown[] = []) => (await owner.query(sql, values)).rows,
  };
}
export const account = (name: string, more: object = {}) => ({accountId: randomUUID() as string, name, accountType: 'bank', currency: 'THB', ...more});
