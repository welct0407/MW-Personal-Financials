import {type CheckFailure, sessionCheckFailure} from './session-check.ts';

/** Firebase Admin's cryptographic check, never decoded browser claims. */
export type VerifyIdToken = (token: string, checkRevoked: boolean) => Promise<unknown>;
export type Verified = {ok: true; subject: string; email: string};
export type Verify = (authorization: string | undefined, options?: {checkRevoked?: boolean}) => Promise<Verified | CheckFailure>;
type Claims = {aud?: unknown; iss?: unknown; sub?: unknown; exp?: unknown; iat?: unknown; auth_time?: unknown; email?: unknown; email_verified?: unknown; firebase?: {tenant?: unknown; sign_in_provider?: unknown}};
const isTime = (value: unknown): value is number => Number.isSafeInteger(value);
const hasSpaceOrControl = (value: string) => /\s/.test(value) || [...value].some(character => character < ' ' || character === '\x7f');

/**
 * The strict ID-token check, with the MW Credit App's behaviour (services/lib/firebase-claims.mjs): Google sign-in only,
 * verified email, this project only. It checks revocation (one round trip) unless the caller passes exactly
 * {checkRevoked: false}, which only reads do.
 */
export function verifyFirebaseClaims({verifyIdToken, projectId, now = Date.now}: {verifyIdToken: VerifyIdToken; projectId: string; now?: () => number}): Verify {
  const issuer = `https://securetoken.google.com/${projectId}`;
  return async (authorization, {checkRevoked = true} = {}) => {
    if (typeof authorization !== 'string' || authorization.length > 16384 || !/^Bearer [^\s]+$/.test(authorization)) return {ok: false, status: 401, code: 'sign_in_required'};
    let c: Claims | null | undefined;
    try { c = await verifyIdToken(authorization.slice(7), checkRevoked !== false) as Claims; } catch (error) { return sessionCheckFailure(error); }
    const time = Math.floor(now() / 1000);
    if (!c || c.aud !== projectId || c.iss !== issuer || c.firebase?.tenant !== undefined || c.firebase?.sign_in_provider !== 'google.com' || c.email_verified !== true
      || typeof c.sub !== 'string' || !c.sub || c.sub.length > 128 || hasSpaceOrControl(c.sub)
      || !isTime(c.exp) || c.exp <= time || !isTime(c.iat) || c.iat < 0 || c.iat > time || c.iat >= c.exp
      || !isTime(c.auth_time) || c.auth_time < 0 || c.auth_time > c.iat) return {ok: false, status: 401, code: 'session_invalid'};
    return {ok: true, subject: c.sub, email: typeof c.email === 'string' ? c.email.trim().toLowerCase() : ''};
  };
}
