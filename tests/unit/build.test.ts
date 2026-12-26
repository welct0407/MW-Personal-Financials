import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build, type PluginOption} from 'vite';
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
  assert.equal(JSON.parse(prod.get('manifest.webmanifest') ?? '').name, 'MW Financials');
  for (const [name, text] of prod) assert.doesNotMatch(text, /Financials DEV|Fin DEV|%APP_/, name);
  assert.equal(JSON.parse(dev.get('manifest.webmanifest') ?? '').name, 'MW Financials DEV');
  assert.match(dev.get('index.html') ?? '', /<title>MW Financials DEV<\/title>/);
  assert.match(dev.get('offline.html') ?? '', /<title>MW Financials DEV · Offline<\/title>/);
  assert.notEqual(prod.get('icons/icon-192.png'), dev.get('icons/icon-192.png'));
  for (const [files, name, env, colour] of [[prod, 'Financials', 'prod', '#0f766e'], [dev, 'Fin DEV', 'dev', '#4f46e5']] as const) {
    assert.equal(JSON.parse(files.get('manifest.webmanifest') ?? '').theme_color, colour);
    for (const page of ['index.html', 'offline.html']) assert.ok(files.get(page)?.includes(`data-env="${env}"`), page);
    assert.equal(JSON.parse(files.get('manifest.webmanifest') ?? '').short_name, name);
    assert.equal(JSON.parse(files.get('build-version.json') ?? '').version, appVersion);
    assert.ok(files.get('index.html')?.includes(`<meta name="apple-mobile-web-app-title" content="${name}">`));
  }
});
test('the worker keeps every app file for offline use', async () => {
  const files = await output('dev');
  const worker = files.get('sw.js') ?? '';
  for (const name of files.keys()) if (!['index.html', 'sw.js', 'build-version.json'].includes(name)) assert.ok(worker.includes(`/${name}`), name);
  assert.ok(worker.includes(buildOf(files)));
});
test('a change in index.html alone is a new build', async () => {
  const changed = await output('dev', [{name: 'change-page', transformIndexHtml: html => html.replace('<body>', '<body class="new">')}]);
  assert.notEqual(buildOf(changed), buildOf(await output('dev')));
});
