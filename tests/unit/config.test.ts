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
const LOAN = {dev: 'https://mw-credit-app-command-dev-pvrgvyg3oq-as.a.run.app', prod: 'https://mw-credit-app-command-prod-pvrgvyg3oq-as.a.run.app'};
const deployedProd = {...deployed, APP_ENV: 'prod', DB_NAME: 'personal_financials_prod', DB_USER: 'mw-pf-api-prod@clever-oasis-508610-n7.iam'};
test('the loan app is asked at the one address of the same environment, on this machine in a test, and nowhere else', () => {
  const local = 'http://127.0.0.1:4999', terraform = readFileSync('infrastructure/app/main.tf', 'utf8');
  for (const [env, address] of Object.entries(LOAN)) assert.match(terraform, new RegExp(`^ +${env} += "${address}"$`, 'm'), 'it is what the infrastructure allows, too');
  for (const settings of [good, deployed, deployedProd]) assert.equal(loadConfig(settings).loanReadOrigin, null);
  for (const [settings, address] of [[deployed, LOAN.dev], [deployedProd, LOAN.prod], [good, local]] as const) assert.equal(loadConfig({...settings, LOAN_READ_ORIGIN: address}).loanReadOrigin, address);
  const near = (address: string) => [`${address}/`, `${address}/api`, `${address}:443`, ` ${address}`, address.toUpperCase(), address.replace('https', 'http'), address.replace('command', 'read')];
  const wrong = ['', ' ', 'https://example.test', ...near(LOAN.dev), ...near(LOAN.prod)];
  const cases: [Record<string, string>, string[]][] = [[deployedProd, [...wrong, LOAN.dev, local]], [deployed, [...wrong, LOAN.prod, local]],
    [good, [...wrong, LOAN.dev, LOAN.prod, 'http://127.0.0.1', 'http://127.0.0.1:99999', `${local}/`, `${local}@example.test`, 'http://127.0.0.10:4999', 'https://127.0.0.1:4999']]];
  for (const [settings, values] of cases) for (const LOAN_READ_ORIGIN of values) {
    assert.throws(() => loadConfig({...settings, LOAN_READ_ORIGIN}), {message: 'Missing or invalid settings: LOAN_READ_ORIGIN'}, `${settings.APP_ENV} ${LOAN_READ_ORIGIN}`);
  }
});
test('what the loan business owes is asked for one person at most, and only where the loan app is asked', () => {
  const LOAN_CASH_PERSON = '3f0e2f2a-5b1c-4d7e-8a9b-0c1d2e3f4a5b', asked = [{...deployed, LOAN_READ_ORIGIN: LOAN.dev}, {...deployedProd, LOAN_READ_ORIGIN: LOAN.prod}, {...good, LOAN_READ_ORIGIN: 'http://127.0.0.1:4999'}];
  for (const settings of [good, deployed, deployedProd, ...asked]) assert.equal(loadConfig(settings).loanCashPerson, null);
  for (const settings of asked) {
    assert.equal(loadConfig({...settings, LOAN_CASH_PERSON}).loanCashPerson, LOAN_CASH_PERSON);
    for (const wrong of ['', ' ', 'x', LOAN_CASH_PERSON.toUpperCase(), ` ${LOAN_CASH_PERSON}`, `${LOAN_CASH_PERSON},${LOAN_CASH_PERSON}`, 'someone@example.test']) assert.throws(() => loadConfig({...settings, LOAN_CASH_PERSON: wrong}), {message: 'Missing or invalid settings: LOAN_CASH_PERSON'}, wrong);
  }
  for (const settings of [good, deployed, deployedProd]) assert.throws(() => loadConfig({...settings, LOAN_CASH_PERSON}), {message: 'Missing or invalid settings: LOAN_CASH_PERSON'});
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
