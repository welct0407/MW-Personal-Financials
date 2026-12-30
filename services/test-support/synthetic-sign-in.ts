import type {VerifyIdToken} from '../lib/firebase-claims.ts';

/**
 * Test sign-in without Google: the token is synthetic:<email>. It only replaces the signature check; the claims still pass
 * the same checks as real ones. Never in the image (.dockerignore), and refused outside the test environment (config.ts).
 */
export const syntheticVerifyIdToken = (projectId: string): VerifyIdToken => async token => {
  const email = /^synthetic:([^\s@]+@[^\s@]+)$/.exec(token)?.[1];
  if (!email) throw Object.assign(new Error('Decoding Firebase ID token failed'), {code: 'auth/argument-error'});
  const now = Math.floor(Date.now() / 1000);
  return {
    aud: projectId, iss: `https://securetoken.google.com/${projectId}`, sub: `synthetic-${email}`, email, email_verified: true,
    iat: now, auth_time: now, exp: now + 3600, firebase: {sign_in_provider: 'google.com'},
  };
};
