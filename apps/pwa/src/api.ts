import {codeOf, type Identity} from './sign-in.ts';

export type User = {userId: string; displayName: string; email: string; defaultCurrency: string; language: 'en' | 'th'; version: number};
export type Person = {userId: string; displayName: string};
export type Currency = {code: string; exponent: number; nameEn: string; nameTh: string};
export const ACCOUNT_TYPES = ['cash', 'bank', 'card', 'loan', 'other'] as const;
export type Account = {accountId: string; name: string; accountType: (typeof ACCOUNT_TYPES)[number]; ownerUserId: string | null; currency: string; archivedAt: string | null; version: number};
export type Kind = 'expense' | 'income';
export type Category = {categoryId: string; kind: Kind; nameEn: string | null; nameTh: string | null; sortOrder: number; archivedAt: string | null; version: number};

export type Change = {operation: string; data: Record<string, string | null>; expectedVersion?: number};
export type Command = Change & {requestId: string};
export type Changed = User | Account | Category;

/** A call that did not succeed. Status 0 means that no usable answer came back. */
export class Problem extends Error {
  readonly status: number;
  readonly code: string;
  readonly field: string | undefined;
  /** The latest saved record, with a version conflict. */
  readonly current: Changed | undefined;
  constructor(status: number, code: string, field?: string, current?: Changed) {
    super(code);
    this.status = status;
    this.code = code;
    this.field = field;
    this.current = current;
  }
  /** The change may have been saved: only the same request, sent again, can tell. */
  get unknown(): boolean {return this.status < 400 || this.status >= 500 || this.status === 408 || this.status === 429}
}

const TIMEOUT_MS = 15_000;
const SIGN_IN_ENDED = ['auth/user-token-expired', 'auth/user-disabled', 'auth/invalid-user-token', 'auth/user-not-found'];

/** One call to the API as this person. Nothing is stored on the device or in the browser's cache. */
export async function callApi<T>(origin: string, identity: Identity, path: string, command?: Command): Promise<T> {
  let token: string;
  try { token = await identity.token(); } catch (error) {
    throw SIGN_IN_ENDED.includes(codeOf(error)) ? new Problem(401, 'session_invalid') : new Problem(0, 'no_answer');
  }
  let status = 0, body: {code?: unknown; field?: string; current?: Changed} & T;
  try {
    const response = await fetch(origin + path, {
      method: command ? 'POST' : 'GET',
      headers: {Authorization: `Bearer ${token}`, ...(command && {'Content-Type': 'application/json'})},
      body: command && JSON.stringify(command),
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await response.json();
    status = response.status;
  } catch { throw new Problem(0, 'no_answer'); }
  if (status === 200) return body;
  // An answer without a code did not come from the API.
  if (typeof body?.code !== 'string') throw new Problem(0, 'no_answer');
  throw new Problem(status, body.code, body.field, body.current);
}
