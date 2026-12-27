import {Problem} from './problem.ts';
import type {Changed, Command} from './records.ts';
import {codeOf, type Identity} from './sign-in.ts';

export {Problem} from './problem.ts';
export * from './records.ts';

const TIMEOUT_MS = 15_000;
const SIGN_IN_ENDED = ['auth/user-token-expired', 'auth/user-disabled', 'auth/invalid-user-token', 'auth/user-not-found'];

/** What shows the API who is asking. Getting it can need the network, too, and then takes no longer than a call may. */
export async function tokenOf(identity: Identity, within = TIMEOUT_MS): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {timer = setTimeout(() => reject(new Error('Too late')), within)});
  try { return await Promise.race([identity.token(), late]); } catch (error) {
    throw SIGN_IN_ENDED.includes(codeOf(error)) ? new Problem(401, 'session_invalid') : new Problem(0, 'not_sent');
  } finally { clearTimeout(timer); }
}
/** One call to the API as this person. Its answer is not stored in the browser's cache. */
export async function callApi<T>(origin: string, identity: Identity, path: string, command?: Command, within = TIMEOUT_MS): Promise<T> {
  const until = Date.now() + within, token = await tokenOf(identity, within);
  let status = 0, body: {code?: unknown; field?: string; current?: Changed} & T;
  try {
    const response = await fetch(origin + path, {
      method: command ? 'POST' : 'GET',
      headers: {Authorization: `Bearer ${token}`, ...(command && {'Content-Type': 'application/json'})},
      body: command && JSON.stringify(command),
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(Math.max(0, until - Date.now())),
    });
    body = await response.json();
    status = response.status;
  } catch { throw new Problem(0, 'no_answer'); }
  if (status === 200) return body;
  // An answer without a code did not come from the API.
  if (typeof body?.code !== 'string') throw new Problem(0, 'no_answer');
  throw new Problem(status, body.code, body.field, body.current);
}
