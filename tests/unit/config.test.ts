import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {test} from 'node:test';
import {loadConfig, parseOrigins} from '../../services/lib/config.ts';

const web = 'https://dev-pf.example.test';
const good = {APP_ENV: 'test', WEB_ORIGINS: web, FIREBASE_PROJECT_ID: 'test-project', DB_HOST: '127.0.0.1', DB_NAME: 'personal_financials_test', DB_USER: 'pf_test_api', DB_PASSWORD: 'secret-value'};

test('origins must be exact https origins or loopback', () => {
  assert.deepEqual(parseOrigins(` ${web}, http://127.0.0.1:5173 `), [web, 'http://127.0.0.1:5173']);
  for (const value of ['*', 'http://example.test', `${web}/`, 'null']) assert.throws(() => parseOrigins(value));
});
test('every required setting must be there', () => {
  assert.equal(loadConfig(good).authMode, 'firebase');
  for (const name of ['APP_ENV', 'WEB_ORIGINS', 'FIREBASE_PROJECT_ID', 'DB_HOST', 'DB_NAME', 'DB_USER']) {
    assert.throws(() => loadConfig({...good, [name]: undefined}), new RegExp(name));
    assert.throws(() => loadConfig({...good, [name]: ''}), new RegExp(name));
  }
});
test('each environment opens only its own database, on this machine', () => {
  for (const wrong of [{DB_NAME: 'personal_financials_prod'}, {APP_ENV: 'dev'}, {DB_HOST: '10.0.0.5'}, {DB_HOST: 'db.example.test'}, {DB_PORT: '0'}, {PORT: 'x'}]) assert.throws(() => loadConfig({...good, ...wrong}));
  assert.deepEqual(loadConfig({...good, APP_ENV: 'prod', DB_NAME: 'personal_financials_prod', DB_HOST: '/run/postgresql'}).database, {database: 'personal_financials_prod', user: 'pf_test_api', host: '/run/postgresql', port: 5432, password: 'secret-value'});
});

/** What infrastructure/app/main.tf gives the DEV service. */
const deployed = {APP_ENV: 'dev', WEB_ORIGINS: 'https://dev-wallet.mw-credit.com,https://mw-personal-financials-dev-737787224638.web.app', FIREBASE_PROJECT_ID: 'clever-oasis-508610-n7',
  DB_INSTANCE: 'clever-oasis-508610-n7:asia-southeast1:mw-credit-pg-20261017', DB_NAME: 'personal_financials_dev', DB_USER: 'mw-pf-api-dev@clever-oasis-508610-n7.iam'};
test('the settings of the deployed service are complete, and lead to the shared server without a password', () => {
  const [, always = '', more = ''] = readFileSync('infrastructure/app/main.tf', 'utf8').match(/dynamic "env"[\s\S]*?for_each = merge\(\{([\s\S]*?)\n {8}\}, (.*)\)\n/) ?? [];
  assert.deepEqual([...always.matchAll(/^ +([A-Z_]+) +=/gm)].map(([, name]) => name).sort(), Object.keys(deployed).sort());
  // The only ones that can be there or not. They are there only when they were given.
  assert.equal(more, 'var.loan_read_origin == null ? {} : { LOAN_READ_ORIGIN = var.loan_read_origin }, var.loan_cash_person == null ? {} : { LOAN_CASH_PERSON = var.loan_cash_person }');
  const {appEnv, authMode, origins, database} = loadConfig(deployed);
  assert.deepEqual([appEnv, authMode, origins.length], ['dev', 'firebase', 2]);
  assert.deepEqual(database, {database: deployed.DB_NAME, user: deployed.DB_USER, instance: deployed.DB_INSTANCE});
});
const LOAN_DEV = 'https://mw-credit-app-command-dev-pvrgvyg3oq-as.a.run.app';
test('the loan app is asked at one address in DEV and on this machine in a test, and nowhere else', () => {
  const prod = {...deployed, APP_ENV: 'prod', DB_NAME: 'personal_financials_prod'};
  // It is what the infrastructure allows, too.
  assert.ok(readFileSync('infrastructure/app/main.tf', 'utf8').includes(`var.loan_read_origin == "${LOAN_DEV}"`));
  for (const settings of [good, deployed, prod]) assert.equal(loadConfig(settings).loanReadOrigin, null);
  assert.equal(loadConfig({...deployed, LOAN_READ_ORIGIN: LOAN_DEV}).loanReadOrigin, LOAN_DEV);
  assert.equal(loadConfig({...good, LOAN_READ_ORIGIN: 'http://127.0.0.1:4999'}).loanReadOrigin, 'http://127.0.0.1:4999');
  const wrong = ['', ' ', `${LOAN_DEV}/`, `${LOAN_DEV}/api`, `${LOAN_DEV}:443`, ` ${LOAN_DEV}`, LOAN_DEV.toUpperCase(), LOAN_DEV.replace('https', 'http'), LOAN_DEV.replace('dev', 'prod'), LOAN_DEV.replace('command', 'read'), 'https://example.test'];
  const cases: [Record<string, string>, string[]][] = [[prod, [...wrong, LOAN_DEV, 'http://127.0.0.1:4999']], [deployed, [...wrong, 'http://127.0.0.1:4999']],
    [good, [...wrong, LOAN_DEV, 'http://127.0.0.1', 'http://127.0.0.1:99999', 'http://127.0.0.1:4999/', 'http://127.0.0.1:4999@example.test', 'http://127.0.0.10:4999', 'https://127.0.0.1:4999']]];
  for (const [settings, values] of cases) for (const LOAN_READ_ORIGIN of values) {
    assert.throws(() => loadConfig({...settings, LOAN_READ_ORIGIN}), {message: 'Missing or invalid settings: LOAN_READ_ORIGIN'}, `${settings.APP_ENV} ${LOAN_READ_ORIGIN}`);
  }
});
test('what the loan business owes is asked for one person at most, and only where the loan app is asked', () => {
  const prod = {...deployed, APP_ENV: 'prod', DB_NAME: 'personal_financials_prod'}, LOAN_CASH_PERSON = '3f0e2f2a-5b1c-4d7e-8a9b-0c1d2e3f4a5b', local = 'http://127.0.0.1:4999';
  for (const settings of [good, deployed, prod, {...deployed, LOAN_READ_ORIGIN: LOAN_DEV}]) assert.equal(loadConfig(settings).loanCashPerson, null);
  for (const settings of [{...deployed, LOAN_READ_ORIGIN: LOAN_DEV}, {...good, LOAN_READ_ORIGIN: local}]) {
    assert.equal(loadConfig({...settings, LOAN_CASH_PERSON}).loanCashPerson, LOAN_CASH_PERSON);
    for (const wrong of ['', ' ', 'x', LOAN_CASH_PERSON.toUpperCase(), ` ${LOAN_CASH_PERSON}`, `${LOAN_CASH_PERSON},${LOAN_CASH_PERSON}`, 'someone@example.test']) assert.throws(() => loadConfig({...settings, LOAN_CASH_PERSON: wrong}), {message: 'Missing or invalid settings: LOAN_CASH_PERSON'}, wrong);
  }
  for (const settings of [good, deployed, prod]) assert.throws(() => loadConfig({...settings, LOAN_CASH_PERSON}), {message: 'Missing or invalid settings: LOAN_CASH_PERSON'});
  assert.throws(() => loadConfig({...prod, LOAN_READ_ORIGIN: LOAN_DEV, LOAN_CASH_PERSON}), {message: 'Missing or invalid settings: LOAN_READ_ORIGIN, LOAN_CASH_PERSON'});
});
test('there is exactly one way to the database, and never the shared server for tests', () => {
  for (const [wrong, names] of [
    [{DB_HOST: '127.0.0.1'}, 'DB_INSTANCE, DB_HOST'], [{DB_HOST: ''}, 'DB_INSTANCE, DB_HOST'], [{DB_INSTANCE: undefined}, 'DB_INSTANCE, DB_HOST'],
    [{DB_PORT: '5432', DB_PASSWORD: 'secret-value'}, 'DB_PORT, DB_PASSWORD'], [{DB_INSTANCE: ''}, 'DB_INSTANCE'], [{DB_INSTANCE: 'mw-credit-pg'}, 'DB_INSTANCE'],
    [{DB_USER: 'mw-pf-api-dev@clever-oasis-508610-n7.iam.gserviceaccount.com'}, 'DB_USER'], [{APP_ENV: 'test', DB_NAME: 'personal_financials_test'}, 'DB_INSTANCE'],
  ] as const) assert.throws(() => loadConfig({...deployed, ...wrong}), {message: `Missing or invalid settings: ${names}`});
});
test('the API starts with those settings, answers without the database, and stops when asked', {timeout: 30_000}, async () => {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const {port} = probe.address() as {port: number};
  probe.close();
  // There are no credentials here, so nothing leaves this machine.
  const api = spawn(process.execPath, ['services/api/server.ts'], {env: {...deployed, PORT: String(port), K_SERVICE: 'mw-pf-api-dev', GOOGLE_APPLICATION_CREDENTIALS: '/nonexistent'}});
  let output = '';
  const started = new Promise<void>((resolve, reject) => {
    for (const stream of [api.stdout, api.stderr]) stream.setEncoding('utf8').on('data', (text: string) => {output += text; if (output.includes('api_started')) resolve()});
    api.on('exit', () => reject(new Error(output)));
  });
  try {
    await started;
    assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 200);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/session`)).status, 401);
    api.kill('SIGTERM');
    assert.deepEqual(await once(api, 'exit'), [0, null]);
  } finally { api.kill('SIGKILL'); }
});
test('synthetic sign-in starts in the test environment only', () => {
  assert.equal(loadConfig({...good, AUTH_MODE: 'synthetic'}).authMode, 'synthetic');
  for (const wrong of [{APP_ENV: 'dev', DB_NAME: 'personal_financials_dev'}, {APP_ENV: 'prod', DB_NAME: 'personal_financials_prod'}, {K_SERVICE: 'api'}]) assert.throws(() => loadConfig({...good, AUTH_MODE: 'synthetic', ...wrong}), /AUTH_MODE/);
  for (const AUTH_MODE of ['', 'none', 'Synthetic']) assert.throws(() => loadConfig({...good, AUTH_MODE}), /AUTH_MODE/);
});
test('the API process stops at once on a bad setting and logs its name only', () => {
  const {status, stdout, stderr} = spawnSync(process.execPath, ['services/api/server.ts'], {env: {...good, DB_NAME: 'wrong-value', K_SERVICE: 'api', AUTH_MODE: 'synthetic'}, encoding: 'utf8', timeout: 20_000});
  assert.equal(status, 1);
  assert.match(stdout, /Missing or invalid settings: AUTH_MODE, DB_NAME/);
  assert.doesNotMatch(stdout + stderr, /wrong-value|secret-value|api_started/);
});
