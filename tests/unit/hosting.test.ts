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
const FOLDER = {dev: 'dist', prod: 'dist-prod'};
type Env = keyof typeof FOLDER;
const make = (name: string, mode: Env, env: object, folderOf: Env = mode) => execFileSync('npx', ['vite', 'build', '--mode', mode, '--outDir', join(folder, name, FOLDER[folderOf]), '--logLevel', 'silent'], {env: {...process.env, ...env}, stdio: 'ignore'});
const run = (name: string, ...args: string[]) => spawnSync(process.execPath, [script, ...args], {cwd: join(folder, name), env: {PATH: process.env.PATH, ...(args[1] === 'rollback' && {GOOGLE_OAUTH_ACCESS_TOKEN: 'x'})}, encoding: 'utf8'});

for (const [env, other, title] of [['dev', 'prod', 'DEV'], ['prod', 'dev', 'PROD']] as const) test(`only a complete ${title} build can be published on the ${title} site, with a policy for its own API`, () => {
  const at = (name: string) => `${env}-${name}`;
  make(at('good'), env, settings(env));
  const good = run(at('good'), env, 'check');
  assert.equal(good.status, 0, good.stderr);
  const {site, headers: [everywhere, assets]} = JSON.parse(good.stdout), policy: string = everywhere.headers['Content-Security-Policy'];
  assert.equal(site, `mw-personal-financials-${env}-737787224638`);
  assert.match(policy, new RegExp(`connect-src [^;]*identitytoolkit[^;]*securetoken[^;]* https://www\\.googleapis\\.com https://mw-pf-api-${env}-1\\.asia-southeast1\\.run\\.app;`));
  assert.doesNotMatch(policy, /script-src[^;]*unsafe/);
  assert.equal(everywhere.headers['Cache-Control'], 'no-store');
  assert.match(assets.headers['Cache-Control'], /immutable/);
  assert.match(run(at('good'), env, 'publish').stderr, /ACCESS_TOKEN is not set/);
  // A version of the other site, too.
  for (const version of ['x', `sites/mw-personal-financials-${other}-737787224638/versions/1a`]) assert.match(run(at('good'), env, 'rollback', version).stderr, new RegExp(`not a version of the ${title} site`));
  for (const args of [[], ['check'], ['publish'], [env], [env, 'rollback'], [env, 'check', 'x'], ['toString', 'check'], [other.toUpperCase(), 'check']]) assert.match(run(at('good'), ...args).stderr, /Use dev or prod, then/, args.join(' '));
  make(at('unset'), env, {});
  assert.match(run(at('unset'), env, 'check').stderr, new RegExp(`${title} web settings`));
  assert.throws(() => make(at('mixed'), env, settings(other)), 'not even built with the settings of the other');
  make(at('other'), other, settings(other), env);
  assert.match(run(at('other'), env, 'check').stderr, new RegExp(`not a ${title} build`));
  cpSync(join(folder, at('good')), join(folder, at('hidden')), {recursive: true});
  writeFileSync(join(folder, at('hidden'), FOLDER[env], '.env'), 'x');
  assert.match(run(at('hidden'), env, 'check').stderr, /Unexpected file/);
});
