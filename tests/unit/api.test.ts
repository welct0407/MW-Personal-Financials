import assert from 'node:assert/strict';
import {createServer, get} from 'node:http';
import type {AddressInfo} from 'node:net';
import {after, before, test} from 'node:test';
import {createHandler} from '../../services/api/handler.ts';
import {createLoanReader} from '../../services/api/loan-profit.ts';
import {appVersion, buildInfo, parseVersion} from '../../services/lib/build-info.ts';
import {createDatabase, isOutage} from '../../services/lib/database.ts';
import {verifyFirebaseClaims} from '../../services/lib/firebase-claims.ts';
import {syntheticVerifyIdToken} from '../../services/test-support/synthetic-sign-in.ts';

const web = 'https://dev-pf.example.test';
const verifyIdToken = syntheticVerifyIdToken('test-project');
const verify = verifyFirebaseClaims({projectId: 'test-project', verifyIdToken: async (token, checkRevoked) => {
  if (token === 'outage') throw new Error('getaddrinfo ENOTFOUND');
  return verifyIdToken(token, checkRevoked);
}});
// Nothing listens on port 1, so these tests also show that no database is needed to refuse someone.
const database = createDatabase({host: '127.0.0.1', port: 1, database: 'none', user: 'none', password: undefined});
const server = createServer(createHandler({origins: [web], verify, database, rateSource: async () => [], goldSource: async () => null, readLoan: createLoanReader(null)}));
let base = '';
before(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {server.close(); await database.end()});

test('health answers with the build and is never cached', async () => {
  const response = await fetch(`${base}/health`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {status: 'ok', version: appVersion, commit: 'unknown'});
});
test('every API route refuses a request without a valid sign-in', async () => {
  for (const path of ['session', 'accounts', 'categories', 'transactions', 'rate-hint', 'loan-profit', 'accounts?as=x', 'loan-profit?as=x', 'month', 'transactions/search', 'transactions/search?as=x', 'commands', 'rates/find', 'unknown']) for (const method of ['GET', 'POST', 'DELETE']) {
    for (const [authorization, status, code] of [[undefined, 401, 'sign_in_required'], ['Basic x', 401, 'sign_in_required'], ['Bearer anything', 401, 'session_invalid'], ['Bearer outage', 503, 'session_check_unavailable']] as const) {
      const response = await fetch(`${base}/api/${path}`, {method, headers: authorization ? {authorization} : {}});
      assert.equal(response.status, status);
      assert.equal((await response.json() as {code: string}).code, code);
    }
  }
});
test('a database outage is 503, not a sign-out', async () => {
  const response = await fetch(`${base}/api/session`, {headers: {authorization: 'Bearer synthetic:alex@example.test'}});
  assert.equal(response.status, 503);
  assert.equal((await response.json() as {code: string}).code, 'service_unavailable');
});
test('without credentials for the shared server the answer is 503 too, from Google\'s own library', async () => {
  const before = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  process.env.GOOGLE_APPLICATION_CREDENTIALS = '/nonexistent';
  const shared = createDatabase({instance: 'a-project:asia-southeast1:shared', database: 'none', user: 'none@a-project.iam'});
  try {
    for (let time = 0; time < 2; time++) await assert.rejects(shared.beforeSignIn(async () => {}), error => isOutage(error) && (error as Error).name === 'DatabaseUnreachable' && /credential|nonexistent/i.test(String((error as Error).cause)));
  } finally {
    if (before === undefined) delete process.env.GOOGLE_APPLICATION_CREDENTIALS; else process.env.GOOGLE_APPLICATION_CREDENTIALS = before;
    await shared.end();
  }
});
test('a malformed request path gets 404 and the server keeps running', async () => {
  const status = await new Promise(resolve => get({port: new URL(base).port, host: '127.0.0.1', path: '//'}, response => {response.resume(); resolve(response.statusCode)}));
  assert.equal(status, 404);
  assert.equal((await fetch(`${base}/health`)).status, 200);
});
test('only the listed web origin may call from a browser', async () => {
  const allowed = await fetch(`${base}/health`, {headers: {origin: web}});
  assert.equal(allowed.headers.get('access-control-allow-origin'), web);
  const denied = await fetch(`${base}/health`, {headers: {origin: 'https://lm.mw-credit.com'}});
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
});
test('preflight grants only listed methods and headers', async () => {
  const ask = (method: string, headers: string) => fetch(`${base}/api/x`, {method: 'OPTIONS', headers: {origin: web, 'access-control-request-method': method, 'access-control-request-headers': headers}});
  assert.equal((await ask('POST', 'Authorization, Content-Type')).status, 204);
  assert.equal((await ask('DELETE', '')).status, 403);
  assert.equal((await ask('GET', 'x-other')).status, 403);
});
test('build info never echoes a malformed commit', () => {
  assert.deepEqual(buildInfo({MW_SOURCE_COMMIT: 'abcdef1'}), {version: appVersion, commit: 'abcdef1'});
  assert.deepEqual(buildInfo({MW_SOURCE_COMMIT: '<x>'}), {version: appVersion, commit: 'unknown'});
});
test('the app version must be three numbers', () => {
  assert.equal(parseVersion('1.10.0'), '1.10.0');
  for (const value of ['', '1.0', 'v1.0.0', '1.0.0-beta', 'F001']) assert.throws(() => parseVersion(value));
});
