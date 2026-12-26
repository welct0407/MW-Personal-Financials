import pg from 'pg';
import type {Config} from './config.ts';

export type Pool = pg.Pool;
export type Client = pg.PoolClient;

export function createPool(database: Config['database']): Pool {
  const pool = new pg.Pool({...database, max: 2, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30_000, keepAlive: true, statement_timeout: 5000, query_timeout: 7000});
  // Without a listener a dropped connection would stop the process. The query in flight still fails to its caller, and
  // the pool discards the client.
  pool.on('error', () => {});
  pool.on('connect', client => {client.on('error', () => {})});
  return pool;
}

/** Runs the work in one transaction that carries the person and the request for the audit log. */
export async function inTransaction<T>(pool: Pool, audit: {userId: string; requestId?: string}, work: (client: Client) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true), set_config('app.request_id', $2, true)", [audit.userId, audit.requestId ?? '']);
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
