import pg from 'pg';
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

/**
 * The pool stays in here: every query runs in a transaction that says who is asking, or that nobody is known yet and so
 * shows no one's data. The ids last only for that transaction, so a connection never carries one person to the next.
 */
export function createDatabase(settings: Config['database']) {
  const pool = new pg.Pool({...settings, types, max: 2, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30_000, keepAlive: true, statement_timeout: 5000, query_timeout: 7000});
  // Without a listener a dropped connection would stop the process. The query in flight still fails to its caller, and
  // the pool discards the client.
  pool.on('error', () => {});
  pool.on('connect', client => {client.on('error', () => {})});

  async function inTransaction<T>(mode: 'READ ONLY' | 'READ WRITE', ids: {userId?: string; viewUserId?: string; requestId?: string}, work: (client: Client) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    let broken = false;
    try {
      await client.query(`BEGIN ISOLATION LEVEL READ COMMITTED ${mode}`);
      await client.query("SELECT set_config('app.user_id', $1, true), set_config('app.view_user_id', $2, true), set_config('app.request_id', $3, true)", [ids.userId ?? '', ids.viewUserId ?? '', ids.requestId ?? '']);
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
    /** Always as the person themselves; the ids also go to the audit log. */
    write: <T>(userId: string, requestId: string | undefined, work: (client: Client) => Promise<T>) => inTransaction('READ WRITE', {userId, requestId}, work),
    end: () => pool.end(),
  };
}

/** The SQLSTATE or system code of a database failure. */
export const failureCode = (error: unknown): string | undefined => {
  const code = (error as {code?: unknown} | null)?.code;
  return typeof code === 'string' ? code : undefined;
};
/** True when the database could not be reached or was too busy, so trying again later may work. */
export function isOutage(error: unknown): boolean {
  const code = failureCode(error);
  if (code !== undefined) return /^(?:08|40|53|57)...$|^E[A-Z]{3,}$/.test(code);
  return error instanceof Error && /timeout|Connection terminated|not queryable|connection error/i.test(error.message);
}
