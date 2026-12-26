import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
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
  assert.equal(loadConfig({...good, APP_ENV: 'prod', DB_NAME: 'personal_financials_prod', DB_HOST: '/cloudsql/x'}).database.host, '/cloudsql/x');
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
