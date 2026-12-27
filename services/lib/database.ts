import pg from 'pg';
import {createDialer, openCloudSql} from './cloud-sql.ts';
import type {Config} from './config.ts';

export type Client = Pick<pg.PoolClient, 'query'>;
/** The signed-in person, and for a super user the person they are looking at. The row policies go by these two ids. */
export type Who = {userId: string; viewUserId?: string};
export type Database = ReturnType<typeof createDatabase>;

/** Amounts are BIGINT. One that a JavaScript number cannot hold exactly is an error, never a rounded value. */
function exactInteger(value: string): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new RangeError('A stored whole number is too large');
  return number;
}
const types = {getTypeParser: ((oid: number, format?: 'text') => oid === pg.types.builtins.INT8 ? exactInteger : pg.types.getTypeParser(oid, format)) as typeof pg.types.getTypeParser};

const CONNECT_MS = 5000;
/** No connection could be made, whatever the reason (network, certificate, access token, login): an outage to the caller. */
class Unreachable extends Error {
  override name = 'DatabaseUnreachable';
  readonly code: string | undefined;
  constructor(cause: unknown) {
    super('The database cannot be reached', {cause});
    const {status} = (cause ?? {}) as {status?: unknown};
    this.code = failureCode(cause) ?? (typeof status === 'number' ? `HTTP ${status}` : undefined);
  }
}

/**
 * The pool stays in here: every query runs in a transaction that says who is asking, or that nobody is known yet and so
 * shows no one's data. The ids last only for that transaction, so a connection never carries one person to the next.
 */
export function createDatabase(settings: Config['database'], openLink = openCloudSql) {
  const {instance, ...login} = settings, dialer = instance === undefined ? null : createDialer(() => openLink(instance), CONNECT_MS);
  const pool = new pg.Pool({...login, ...(dialer && {stream: dialer.stream}), types, max: 2, connectionTimeoutMillis: CONNECT_MS, idleTimeoutMillis: 30_000, keepAlive: true, statement_timeout: 5000, query_timeout: 7000});
  // Without a listener a dropped connection would stop the process. The query in flight still fails to its caller, and
  // the pool discards the client.
  pool.on('error', () => {});
  pool.on('connect', client => {client.on('error', () => {})});

  async function connect(): Promise<pg.PoolClient> {
    for (let again = false; ; again = true) {
      const attempt = dialer?.use(), reused = Boolean(attempt?.link);
      try {
        await attempt?.ready;
        return await pool.connect();
      } catch (error) {
        if (attempt) dialer?.drop(attempt);
        // Cloud Run gives an idle copy hardly any processor time, so the certificate of a known link may have expired
        // unnoticed. Nothing was sent yet, so trying once more with a new link is safe. After a timeout it takes too long.
        if (again || !reused || (error instanceof Error && /timeout/i.test(error.message))) throw new Unreachable(error);
      }
    }
  }
  async function inTransaction<T>(mode: 'READ ONLY' | 'READ WRITE', ids: {userId?: string; viewUserId?: string; requestId?: string; actUserId?: string}, work: (client: Client) => Promise<T>): Promise<T> {
    const client = await connect();
    let broken = false;
    try {
      await client.query(`BEGIN ISOLATION LEVEL READ COMMITTED ${mode}`);
      await client.query("SELECT set_config('app.user_id', $1, true), set_config('app.view_user_id', $2, true), set_config('app.request_id', $3, true), set_config('app.act_user_id', $4, true)", [ids.userId ?? '', ids.viewUserId ?? '', ids.requestId ?? '', ids.actUserId ?? '']);
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      // A connection that cannot roll back is in an unknown state and is not used again.
      await client.query('ROLLBACK').catch(() => {broken = true});
      throw error;
    } finally {
      client.release(broken);
    }
  }
  return {
    /** For finding out who is asking. The row policies show nobody's data here. */
    beforeSignIn: <T>(work: (client: Client) => Promise<T>) => inTransaction('READ ONLY', {}, work),
    read: <T>({userId, viewUserId}: Who, work: (client: Client) => Promise<T>) => inTransaction('READ ONLY', {userId, viewUserId}, work),
    /** As the person themselves or, for a super user, as the person in `actUserId`. The ids also go to the audit log. */
    write: <T>(userId: string, requestId: string | undefined, work: (client: Client) => Promise<T>, actUserId?: string) => inTransaction('READ WRITE', {userId, requestId, actUserId}, work),
    end: async (): Promise<void> => {
      try { await pool.end(); } finally { dialer?.close(); }
    },
  };
}

/** The SQLSTATE or system code of a database failure. */
export const failureCode = (error: unknown): string | undefined => {
  const code = (error as {code?: unknown} | null)?.code;
  return typeof code === 'string' ? code : undefined;
};
/** True when the database could not be reached or was too busy, so trying again later may work. */
export function isOutage(error: unknown): boolean {
  if (error instanceof Unreachable) return true;
  const code = failureCode(error);
  if (code !== undefined) return /^(?:08|40|53|57)...$|^E[A-Z]{3,}$/.test(code);
  return error instanceof Error && /timeout|Connection terminated|not queryable|connection error/i.test(error.message);
}
