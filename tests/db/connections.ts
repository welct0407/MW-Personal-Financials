import pg from 'pg';

const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Run these tests through scripts/db-test.sh (${name} is not set)`);
  return value;
};
const target = {host: need('DB_HOST'), port: Number(need('DB_PORT')), database: need('DB_NAME')};
if (target.database !== 'personal_financials_test') throw new Error('These tests only use the throwaway test database');

export const apiSettings = {...target, user: need('DB_USER'), password: need('DB_PASSWORD')};
export const ownerRole = need('DB_OWNER_ROLE');
/** The owner role, as the migration runner uses it: it sets up people and looks behind the API. */
export async function connectOwner(): Promise<pg.Client> {
  const client = new pg.Client({...target, user: need('DB_MIGRATOR_USER'), password: need('DB_MIGRATOR_PASSWORD')});
  await client.connect();
  await client.query(`SET ROLE ${client.escapeIdentifier(ownerRole)}`);
  return client;
}
export async function connectApi(): Promise<pg.Client> {
  const client = new pg.Client(apiSettings);
  await client.connect();
  return client;
}
