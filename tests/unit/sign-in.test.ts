import assert from 'node:assert/strict';
import {createSign, generateKeyPairSync} from 'node:crypto';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {rememberedBy} from '../../apps/pwa/src/remembered.ts';
import {verifyFirebaseClaims} from '../../services/lib/firebase-claims.ts';

const projectId = 'test-project', time = 1_800_000_000;
const good = {aud: projectId, iss: `https://securetoken.google.com/${projectId}`, sub: 'uid-1', email: ' Alex@Example.test ', email_verified: true, iat: time - 10, auth_time: time - 20, exp: time + 3000, firebase: {sign_in_provider: 'google.com'}};
const invalid = {ok: false, status: 401, code: 'session_invalid'}, unavailable = {ok: false, status: 503, code: 'session_check_unavailable'};
const check = (claims: unknown) => verifyFirebaseClaims({verifyIdToken: async () => claims, projectId, now: () => time * 1000})('Bearer x');

test('a valid Google sign-in gives the identity and the tidied email', async () => {
  assert.deepEqual(await check(good), {ok: true, subject: 'uid-1', email: 'alex@example.test'});
});
test('every wrong claim is refused', async () => {
  for (const wrong of [{aud: 'other'}, {iss: 'https://securetoken.google.com/other'}, {firebase: {sign_in_provider: 'password'}}, {firebase: undefined}, {firebase: {sign_in_provider: 'google.com', tenant: 't'}},
    {email_verified: false}, {email_verified: 'true'}, {sub: ''}, {sub: 'a b'}, {sub: 'a\u0000'}, {sub: 'x'.repeat(129)}, {exp: time}, {exp: '9'}, {iat: time + 1}, {iat: -1}, {auth_time: time}, {auth_time: undefined}]) {
    assert.deepEqual(await check({...good, ...wrong}), invalid, JSON.stringify(wrong));
  }
  assert.deepEqual(await check(null), invalid);
});
test('only a well-formed bearer token reaches the check, and revocation is checked unless a read says not to', async () => {
  const asked: boolean[] = [];
  const verify = verifyFirebaseClaims({verifyIdToken: async (_token, checkRevoked) => {asked.push(checkRevoked); return good}, projectId, now: () => time * 1000});
  for (const header of [undefined, '', 'Bearer', 'Bearer a b', 'bearer x', `Bearer ${'x'.repeat(16384)}`]) assert.deepEqual(await verify(header), {ok: false, status: 401, code: 'sign_in_required'});
  assert.deepEqual(asked, []);
  await verify('Bearer x');
  await verify('Bearer x', {});
  await verify('Bearer x', {checkRevoked: false});
  assert.deepEqual(asked, [true, true, false]);
});

// The real firebase-admin library, with only Google's key download replaced: its messages decide between 401 and 503.
const jwt = createRequire(import.meta.url)('../../node_modules/firebase-admin/lib/utils/jwt.js') as {UrlKeyFetcher: {prototype: {fetchPublicKeys: () => Promise<Record<string, string>>}}};
const auth = getAuth(initializeApp({projectId}, 'sign-in-test'));
const {privateKey, publicKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
function signed(claims: object = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const content = `${encode({alg: 'RS256', kid: 'k1', typ: 'JWT'})}.${encode({...good, iat: now - 10, auth_time: now - 10, exp: now + 3000, ...claims})}`;
  return `${content}.${createSign('RSA-SHA256').update(content).sign(privateKey).toString('base64url')}`;
}
async function withKeys(fetchPublicKeys: () => Promise<Record<string, string>>, token: string) {
  const original = jwt.UrlKeyFetcher.prototype.fetchPublicKeys;
  jwt.UrlKeyFetcher.prototype.fetchPublicKeys = fetchPublicKeys;
  try { return await verifyFirebaseClaims({verifyIdToken: value => auth.verifyIdToken(value), projectId})(`Bearer ${token}`); } finally { jwt.UrlKeyFetcher.prototype.fetchPublicKeys = original; }
}
test('with the real library a bad token is 401 and a failed key download is 503', async () => {
  const keys = async () => ({k1: publicKey.export({type: 'spki', format: 'pem'}).toString()});
  assert.equal((await withKeys(keys, signed())).ok, true);
  const past = Math.floor(Date.now() / 1000) - 100;
  for (const token of ['not-a-token', `${signed()}x`, signed({exp: past, iat: past - 100}), signed({aud: 'other'})]) assert.deepEqual(await withKeys(keys, token), invalid);
  for (const failure of [new Error('getaddrinfo ENOTFOUND www.googleapis.com'), new Error('Error fetching public keys for Google certs: <!DOCTYPE html>'), Object.assign(new Error('socket hang up'), {code: 'ECONNRESET'})]) {
    assert.deepEqual(await withKeys(() => Promise.reject(failure), signed()), unavailable);
  }
});

test('whom the sign-in left on the device is read from its own record, by id only, and any doubt is nobody', () => {
  const user = {uid: 'uid-1', email: 'alex@example.test', stsTokenManager: {accessToken: 'x', refreshToken: 'y'}, apiKey: 'key', appName: '[DEFAULT]'}, at = 'firebase:authUser:key:[DEFAULT]';
  const by = (items: Record<string, string>) => rememberedBy('key', {getItem: name => items[name] ?? null});
  assert.equal(by({[at]: JSON.stringify(user)}), 'uid-1');
  for (const [why, items] of [
    ['nothing', {}], ['another key', {'firebase:authUser:other:[DEFAULT]': JSON.stringify(user)}], ['of another app', {[at]: JSON.stringify({...user, apiKey: 'other'})}], ['another name', {[at]: JSON.stringify({...user, appName: 'x'})}],
    ['broken', {[at]: '{"uid":'}], ['a list', {[at]: '["uid-1"]'}], ['nobody', {[at]: 'null'}], ['no id', {[at]: JSON.stringify({...user, uid: 5})}], ['an empty id', {[at]: JSON.stringify({...user, uid: ''})}], ['too long', {[at]: JSON.stringify({...user, uid: 'x'.repeat(129)})}],
  ] as [string, Record<string, string>][]) assert.equal(by(items), null, why);
  assert.equal(rememberedBy('key', {getItem: () => {throw new Error('Blocked')}}), null);
});
