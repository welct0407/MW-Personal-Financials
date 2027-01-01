import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build, type PluginOption} from 'vite';
import {hasBudgets, readWebConfig} from '../../apps/pwa/web-config.ts';
import {appVersion} from '../../services/lib/build-info.ts';

/** Builds the app in memory and returns each output file as text. */
async function output(mode: string, plugins: PluginOption[] = []): Promise<Map<string, string>> {
  const result = await build({mode, plugins, logLevel: 'silent', build: {write: false}});
  assert.ok('output' in result);
  return new Map(result.output.map(file => [file.fileName, file.type === 'chunk' ? file.code : Buffer.from(file.source).toString()]));
}
const buildOf = (files: Map<string, string>): string => JSON.parse(files.get('build-version.json') ?? '').build;

test('a prod build carries the prod name only, a dev build the DEV name', async () => {
  const prod = await output('prod'), dev = await output('dev');
  assert.equal(JSON.parse(prod.get('manifest.webmanifest') ?? '').name, 'MW Wallet');
  for (const [name, text] of prod) assert.doesNotMatch(text, /Wallet DEV|%APP_/, name);
  assert.equal(JSON.parse(dev.get('manifest.webmanifest') ?? '').name, 'MW Wallet DEV');
  assert.match(dev.get('index.html') ?? '', /<title>MW Wallet DEV<\/title>/);
  assert.match(dev.get('offline.html') ?? '', /<title>MW Wallet DEV · Offline<\/title>/);
  for (const icon of ['icon-192', 'loan']) assert.notEqual(prod.get(`icons/${icon}.png`), dev.get(`icons/${icon}.png`), icon);
  for (const [files, name, env, colour] of [[prod, 'MW Wallet', 'prod', '#0f766e'], [dev, 'Wallet DEV', 'dev', '#4f46e5']] as const) {
    assert.equal(JSON.parse(files.get('manifest.webmanifest') ?? '').theme_color, colour);
    for (const page of ['index.html', 'offline.html']) assert.ok(files.get(page)?.includes(`data-env="${env}"`), page);
    assert.equal(JSON.parse(files.get('manifest.webmanifest') ?? '').short_name, name);
    assert.equal(JSON.parse(files.get('build-version.json') ?? '').version, appVersion);
    assert.ok(files.get('index.html')?.includes(`<meta name="apple-mobile-web-app-title" content="${name}">`));
  }
});
test('no page has code of its own, which the published policy would block', async () => {
  for (const mode of ['dev', 'prod']) {
    const pages = [...await output(mode)].filter(([name]) => name.endsWith('.html'));
    assert.equal(pages.length, 2);
    for (const [name, text] of pages) {
      assert.doesNotMatch(text, /\son[a-z]+\s*=|javascript:/i, name);
      for (const [tag] of text.matchAll(/<script\b[^>]*>/gi)) assert.match(tag, /\ssrc="\/assets\//, name);
    }
  }
});
test('the worker keeps every app file for offline use', async () => {
  const files = await output('dev');
  const worker = files.get('sw.js') ?? '';
  // The licence texts of the icons are published, but nobody needs them without a connection.
  for (const [name, text] of [['Lucide', 'ISC License'], ['Cole Bemis', 'The MIT License']]) for (const part of [name, text]) assert.ok(files.get('licences.txt')?.includes(part), part);
  for (const name of files.keys()) if (!['index.html', 'sw.js', 'build-version.json', 'licences.txt'].includes(name)) assert.ok(worker.includes(`/${name}`), name);
  assert.ok(worker.includes(buildOf(files)));
});
test('a change in index.html alone is a new build', async () => {
  const changed = await output('dev', [{name: 'change-page', transformIndexHtml: html => html.replace('<body>', '<body class="new">')}]);
  assert.notEqual(buildOf(changed), buildOf(await output('dev')));
});

const API = 'http://127.0.0.1:4176';
const google = {VITE_FIREBASE_API_KEY: 'key', VITE_FIREBASE_APP_ID: 'app', VITE_FIREBASE_PROJECT_ID: 'a-project', VITE_FIREBASE_AUTH_DOMAIN: 'a-project.firebaseapp.com'};
const apiOf = (mode: string) => `https://mw-pf-api-${mode}-123456.asia-southeast1.run.app`;
test('the test sign-in is in the test build only', async () => {
  const has = async (mode: string) => [...await output(mode)].filter(([, text]) => /synthetic:|test-sign-in/.test(text)).length > 0;
  process.env.VITE_API_ORIGIN = API;
  try { assert.equal(await has('test'), true); } finally { delete process.env.VITE_API_ORIGIN; }
  for (const mode of ['dev', 'prod']) assert.equal(await has(mode), false, mode);
  // The same with real settings, when Google sign-in is reachable code.
  for (const mode of ['dev', 'prod']) {
    Object.assign(process.env, google, {VITE_API_ORIGIN: apiOf(mode)});
    try { assert.equal(await has(mode), false, mode); } finally { for (const name of ['VITE_API_ORIGIN', ...Object.keys(google)]) delete process.env[name]; }
  }
});
test('a build takes all web settings or none, and only its own API', () => {
  assert.equal(readWebConfig('dev', {}), null);
  assert.equal(readWebConfig('prod', {...google, VITE_API_ORIGIN: apiOf('prod')})?.apiOrigin, apiOf('prod'));
  assert.deepEqual(readWebConfig('test', {VITE_API_ORIGIN: API}), {apiOrigin: API, firebase: null});
  for (const [mode, env, message] of [
    ['dev', {VITE_API_ORIGIN: apiOf('dev')}, /Missing build settings: VITE_FIREBASE_API_KEY/],
    ['prod', google, /Missing build settings: VITE_API_ORIGIN/],
    ['prod', {...google, VITE_API_ORIGIN: apiOf('dev')}, /prod environment/],
    ['dev', {...google, VITE_API_ORIGIN: apiOf('prod')}, /dev environment/],
    ['dev', {...google, VITE_API_ORIGIN: API}, /dev environment/],
    ['dev', {...google, VITE_API_ORIGIN: apiOf('dev'), VITE_FIREBASE_AUTH_DOMAIN: 'elsewhere.example'}, /AUTH_DOMAIN/],
    ['test', {VITE_API_ORIGIN: apiOf('dev')}, /test environment/],
    ['test', {}, /Missing build settings/],
  ] as const) assert.throws(() => readWebConfig(mode, env), message, mode);
});
test('budgets are only in a build that asks for them', async () => {
  const has = async (mode: string) => [...await output(mode)].some(([, text]) => /\/api\/budget\b|budget\.create/.test(text)), before = process.env.VITE_BUDGETS;
  try {
    for (const mode of ['dev', 'prod']) {
      Object.assign(process.env, google, {VITE_API_ORIGIN: apiOf(mode)});
      delete process.env.VITE_BUDGETS;
      assert.equal(await has(mode), false, mode);
      process.env.VITE_BUDGETS = 'on';
      assert.equal(await has(mode), true, mode);
    }
  } finally {
    for (const name of ['VITE_API_ORIGIN', 'VITE_BUDGETS', ...Object.keys(google)]) delete process.env[name];
    if (before !== undefined) process.env.VITE_BUDGETS = before;
  }
  assert.deepEqual([hasBudgets({}), hasBudgets({VITE_BUDGETS: 'off'}), hasBudgets({VITE_BUDGETS: 'on'})], [false, false, true]);
  assert.throws(() => hasBudgets({VITE_BUDGETS: 'yes'}), /on or off/);
});
