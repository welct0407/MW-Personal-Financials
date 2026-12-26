import assert from 'node:assert/strict';
import {createServer, get} from 'node:http';
import type {AddressInfo} from 'node:net';
import {after, before, test} from 'node:test';
import {createHandler, parseOrigins} from '../../services/api/handler.ts';
import {appVersion, buildInfo, parseVersion} from '../../services/lib/build-info.ts';

const web = 'https://dev-pf.example.test';
const server = createServer(createHandler({origins: [web]}));
let base = '';
before(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test('health answers with the build and is never cached', async () => {
  const response = await fetch(`${base}/health`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {status: 'ok', version: appVersion, commit: 'unknown'});
});
test('every API route is closed until sign-in exists, even with a token', async () => {
  for (const init of [{}, {method: 'POST'}, {headers: {authorization: 'Bearer anything'}}]) {
    const response = await fetch(`${base}/api/transactions`, init);
    assert.equal(response.status, 401);
    assert.equal((await response.json() as {code: string}).code, 'sign_in_required');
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
test('origins must be exact https origins or loopback', () => {
  assert.deepEqual(parseOrigins(` ${web}, http://127.0.0.1:5173 `), [web, 'http://127.0.0.1:5173']);
  for (const value of ['*', 'http://example.test', `${web}/`, 'null']) assert.throws(() => parseOrigins(value));
});
test('build info never echoes a malformed commit', () => {
  assert.deepEqual(buildInfo({MW_SOURCE_COMMIT: 'abcdef1'}), {version: appVersion, commit: 'abcdef1'});
  assert.deepEqual(buildInfo({MW_SOURCE_COMMIT: '<x>'}), {version: appVersion, commit: 'unknown'});
});
test('the app version must be three numbers', () => {
  assert.equal(parseVersion('1.10.0'), '1.10.0');
  for (const value of ['', '1.0', 'v1.0.0', '1.0.0-beta', 'F001']) assert.throws(() => parseVersion(value));
});
