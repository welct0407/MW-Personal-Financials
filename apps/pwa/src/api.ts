import {holdWhile} from './holds.ts';
import {Problem} from './problem.ts';
import type {Changed} from './records.ts';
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
/** One call to the API as this person. Nothing takes the page away while a change is on its way. */
export const callApi = <T>(origin: string, identity: Identity, path: string, body?: object, within = TIMEOUT_MS): Promise<T> => {
  const answer = ask<T>(origin, identity, path, body, within);
  return body ? holdWhile(answer) : answer;
};
/** Its answer is not stored in the browser's cache. */
async function ask<T>(origin: string, identity: Identity, path: string, body: object | undefined, within: number): Promise<T> {
  const until = Date.now() + within, token = await tokenOf(identity, within);
  let status = 0, answer: {code?: unknown; field?: string; current?: Changed} & T;
  try {
    const response = await fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: {Authorization: `Bearer ${token}`, ...(body && {'Content-Type': 'application/json'})},
      body: body && JSON.stringify(body),
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(Math.max(0, until - Date.now())),
    });
    answer = await response.json();
    status = response.status;
  } catch { throw new Problem(0, 'no_answer'); }
  if (status === 200) return answer;
  // An answer without a code did not come from the API.
  if (typeof answer?.code !== 'string') throw new Problem(0, 'no_answer');
  throw new Problem(status, answer.code, answer.field, answer.current);
}
