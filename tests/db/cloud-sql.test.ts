import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {type AddressInfo, Socket} from 'node:net';
import {after, beforeEach, mock, test} from 'node:test';
import {createHandler} from '../../services/api/handler.ts';
import {createLoanReader} from '../../services/api/loan-profit.ts';
import type {Link} from '../../services/lib/cloud-sql.ts';
import {createDatabase} from '../../services/lib/database.ts';
import {verifyFirebaseClaims} from '../../services/lib/firebase-claims.ts';
import {syntheticVerifyIdToken} from '../../services/test-support/synthetic-sign-in.ts';
import {apiSettings, connectOwner} from './connections.ts';

// Google's library is replaced; its sockets lead to the test database. Its access token is played by this password.
process.env.PGPASSWORD = apiSettings.password;
const good = () => {const socket = new Socket(), connect = socket.connect.bind(socket); socket.connect = () => connect(apiSettings.port, apiSettings.host); return socket};
const refused = () => {const socket = new Socket(); socket.connect = () => socket; setImmediate(() => socket.destroy(Object.assign(new Error('secret-detail'), {code: 'ERR_SSL_CERTIFICATE_EXPIRED'}))); return socket};
let open: () => Promise<Link>, opened = 0, closed = 0;
const link = (stream: () => Socket) => async (): Promise<Link> => {opened++; return {stream, close: () => {closed++}}};
beforeEach(() => {opened = 0; closed = 0});

const email = 'cloud@example.test', projectId = 'test-project', logged: string[] = [];
const instance = 'a-project:asia-southeast1:shared', asked: string[] = [];
const connect = () => createDatabase({instance, database: apiSettings.database, user: apiSettings.user}, name => {asked.push(name); return open()});
const database = connect();
const server = createServer(createHandler({origins: [], database, rateSource: async () => [], goldSource: async () => null, readLoan: createLoanReader(null), verify: verifyFirebaseClaims({verifyIdToken: syntheticVerifyIdToken(projectId), projectId})}));
mock.method(console, 'log', (line: string) => {logged.push(line)});
const owner = await connectOwner();
await owner.query("INSERT INTO app.users (email, display_name) VALUES ($1, 'Cloud')", [email]);
await owner.end();
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
after(async () => {server.close(); await database.end()});
const session = async () => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/session`, {headers: {authorization: `Bearer synthetic:${email}`}})).status;
const number = (each: typeof database) => each.beforeSignIn(async client => (await client.query('SELECT 9007199254740991::bigint AS n')).rows[0].n);

test('a refused access token is an outage, and the next request starts afresh without a restart', async () => {
  const refuses = Object.assign(new Error('secret-principal'), {status: 403});
  open = async () => {opened++; throw refuses};
  assert.deepEqual([await session(), await session(), opened], [503, 503, 2]);
  assert.match(logged.join('\n'), /"error":"DatabaseUnreachable","code":"HTTP 403","severity":"ERROR","event":"service_unavailable"/);
  assert.doesNotMatch(logged.join('\n'), /secret-/);
  open = link(good);
  assert.deepEqual([await session(), await session(), opened, closed], [200, 200, 3, 0]);
  assert.deepEqual(new Set(asked), new Set([instance]));
});
test('one link serves all requests, and whole numbers stay exact', async () => {
  open = link(good);
  const each = connect();
  assert.deepEqual(await Promise.all([number(each), number(each), number(each)]), Array(3).fill(Number.MAX_SAFE_INTEGER));
  await each.end();
  assert.deepEqual([opened, closed], [1, 1]);
});
test('a server that refuses the connection is an outage, tried once with a new link when the old one was in use', async () => {
  open = link(refused);
  const each = connect();
  await assert.rejects(number(each), {name: 'DatabaseUnreachable', code: 'ERR_SSL_CERTIFICATE_EXPIRED'});
  assert.deepEqual([opened, closed], [1, 1]);
  await each.end();

  // The certificate of a link that worked expires unnoticed: the person still gets an answer.
  let expired = false;
  open = link(() => expired ? refused() : good());
  const idle = connect();
  await number(idle);
  expired = true;
  open = link(good);
  // Both connections of the pool are wanted at once, so at least one is new.
  await Promise.all([number(idle), number(idle)]);
  assert.deepEqual([opened, closed], [3, 2]);
  await idle.end();
  assert.equal(closed, 3);
});
test('a login that the server refuses is an outage too', async () => {
  open = link(good);
  const each = createDatabase({instance, database: apiSettings.database, user: 'nobody@a-project.iam'}, () => open());
  await assert.rejects(number(each), {name: 'DatabaseUnreachable', code: '28P01'});
  await each.end();
});
test('a link that never opens is given up after 5 seconds, and closed if it opens later', async () => {
  let arrive = () => {};
  open = () => new Promise(resolve => {opened++; arrive = () => resolve({stream: good, close: () => {closed++}})});
  const each = connect(), started = performance.now();
  await assert.rejects(number(each), {name: 'DatabaseUnreachable'});
  assert.ok(performance.now() - started < 7000);
  assert.deepEqual([opened, closed], [1, 0]);
  arrive();
  open = link(good);
  assert.equal(await number(each), Number.MAX_SAFE_INTEGER);
  assert.deepEqual([opened, closed], [2, 1]);
  await each.end();
});
