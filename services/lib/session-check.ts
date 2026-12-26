/** Firebase Admin verifyIdToken failures that definitely mean the presented token or person is invalid. */
const DEFINITE_CODES = ['auth/id-token-expired', 'auth/id-token-revoked', 'auth/argument-error', 'auth/user-disabled', 'auth/user-not-found', 'auth/invalid-id-token'];
/**
 * firebase-admin reports a failure to fetch Google's public keys as auth/argument-error too, with the raw transport
 * message. Only the library's own token messages are definite; anything else under that code is an outage.
 */
const DEFINITE_ARGUMENT_MESSAGE = /^(?:Firebase ID token |First argument to verifyIdToken\(\)|Decoding (?:Firebase ID token|token) failed|verifyIdToken\(\) expects |The provided token must be a string)/;
export type CheckFailure = {ok: false; status: 401 | 503; code: 'sign_in_required' | 'session_invalid' | 'session_check_unavailable'};

/** Anything not definite (network, credential, key fetch, a thrown non-error) is an outage, never a sign-out. */
export function sessionCheckFailure(error: unknown): CheckFailure {
  const {code, message} = (error ?? {}) as {code?: unknown; message?: unknown};
  const definite = code === 'auth/argument-error' ? DEFINITE_ARGUMENT_MESSAGE.test(String(message ?? '')) : typeof code === 'string' && DEFINITE_CODES.includes(code);
  return definite ? {ok: false, status: 401, code: 'session_invalid'} : {ok: false, status: 503, code: 'session_check_unavailable'};
}
