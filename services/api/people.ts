import type {Database} from '../lib/database.ts';
import type {Verify} from '../lib/firebase-claims.ts';
import {Refusal} from '../lib/refusal.ts';

export type User = {userId: string; displayName: string; email: string; defaultCurrency: string; language: 'en' | 'th'; isSuper: boolean; version: number};
export const USER_COLUMNS = 'user_id AS "userId", display_name AS "displayName", email, default_currency AS "defaultCurrency", language, is_super AS "isSuper", version';

/**
 * The only step that runs before the person is known. It reads the list of people and nothing else.
 * The signed-in person, looked up on every request. Someone on the list is tied to their Google identity at the first
 * sign-in; after that the identity must match, and the email must still be the listed one.
 */
export async function signedInUser(database: Database, verify: Verify, authorization: string | undefined, checkRevoked: boolean): Promise<User> {
  const check = async (revoked: boolean) => {
    const result = await verify(authorization, {checkRevoked: revoked});
    if (!result.ok) throw new Refusal(result.status, result.code);
    return result;
  };
  const {subject, email} = await check(checkRevoked);
  const lookUp = async () => {
    const {rows} = await database.beforeSignIn(client =>
      client.query(`SELECT ${USER_COLUMNS}, firebase_uid AS uid, active, row_security_active('app.transactions') AS guarded FROM app.users WHERE firebase_uid = $1 OR email = $2`, [subject, email]));
    // A login that the row policies do not bind would show everyone's data.
    if (rows.some(({guarded}) => !guarded)) throw new Error('The API database login passes by the row policies');
    const row = rows.length === 1 && rows[0].active && rows[0].email === email ? rows[0] : undefined;
    if (!row || (row.uid !== null && row.uid !== subject)) throw new Refusal(403, 'not_allowed');
    const {uid, active, guarded, ...user} = row;
    return {user: user as User, bound: uid !== null};
  };
  const found = await lookUp();
  if (found.bound) return found.user;
  if (!checkRevoked) await check(true);
  await database.write(found.user.userId, undefined, client =>
    client.query('UPDATE app.users SET firebase_uid = $1, version = version + 1 WHERE email = $2 AND firebase_uid IS NULL AND active', [subject, email]));
  // Read again: a second request may have made the tie first.
  const bound = await lookUp();
  if (!bound.bound) throw new Refusal(403, 'not_allowed');
  return bound.user;
}
