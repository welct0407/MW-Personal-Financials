import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {cpSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after, test} from 'node:test';

const folder = mkdtempSync(join(tmpdir(), 'pf-hosting-'));
after(() => rmSync(folder, {recursive: true}));
const script = join(import.meta.dirname, '../../scripts/publish-hosting.mjs');
const settings = (mode: string) => ({VITE_API_ORIGIN: `https://mw-pf-api-${mode}-1.asia-southeast1.run.app`, VITE_FIREBASE_API_KEY: 'key', VITE_FIREBASE_APP_ID: 'app',
  VITE_FIREBASE_PROJECT_ID: 'clever-oasis-508610-n7', VITE_FIREBASE_AUTH_DOMAIN: 'clever-oasis-508610-n7.firebaseapp.com'});
const make = (name: string, mode: string, env: object) => execFileSync('npx', ['vite', 'build', '--mode', mode, '--outDir', join(folder, name, 'dist'), '--logLevel', 'silent'], {env: {...process.env, ...env}, stdio: 'ignore'});
const run = (name: string, ...args: string[]) => spawnSync(process.execPath, [script, ...args], {cwd: join(folder, name), env: {PATH: process.env.PATH}, encoding: 'utf8'});

test('only a complete DEV build can be published, with a policy for its own API', () => {
  make('good', 'dev', settings('dev'));
  const good = run('good', 'check');
  assert.equal(good.status, 0, good.stderr);
  const [everywhere, assets] = JSON.parse(good.stdout).headers;
  const policy: string = everywhere.headers['Content-Security-Policy'];
  assert.match(policy, /connect-src [^;]*identitytoolkit[^;]*securetoken[^;]* https:\/\/www\.googleapis\.com https:\/\/mw-pf-api-dev-1\.asia-southeast1\.run\.app;/);
  assert.doesNotMatch(policy, /script-src[^;]*unsafe/);
  assert.equal(everywhere.headers['Cache-Control'], 'no-store');
  assert.match(assets.headers['Cache-Control'], /immutable/);
  for (const [args, message] of [[['publish'], /ACCESS_TOKEN is not set/], [['rollback'], /rollback <version>/], [[], /rollback <version>/]] as const) {
    assert.match(run('good', ...args).stderr, message);
  }
  make('unset', 'dev', {});
  assert.match(run('unset', 'check').stderr, /DEV web settings/);
  make('prod', 'prod', settings('prod'));
  assert.match(run('prod', 'check').stderr, /not a DEV build/);
  cpSync(join(folder, 'good'), join(folder, 'hidden'), {recursive: true});
  writeFileSync(join(folder, 'hidden/dist/.env'), 'x');
  assert.match(run('hidden', 'check').stderr, /Unexpected file/);
});
